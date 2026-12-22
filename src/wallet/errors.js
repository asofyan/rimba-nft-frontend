// Tanpa viem, jadi aman di-import statis dari komponen.
import { getErrorMessage } from '../api';

/** Error dari modul wallet. `code` stabil untuk UI; `hash` terisi bila transaksi sudah terkirim. */
export class WalletError extends Error {
  constructor(code, message, extra) {
    super(message);
    this.name = 'WalletError';
    this.code = code;
    Object.assign(this, extra);
  }
}

/** User menekan "Reject" di wallet (EIP-1193 4001). viem membungkusnya di `cause`. */
export const isUserRejection = (err) => {
  for (let e = err; e; e = e.cause) if (e.code === 4001) return true;
  return false;
};

/** Satu pesan siap tampil untuk error apa pun dari signIn, mintNft, atau fungsi order. */
export const walletErrorMessage = (err, fallback = 'Something went wrong') => {
  if (isUserRejection(err)) return 'You rejected the request in your wallet.';
  if (err?.response || err?.isAxiosError) return getErrorMessage(err, fallback);
  return err?.shortMessage || err?.message || fallback;
};
