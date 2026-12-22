import { WalletError, isUserRejection, walletErrorMessage } from './errors';

const rejected = Object.assign(new Error('luar'), { cause: { cause: { code: 4001 } } });

test('penolakan user dikenali walau dibungkus viem', () => {
  expect(isUserRejection(rejected)).toBe(true);
  expect(isUserRejection(new Error('lain'))).toBe(false);
  expect(walletErrorMessage(rejected)).toBe('You rejected the request in your wallet.');
});

test('pesan diambil dari server, wallet, viem, lalu cadangan', () => {
  expect(walletErrorMessage({ response: { data: { error: 'Already linked' } } })).toBe('Already linked');
  expect(walletErrorMessage(new WalletError('NO_WALLET', 'No wallet'))).toBe('No wallet');
  expect(walletErrorMessage(Object.assign(new Error('panjang'), { shortMessage: 'pendek' }))).toBe('pendek');
  expect(walletErrorMessage(Object.assign(new Error('Network Error'), { isAxiosError: true }), 'Failed')).toBe('Failed');
  expect(walletErrorMessage(undefined, 'Failed')).toBe('Failed');
});
