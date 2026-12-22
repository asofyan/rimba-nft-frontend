// Memuat viem (sekitar 120 kB gzip): dari komponen, pakai `await import('../wallet/wallet')`.
import { createPublicClient, createWalletClient, custom, defineChain, getAddress, http } from 'viem';
import api from '../api';
import { WalletError } from './errors';
import { getSelectedWallet, listWallets } from './providers';

export { getSelectedWallet, listWallets, onWalletsChange, selectWallet } from './providers';

let configPromise;

/** GET /api/config, disimpan setelah berhasil: { chainId, rpcUrl, seaport, collection, weth, feeBps, feeRecipient? }. */
export function getConfig() {
  configPromise ??= api
    .get('/api/config')
    .then(({ data }) => data)
    .catch((err) => {
      configPromise = undefined;
      throw err;
    });
  return configPromise;
}

const toChain = ({ chainId, rpcUrl }) =>
  defineChain({
    id: chainId,
    name: chainId === 84532 ? 'Base Sepolia' : 'Rimba Local',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });

// Baca chain lewat RPC situs, tanpa wallet. cacheTime 0 supaya nomor blok tidak pernah usang.
const createClient = (config) =>
  createPublicClient({ chain: toChain(config), transport: http(config.rpcUrl), cacheTime: 0 });

/** true bila transaksi sudah masuk blok tetapi gagal. Melempar error bila belum masuk blok. */
export async function transactionFailed(hash) {
  const receipt = await createClient(await getConfig()).getTransactionReceipt({ hash });
  return receipt.status !== 'success';
}

function currentProvider() {
  const selected = getSelectedWallet();
  if (selected) return selected.provider;
  if (listWallets().length) throw new WalletError('CHOOSE_WALLET', 'Choose which wallet to use, then try again.');
  throw new WalletError('NO_WALLET', 'No Ethereum wallet found. Install MetaMask or another wallet.');
}

/** Minta akun, pastikan chain benar, lalu kembalikan { address, wallet, client, config }. */
export async function connectWallet(provider = currentProvider()) {
  const config = await getConfig();
  const chain = toChain(config);
  const [account] = await provider.request({ method: 'eth_requestAccounts' });
  const address = getAddress(account);
  const wallet = createWalletClient({ account: address, chain, transport: custom(provider) });
  if ((await wallet.getChainId()) !== chain.id) {
    try {
      await wallet.switchChain({ id: chain.id });
    } catch (err) {
      if (err.code !== 4902) throw err; // 4902 = chain belum dikenal wallet
      await wallet.addChain({ chain });
      await wallet.switchChain({ id: chain.id });
    }
  }
  return { address, wallet, client: createClient(config), config };
}

/** Seperti connectWallet, tetapi akun aktif harus wallet yang tertaut ke sesi login. */
export async function connectAs(expected) {
  if (!expected) throw new WalletError('WALLET_NOT_LINKED', 'Link a wallet to your account first.');
  const session = await connectWallet();
  if (session.address !== getAddress(expected)) {
    throw new WalletError('WRONG_ACCOUNT', `Switch your wallet to ${expected} and try again.`);
  }
  return session;
}

/** Login dengan wallet, atau tautkan wallet ke akun yang sedang login. Menyimpan token; mengembalikan alamat. */
export async function signIn({ link = false } = {}) {
  const { address, wallet } = await connectWallet();
  const base = link ? '/api/auth/siwe/link' : '/api/auth/siwe';
  const { data } = await api.post(`${base}/challenge`, { address });
  const signature = await wallet.signMessage({ message: data.message });
  const res = await api.post(link ? base : `${base}/verify`, { nonce: data.nonce, signature });
  localStorage.setItem('token', res.data.token);
  return address;
}
