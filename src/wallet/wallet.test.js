import api from '../api';

vi.mock('../api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const ADDRESS = '0xFFcf8FDEE72ac11b5c542428B35EEF5769C409f0';
const OTHER = '0xe78A0F7E598Cc8b0Bb87894B0F60dD2a88d6a8Ab';
const config = { chainId: 1337, rpcUrl: 'http://localhost:8545' };
const rpcError = (code) => Object.assign(new Error(`rpc ${code}`), { code });

const fakeProvider = (overrides = {}) => {
  let chainId = '0x539';
  const handlers = {
    eth_requestAccounts: () => [ADDRESS.toLowerCase()],
    eth_chainId: () => chainId,
    wallet_switchEthereumChain: ([params]) => {
      chainId = params.chainId;
      return null;
    },
    wallet_addEthereumChain: () => null,
    personal_sign: () => '0xsig',
    ...overrides,
  };
  return { request: vi.fn(async ({ method, params }) => handlers[method](params)) };
};
const methods = (provider) => provider.request.mock.calls.map(([{ method }]) => method);

const announce = (name, provider, uuid = name) =>
  window.dispatchEvent(
    new CustomEvent('eip6963:announceProvider', { detail: { info: { uuid, name, rdns: `test.${name}` }, provider } })
  );

let wallet;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.resetModules(); // daftar wallet dan config disimpan di modul
  localStorage.clear();
  delete window.ethereum;
  api.get.mockResolvedValue({ data: config });
  wallet = await import('./wallet');
});

test('EIP-6963 didahulukan dari window.ethereum', async () => {
  window.ethereum = fakeProvider();
  expect(wallet.listWallets()).toMatchObject([{ id: 'injected', name: 'Browser wallet' }]);
  const provider = fakeProvider();
  announce('satu', provider);
  expect(wallet.listWallets()).toMatchObject([{ id: 'satu', name: 'satu' }]);
  expect((await wallet.connectWallet()).address).toBe(ADDRESS);
  expect(window.ethereum.request).not.toHaveBeenCalled();
});

test('tanpa wallet muncul pesan yang jelas', async () => {
  await expect(wallet.connectWallet()).rejects.toMatchObject({ code: 'NO_WALLET' });
});

test('lebih dari satu wallet harus dipilih, dan pilihan diingat setelah muat ulang', async () => {
  const [satu, dua] = [fakeProvider(), fakeProvider()];
  announce('satu', satu);
  announce('dua', dua);
  await expect(wallet.connectWallet()).rejects.toMatchObject({ code: 'CHOOSE_WALLET' });
  expect(satu.request).not.toHaveBeenCalled();
  wallet.selectWallet('dua');
  await wallet.connectWallet();
  expect(satu.request).not.toHaveBeenCalled();
  expect(dua.request).toHaveBeenCalled();

  vi.resetModules();
  wallet = await import('./wallet');
  announce('satu', satu, 'uuid-baru-1'); // uuid berganti tiap muat halaman
  announce('dua', dua, 'uuid-baru-2');
  expect(wallet.getSelectedWallet().name).toBe('dua');
});

test('onWalletsChange memberi tahu wallet baru dan pilihan, lalu bisa dilepas', () => {
  const listener = vi.fn();
  const stop = wallet.onWalletsChange(listener);
  announce('satu', fakeProvider());
  wallet.selectWallet('satu');
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
  announce('dua', fakeProvider());
  expect(listener).toHaveBeenCalledTimes(2);
  expect(() => wallet.selectWallet('tidak-ada')).toThrow(expect.objectContaining({ code: 'NO_WALLET' }));
});

test('chain yang belum dikenal (4902) ditambahkan, lalu dipilih', async () => {
  let known = false;
  let chainId = '0x1';
  const provider = fakeProvider({
    eth_chainId: () => chainId,
    wallet_addEthereumChain: () => {
      known = true;
      return null;
    },
    wallet_switchEthereumChain: ([params]) => {
      if (!known) throw rpcError(4902);
      chainId = params.chainId;
      return null;
    },
  });
  await wallet.connectWallet(provider);
  expect(methods(provider).slice(-3)).toEqual([
    'wallet_switchEthereumChain',
    'wallet_addEthereumChain',
    'wallet_switchEthereumChain',
  ]);
});

test('penolakan user (4001) diteruskan tanpa menambah chain', async () => {
  const reject = () => {
    throw rpcError(4001);
  };
  await expect(wallet.connectWallet(fakeProvider({ eth_requestAccounts: reject }))).rejects.toMatchObject({ code: 4001 });
  const provider = fakeProvider({ eth_chainId: () => '0x1', wallet_switchEthereumChain: reject });
  await expect(wallet.connectWallet(provider)).rejects.toMatchObject({ code: 4001 });
  expect(methods(provider)).not.toContain('wallet_addEthereumChain');
});

test('connectAs menolak akun yang bukan wallet tertaut', async () => {
  announce('satu', fakeProvider());
  await expect(wallet.connectAs(OTHER)).rejects.toMatchObject({ code: 'WRONG_ACCOUNT' });
  await expect(wallet.connectAs(null)).rejects.toMatchObject({ code: 'WALLET_NOT_LINKED' });
  expect((await wallet.connectAs(ADDRESS.toLowerCase())).address).toBe(ADDRESS);
});

test('getConfig disimpan, tetapi kegagalan bisa dicoba lagi', async () => {
  api.get.mockRejectedValueOnce(new Error('mati'));
  await expect(wallet.getConfig()).rejects.toThrow('mati');
  expect(await wallet.getConfig()).toEqual(config);
  await wallet.getConfig();
  expect(api.get).toHaveBeenCalledTimes(2);
});

test.each([
  [undefined, '/api/auth/siwe/challenge', '/api/auth/siwe/verify'],
  [{ link: true }, '/api/auth/siwe/link/challenge', '/api/auth/siwe/link'],
])('signIn(%o) menandatangani pesan server dan menyimpan token', async (options, challengeUrl, verifyUrl) => {
  announce('satu', fakeProvider());
  api.post
    .mockResolvedValueOnce({ data: { nonce: 'n', message: 'pesan' } })
    .mockResolvedValueOnce({ data: { token: 'jwt' } });
  expect(await wallet.signIn(options)).toBe(ADDRESS);
  expect(api.post.mock.calls).toEqual([
    [challengeUrl, { address: ADDRESS }],
    [verifyUrl, { nonce: 'n', signature: '0xsig' }],
  ]);
  expect(localStorage.getItem('token')).toBe('jwt');
});

test('transactionFailed membaca receipt; belum masuk blok berarti error, bukan gagal', async () => {
  const receipt = (status) => ({ transactionHash: '0xabc', status, logs: [] });
  const answers = [receipt('0x0'), receipt('0x1'), null];
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, { body }) =>
    Response.json({ jsonrpc: '2.0', id: JSON.parse(body).id, result: answers.shift() })
  );
  expect(await wallet.transactionFailed('0xabc')).toBe(true);
  expect(await wallet.transactionFailed('0xabc')).toBe(false);
  await expect(wallet.transactionFailed('0xabc')).rejects.toThrow();
  fetch.mockRestore();
});
