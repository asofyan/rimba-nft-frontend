// Dipakai semua skenario: menyalakan stack lengkap di port sendiri, user dengan wallet uji,
// aksi lewat halaman, dan pembacaan chain yang tidak bergantung pada kode situs.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { createPublicClient, createTestClient, createWalletClient, http, parseAbi, parseEther } = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { installWallet } = require('./testWallet.cjs');

const FRONTEND = path.resolve(__dirname, '..');
const BACKEND = path.resolve(process.env.E2E_BACKEND_DIR || path.join(FRONTEND, '../backend'));
const MONGOD = findMongod();
const CHROME = process.env.E2E_CHROME_CHANNEL || 'chrome';
const BASE_PORT = Number(process.env.E2E_BASE_PORT || 19100);
const PORTS = { api: BASE_PORT, web: BASE_PORT + 1, mongo: BASE_PORT + 2, rpc: BASE_PORT + 3 };
const API = `http://localhost:${PORTS.api}`;
const WEB = `http://localhost:${PORTS.web}`;
const RPC = `http://127.0.0.1:${PORTS.rpc}`;

// Akun uji publik (ganache -d #0..#3), sama dengan jaringan `node` di hardhat.config.js backend.
const KEYS = {
  fee: '0x4f3edf983ac636a65a842ce7c78d9aa706d3b113bce9c46f30d7d21715b23b1d', // deployer
  creator: '0x6cbed15c793ce57650b9877cf6fa156fbef513c4e6134f022a85b1ffdd59b2a1',
  buyer: '0x6370fd033278c143179d81c5526140625662b8daa446c22ee2d73db3707e620c',
  bidder: '0x646f1ce2fdad0e6deeeb5c7e8e5543bdde65e86029e2fd9fc169899c440a7913',
};
const ADDRESS = Object.fromEntries(Object.entries(KEYS).map(([name, key]) => [name, privateKeyToAccount(key).address]));
const SEAPORT = '0x0000000000000068F116a894984e2DB1123eB395';

const chainAbi = parseAbi([
  'function ownerOf(uint256) view returns (address)',
  'function tokenURI(uint256) view returns (string)',
  'function royaltyInfo(uint256, uint256) view returns (address, uint256)',
  'function getApproved(uint256) view returns (address)',
  'function approve(address, uint256)',
  'function transferFrom(address, address, uint256)',
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address, address) view returns (uint256)',
  'function getOrderStatus(bytes32) view returns (bool isValidated, bool isCancelled, uint256 totalFilled, uint256 totalSize)',
]);

/** E2E_MONGOD, lalu mongod di PATH, lalu tarball di ../.local (sama dengan tools/dev.sh backend). */
function findMongod() {
  if (process.env.E2E_MONGOD) return path.resolve(process.env.E2E_MONGOD);
  const local = path.join(FRONTEND, '../.local');
  const tarballs = fs.existsSync(local) ? fs.readdirSync(local).filter((name) => name.startsWith('mongodb-')) : [];
  const dirs = [...(process.env.PATH || '').split(path.delimiter), ...tarballs.map((name) => path.join(local, name, 'bin'))];
  return dirs.map((dir) => path.join(dir, 'mongod')).find((file) => fs.existsSync(file)) || 'mongod';
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Ulangi `check` sampai hasilnya truthy. Error terakhir ikut dilaporkan. */
async function until(what, check, timeout = 20000) {
  const deadline = Date.now() + timeout;
  let last;
  for (;;) {
    try {
      const result = await check();
      if (result) return result;
      last = undefined;
    } catch (err) {
      last = err;
    }
    if (Date.now() > deadline) throw new Error(`Timed out: ${what}${last ? ` (${last.message})` : ''}`);
    await sleep(100);
  }
}

const portInUse = (port) =>
  new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => socket.destroy() && resolve(true));
    socket.once('error', () => resolve(false));
  });

// Proses anak tidak mewarisi variabel shell yang bisa mengarahkannya ke data asli (MONGO_URI, PINATA_JWT, …).
const CLEAN_ENV = Object.fromEntries(
  ['PATH', 'HOME', 'TMPDIR', 'LANG'].filter((name) => process.env[name]).map((name) => [name, process.env[name]])
);

const children = new Set();
process.once('exit', () => children.forEach((child) => child.kill('SIGKILL')));

function launch(logDir, name, command, args, options = {}) {
  const log = fs.openSync(path.join(logDir, `${name}.log`), 'a');
  const child = spawn(command, args, { ...options, env: { ...CLEAN_ENV, ...options.env }, stdio: ['ignore', log, log] });
  fs.closeSync(log);
  children.add(child);
  child.done = new Promise((resolve) => {
    child.once('error', (err) => resolve(err.message));
    child.once('exit', (code, signal) => resolve(code ?? signal));
  }).finally(() => children.delete(child));
  return child;
}

async function finish(child, name) {
  const code = await child.done;
  if (code !== 0) throw new Error(`${name} failed (${code})`);
}

async function kill(child, signal = 'SIGTERM') {
  if (!child || !children.has(child)) return;
  child.kill(signal);
  if ((await Promise.race([child.done, sleep(5000).then(() => 'late')])) === 'late') {
    child.kill('SIGKILL');
    await child.done;
  }
}

/** Salinan backend, supaya .env, uploads, metadata, dan artifacts di checkout asli tidak dibaca atau ditulis. */
function copyBackend(root) {
  for (const file of [MONGOD, path.join(BACKEND, 'server.js'), path.join(BACKEND, 'node_modules')]) {
    if (!fs.existsSync(file)) throw new Error(`Not found: ${file}. Set E2E_BACKEND_DIR or E2E_MONGOD.`);
  }
  const dir = path.join(root, 'backend');
  const skipped = new Set(['.git', '.env', 'node_modules', 'uploads', 'metadata', 'artifacts', 'cache-hardhat']);
  fs.cpSync(BACKEND, dir, { recursive: true, filter: (source) => !skipped.has(path.basename(source)) });
  fs.symlinkSync(path.join(BACKEND, 'node_modules'), path.join(dir, 'node_modules'));
  return dir;
}

/** Semua proses untuk satu skenario, dengan data kosong. `pinned`: kunci alamat di build frontend. */
async function startStack({ backendDir, dir, pinned = false }) {
  for (const [name, port] of Object.entries(PORTS)) {
    if (await portInUse(port)) throw new Error(`Port ${port} (${name}) is in use. Set E2E_BASE_PORT.`);
  }
  const data = path.join(dir, 'mongo');
  const site = path.join(dir, 'site');
  const envFile = path.join(backendDir, '.env');
  const hardhat = path.join(backendDir, 'node_modules/.bin/hardhat');
  const eth = path.join(backendDir, 'eth-nft');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(
    envFile,
    Object.entries({
      PORT: PORTS.api,
      PROJECT_URL: API,
      CORS_ORIGIN: WEB,
      APP_URL: WEB,
      MONGO_URI: `mongodb://127.0.0.1:${PORTS.mongo}/rimba-e2e`,
      JWT_SECRET: crypto.randomBytes(32).toString('hex'),
      RPC_URL: RPC,
      PUBLIC_RPC_URL: RPC,
      MARKETPLACE_FEE_BPS: 250,
    })
      .map((pair) => `${pair.join('=')}\n`)
      .join('')
  );

  const publicClient = createPublicClient({ transport: http(RPC), cacheTime: 0, pollingInterval: 100 });
  const testClient = createTestClient({ mode: 'hardhat', transport: http(RPC) });
  const running = {};
  let browser;

  const startChain = async () => {
    running.chain = launch(dir, 'chain', hardhat, ['node', '--hostname', '127.0.0.1', '--port', String(PORTS.rpc)], { cwd: eth });
    await until('Hardhat node', () => publicClient.getChainId(), 60000);
    const deploy = launch(dir, 'deploy', hardhat, ['run', 'scripts/deploy.js', '--network', 'local'], {
      cwd: eth,
      env: { RPC_URL: RPC, ENV_FILE: envFile },
    });
    await finish(deploy, 'Deploy');
  };
  const startServer = async () => {
    running.server = launch(dir, 'server', process.execPath, ['server.js'], { cwd: backendDir });
    await until('backend', async () => (await fetch(`${API}/api/nfts`)).ok);
  };

  const stack = {
    publicClient,
    testClient,
    users: [],
    startServer,
    killServer: () => kill(running.server, 'SIGKILL'),
    /** Chain baru yang kosong dengan alamat kontrak yang sama; server tetap jalan. */
    async resetChain() {
      await kill(running.chain, 'SIGKILL');
      await startChain();
    },
    async stop() {
      await browser?.close().catch(() => {});
      await Promise.all(Object.values(running).map((child) => kill(child)));
    },
  };

  try {
    running.mongo = launch(dir, 'mongo', MONGOD, ['--dbpath', data, '--bind_ip', '127.0.0.1', '--port', String(PORTS.mongo)]);
    await Promise.all([until('MongoDB', () => portInUse(PORTS.mongo)), startChain()]);
    await startServer();
    stack.config = await api('/api/config');

    const vite = path.join(FRONTEND, 'node_modules/.bin/vite');
    // Variabel proses mengalahkan .env milik checkout. Nilai kosong berarti tidak dikunci.
    const env = {
      VITE_API_URL: API,
      VITE_FEE_RECIPIENT: pinned ? ADDRESS.fee : '',
      VITE_COLLECTION_ADDRESS: pinned ? stack.config.collection : '',
    };
    await finish(launch(dir, 'build', vite, ['build', '--outDir', site, '--emptyOutDir'], { cwd: FRONTEND, env }), 'Build');
    // Root sendiri: Vite hanya mengizinkan satu preview per proyek, dan user bisa sedang menjalankannya
    running.web = launch(dir, 'web', vite, ['preview', '--outDir', site, '--port', String(PORTS.web), '--strictPort'], { cwd: dir });
    await until('website', async () => (await fetch(WEB)).ok);

    browser = await chromium.launch({ channel: CHROME, headless: true });
    stack.openUser = (name) => openUser(stack, browser, name);
    return stack;
  } catch (err) {
    await stack.stop();
    throw err;
  }
}

/** GET ke API langsung dari Node, tanpa lewat halaman. */
async function api(url, token) {
  const res = await fetch(`${API}${url}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`GET ${url}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function openUser(stack, browser, name) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(`console: ${message.text()}`));
  page.on('pageerror', (err) => problems.push(`page error: ${err.message}`));
  page.on('response', (res) => res.status() >= 400 && problems.push(`HTTP ${res.status()}: ${res.url()}`));
  const { state } = await installWallet(page, { privateKey: KEYS[name], rpcUrl: RPC });
  const user = {
    name,
    page,
    problems,
    address: ADDRESS[name],
    wallet: state,
    client: createWalletClient({ account: privateKeyToAccount(KEYS[name]), transport: http(RPC) }),
    prompts: () => state.log.filter((method) => /^(personal_sign|eth_signTypedData_v4|eth_sendTransaction)$/.test(method)),
    goto: (url) => page.goto(`${WEB}${url}`),
    sees: (text) => page.getByText(text, { exact: typeof text === 'string' }).first().waitFor(),
    button: (label) => page.getByRole('button', { name: label, exact: typeof label === 'string' }),
  };
  stack.users.push(user);
  return user;
}

// --- Aksi lewat halaman ---

async function login(user) {
  await user.goto('/login');
  await user.button('Sign in with wallet').click();
  await user.page.waitForURL('**/dashboard');
}

// PNG 1x1 yang sah
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

/** Isi form upload. Mengembalikan ID NFT. */
async function upload(user, { name, description = `Pohon ${name}`, attributes }) {
  const { page } = user;
  await user.goto('/nfts/new');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Description', { exact: true }).fill(description);
  if (attributes) await page.getByLabel(/^Attributes/).fill(JSON.stringify(attributes));
  await page.getByLabel('Image', { exact: true }).setInputFiles({ name: 'pohon.png', mimeType: 'image/png', buffer: PNG });
  await user.button('Upload').click();
  await page.waitForURL('**/nfts/mine');
  const href = await page.getByRole('link', { name, exact: true }).getAttribute('href');
  return href.split('/').pop();
}

async function fillMint(user, id, royaltyPercent) {
  await user.goto(`/nfts/${id}`);
  await user.button('Mint').click();
  await user.page.getByLabel('Creator royalty (%)').fill(String(royaltyPercent));
}

/** Mint dari halaman item. Mengembalikan NFT menurut API setelah halaman menampilkan "Minted". */
async function mint(user, id, royaltyPercent) {
  await fillMint(user, id, royaltyPercent);
  await user.button('Confirm mint').click();
  await user.sees('Minted');
  return api(`/api/nfts/${id}`);
}

/** Baris tabel dua kolom menjadi objek: { Price: '1 ETH', … }. */
async function readTable(page, label) {
  const table = page.getByRole('table', { name: label });
  await table.waitFor();
  const rows = await table.getByRole('row').all();
  return Object.fromEntries(
    await Promise.all(
      rows.map(async (row) => [await row.getByRole('rowheader').innerText(), await row.getByRole('cell').innerText()])
    )
  );
}

async function fillListing(user, id, price) {
  await user.goto(`/nfts/${id}`);
  await user.page.getByLabel('Price (ETH)', { exact: true }).fill(price);
}

/** Jual dari halaman item. Mengembalikan order menurut API. */
async function list(user, id, price) {
  await fillListing(user, id, price);
  await user.button('List for sale').click();
  await user.sees('Your NFT is listed for sale.');
  const { items } = await api(`/api/orders?nftId=${id}&kind=listing&status=active`);
  assert.equal(items.length, 1);
  assert.equal(items[0].priceWei, String(parseEther(price)));
  return items[0];
}

async function buy(user, id) {
  await user.goto(`/nfts/${id}`);
  await user.button('Buy now').click();
  await user.sees('You bought this NFT.');
}

// --- Pembacaan chain ---

const read = (stack, address, functionName, args) =>
  stack.publicClient.readContract({ address, abi: chainAbi, functionName, args });

const ownerOf = (stack, tokenId) => read(stack, stack.config.collection, 'ownerOf', [BigInt(tokenId)]);
const wethOf = (stack, name) => read(stack, stack.config.weth, 'balanceOf', [ADDRESS[name]]);
const orderStatus = async (stack, hash) => {
  const [, cancelled, filled] = await read(stack, SEAPORT, 'getOrderStatus', [hash]);
  return { cancelled, filled: filled > 0n };
};

/** Kirim transaksi langsung dari wallet user, tanpa halaman. Mengembalikan hash. */
const sendDirect = (stack, user, functionName, args) =>
  user.client.writeContract({
    chain: null,
    address: stack.config.collection,
    abi: chainAbi,
    functionName,
    args,
    gas: 200000n,
  });

/**
 * Jalankan `action`, lalu hitung perubahan saldo tiap akun dalam wei. `eth` tidak termasuk gas,
 * yang dihitung dari receipt setiap transaksi akun itu.
 */
async function measure(stack, action) {
  const { publicClient } = stack;
  const names = Object.keys(ADDRESS);
  const start = await publicClient.getBlockNumber();
  const balances = async (blockNumber) =>
    Object.fromEntries(
      await Promise.all(
        names.map(async (name) => [
          name,
          {
            eth: await publicClient.getBalance({ address: ADDRESS[name], blockNumber }),
            weth: await publicClient.readContract({
              address: stack.config.weth, abi: chainAbi, functionName: 'balanceOf', args: [ADDRESS[name]], blockNumber,
            }),
          },
        ])
      )
    );
  await action();
  const end = await publicClient.getBlockNumber();
  const gas = Object.fromEntries(names.map((name) => [name, 0n]));
  for (let number = start + 1n; number <= end; number++) {
    const { transactions } = await publicClient.getBlock({ blockNumber: number });
    for (const hash of transactions) {
      const receipt = await publicClient.getTransactionReceipt({ hash });
      const name = names.find((n) => ADDRESS[n].toLowerCase() === receipt.from.toLowerCase());
      if (name) gas[name] += receipt.gasUsed * receipt.effectiveGasPrice;
    }
  }
  const [before, after] = await Promise.all([balances(start), balances(end)]);
  const changes = (key, extra = () => 0n) =>
    Object.fromEntries(names.map((name) => [name, after[name][key] - before[name][key] + extra(name)]));
  return { eth: changes('eth', (name) => gas[name]), weth: changes('weth') };
}

/**
 * Klik tombol yang harus gagal dengan pesan ini, tanpa menyentuh wallet dan tanpa transaksi.
 */
async function refused(stack, user, label, message) {
  const nonce = () => stack.publicClient.getTransactionCount({ address: user.address });
  const [prompts, before] = [user.prompts().length, await nonce()];
  await user.button(label).click();
  await user.page.getByRole('alert').filter({ hasText: message }).waitFor();
  assert.equal(user.prompts().length, prompts, 'wallet was asked to sign or send');
  assert.equal(await nonce(), before);
}

/** Klik, lalu tolak permintaan wallet pertama, atau yang pertama dengan `method`. Mengembalikan semua permintaan. */
async function reject(user, label, method = true) {
  const prompts = user.prompts().length;
  user.wallet.rejectNext = method;
  await user.button(label).click();
  await user.sees('You rejected the request in your wallet.');
  assert.equal(user.wallet.rejectNext, false);
  return user.prompts().slice(prompts);
}

module.exports = {
  ADDRESS, API, SEAPORT, WEB,
  api, until, sleep, copyBackend, startStack,
  login, upload, fillMint, mint, readTable, fillListing, list, buy,
  read, ownerOf, wethOf, orderStatus, sendDirect, measure, refused, reject,
};
