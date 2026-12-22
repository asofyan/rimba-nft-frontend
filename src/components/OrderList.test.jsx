import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import api from '../api';
import { cancelOrder } from '../wallet/trade';
import OrderList from './OrderList';

vi.mock('../api', () => ({
  default: { get: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));
vi.mock('../wallet/trade', () => ({ cancelOrder: vi.fn() }));

const me = `0x${'A1'.repeat(20)}`;
const other = `0x${'b2'.repeat(20)}`;
const order = {
  orderHash: '0x01',
  kind: 'listing',
  status: 'active',
  reason: null,
  nftId: 'n1',
  tokenId: '7',
  offerer: me,
  priceWei: '1500000000000000000',
  currency: 'ETH',
  endTime: '2999-01-01T00:00:00.000Z',
};

const mockOrders = (...items) =>
  api.get.mockResolvedValue({ data: { items, page: 1, limit: 20, total: items.length, totalPages: 1 } });
const loginAs = (walletAddress) =>
  localStorage.setItem('token', `x.${btoa(JSON.stringify({ id: 'u1', role: 'Subscriber', walletAddress, exp: 9999999999 }))}.x`);
const renderList = (props) =>
  render(
    <MemoryRouter>
      <OrderList kind="listing" offerer={me} {...props} />
    </MemoryRouter>
  );
const cancelButton = () => screen.queryByRole('button', { name: /^Cancel/ });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  loginAs(me);
  mockOrders(order);
});

test('meminta order sesuai jenis dan wallet, lalu menampilkan token, harga, dan waktu berakhir', async () => {
  mockOrders({ ...order, kind: 'offer', currency: 'WETH' });
  renderList({ kind: 'offer' });
  expect(await screen.findByRole('link', { name: 'Token #7' })).toHaveAttribute('href', '/nfts/n1');
  expect(api.get.mock.lastCall).toMatchObject(['/api/orders', { params: { kind: 'offer', offerer: me, page: 1 } }]);
  expect(screen.getByText('1.5 WETH')).toBeInTheDocument();
  expect(screen.getByText(new Date(order.endTime).toLocaleString())).toBeInTheDocument();
});

test('nama NFT dipakai bila ada; nama kosong kembali ke nomor token', async () => {
  mockOrders({ ...order, nftName: 'Meranti Merah' }, { ...order, orderHash: '0x02', tokenId: '8', nftName: null });
  renderList();
  expect(await screen.findByRole('link', { name: 'Meranti Merah' })).toHaveAttribute('href', '/nfts/n1');
  expect(screen.getByRole('link', { name: 'Token #8' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancel Meranti Merah' })).toBeInTheDocument();
});

test.each([
  ['active', null, 'Active', true],
  ['inactive', 'NOT_APPROVED', 'Inactive', true],
  ['filled', null, 'Filled', false],
  ['cancelled', 'COUNTER_CHANGED', 'Cancelled', false],
  ['expired', null, 'Expired', false],
])('status %s: label dan tombol batal di profil sendiri', async (status, reason, label, canCancel) => {
  mockOrders({ ...order, status, reason });
  renderList();
  expect(await screen.findByText(label)).toBeInTheDocument();
  expect(Boolean(cancelButton())).toBe(canCancel);
});

test.each([
  ['NOT_OWNER', /no longer owns/],
  ['NOT_APPROVED', /not approved/],
  ['TOKEN_MISSING', /does not exist/],
  ['ALREADY_OWNER', /already owns/],
  ['INSUFFICIENT_WETH', /WETH/],
  ['RECHECKING', 'Being re-checked on chain. This usually takes a few seconds.'],
  ['SIGNATURE_INVALID', 'The wallet no longer accepts this signature.'],
  ['SOMETHING_NEW', /SOMETHING_NEW/],
])('order inactive menjelaskan %s dan bahwa order bisa aktif lagi', async (reason, text) => {
  mockOrders({ ...order, status: 'inactive', reason });
  renderList();
  const row = (await screen.findByText('Inactive')).closest('tr');
  expect(within(row).getByText(text)).toBeInTheDocument();
  expect(within(row).getByText(/become active again/)).toBeInTheDocument();
});

test('TOKEN_REUSED: pemilik melihat penjelasan dan tombol batal sampai dibatalkan; orang lain tidak', async () => {
  mockOrders({ ...order, status: 'cancelled', reason: 'TOKEN_REUSED' });
  cancelOrder.mockResolvedValue('0xhash');
  const { unmount } = renderList();
  expect(await screen.findByText(/can still be executed on chain/)).toBeInTheDocument();
  await act(async () => fireEvent.click(cancelButton()));
  expect(cancelButton()).not.toBeInTheDocument();
  expect(screen.queryByText(/can still be executed/)).not.toBeInTheDocument();
  unmount();
  loginAs(other);
  renderList();
  await screen.findByText('Cancelled');
  expect(cancelButton()).not.toBeInTheDocument();
  expect(screen.queryByText(/can still be executed/)).not.toBeInTheDocument();
});

test('stillExecutable dari server mengalahkan reason', async () => {
  mockOrders({ ...order, status: 'cancelled', reason: 'TOKEN_REUSED', stillExecutable: false });
  renderList();
  await screen.findByText('Cancelled');
  expect(cancelButton()).not.toBeInTheDocument();
});

test.each([
  ['wallet lain', other],
  ['akun tanpa wallet', null],
])('%s tidak melihat tombol batal', async (_, wallet) => {
  loginAs(wallet);
  renderList();
  await screen.findByText('Active');
  expect(cancelButton()).not.toBeInTheDocument();
});

test('pengunjung tidak melihat tombol batal; huruf besar kecil alamat tidak berpengaruh', async () => {
  localStorage.clear();
  const { unmount } = renderList();
  await screen.findByText('Active');
  expect(cancelButton()).not.toBeInTheDocument();
  unmount();
  loginAs(me);
  renderList({ offerer: `0x${me.slice(2).toLowerCase()}` });
  await screen.findByText('Active');
  expect(cancelButton()).toBeInTheDocument();
});

test('batal mematikan semua tombol selama transaksi, lalu order menjadi Cancelled', async () => {
  mockOrders(order, { ...order, orderHash: '0x02', tokenId: '8' });
  let finish;
  cancelOrder.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  renderList();
  const [first, second] = await screen.findAllByRole('button', { name: /^Cancel/ });
  await act(async () => fireEvent.click(first));
  expect(first).toBeDisabled();
  expect(second).toBeDisabled();
  expect(first).toHaveTextContent('Cancelling…');
  fireEvent.click(second);
  await act(async () => finish('0xhash'));
  expect(cancelOrder).toHaveBeenCalledTimes(1);
  expect(cancelOrder).toHaveBeenCalledWith({ orderHash: '0x01', walletAddress: me });
  expect(screen.getByText('Cancelled')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /^Cancel/ })).toHaveLength(1);
  expect(second).toBeEnabled();
});

test('user menolak: pesan jelas dan tombol bisa dipakai lagi', async () => {
  cancelOrder.mockRejectedValue(Object.assign(new Error('x'), { code: 4001 }));
  renderList();
  fireEvent.click(await screen.findByRole('button', { name: /^Cancel/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('You rejected the request in your wallet.');
  expect(cancelButton()).toBeEnabled();
  expect(screen.getByText('Active')).toBeInTheDocument();
});

test('kosong dan gagal memuat', async () => {
  mockOrders();
  const { unmount } = renderList({ kind: 'offer' });
  expect(await screen.findByText('No offers.')).toBeInTheDocument();
  unmount();
  api.get.mockRejectedValue(new Error('x'));
  renderList();
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load listings');
});
