// Penemuan dan pilihan wallet (EIP-6963), dengan window.ethereum sebagai cadangan.
// Tanpa viem, jadi aman di-import statis dari komponen.
import { WalletError } from './errors';

const STORAGE_KEY = 'wallet';
const announced = new Map();
const listeners = new Set();
let selectedId;

const notify = () => listeners.forEach((listener) => listener());

window.addEventListener('eip6963:announceProvider', ({ detail }) => {
  announced.set(detail.info.uuid, detail);
  notify();
});
window.dispatchEvent(new Event('eip6963:requestProvider'));

/** Semua wallet terpasang: [{ id, name, icon?, rdns?, provider }]. `id` hanya berlaku sampai halaman dimuat ulang. */
export function listWallets() {
  const wallets = [...announced.values()].map(({ info, provider }) => ({
    id: info.uuid,
    name: info.name,
    icon: info.icon,
    rdns: info.rdns,
    provider,
  }));
  if (!wallets.length && window.ethereum) {
    wallets.push({ id: 'injected', name: 'Browser wallet', provider: window.ethereum });
  }
  return wallets;
}

/** Wallet yang akan dipakai: satu-satunya yang ada, atau pilihan user. null bila belum jelas. */
export function getSelectedWallet() {
  const wallets = listWallets();
  if (wallets.length === 1) return wallets[0];
  const rdns = localStorage.getItem(STORAGE_KEY); // uuid berganti tiap muat halaman, rdns tidak
  return wallets.find((w) => w.id === selectedId) ?? wallets.find((w) => rdns && w.rdns === rdns) ?? null;
}

/** Simpan pilihan user, juga untuk kunjungan berikutnya. */
export function selectWallet(id) {
  const wallet = listWallets().find((w) => w.id === id);
  if (!wallet) throw new WalletError('NO_WALLET', 'This wallet is no longer available.');
  selectedId = id;
  if (wallet.rdns) localStorage.setItem(STORAGE_KEY, wallet.rdns);
  notify();
}

/** Panggil `listener` saat daftar atau pilihan wallet berubah. Mengembalikan fungsi untuk berhenti. */
export function onWalletsChange(listener) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
