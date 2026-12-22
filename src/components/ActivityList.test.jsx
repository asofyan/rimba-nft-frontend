import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import api from '../api';
import ActivityList from './ActivityList';

vi.mock('../api', () => ({
  default: { get: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));

const SELLER = '0xFFcf8FDEE72ac11b5c542428B35EEF5769C409f0';
const BUYER = '0xe78A0F7E598Cc8b0Bb87894B0F60dD2a88d6a8Ab';
const ZERO = '0x0000000000000000000000000000000000000000';
const base = { nftId: 'n1', tokenId: '1', priceWei: null, currency: null, timestamp: '2026-12-01T00:00:00.000Z' };
const activities = [
  { ...base, _id: 'a3', type: 'cancel', from: SELLER, to: null, txHash: '0xccc' },
  { ...base, _id: 'a2', type: 'sale', from: SELLER, to: BUYER, priceWei: '1500000000000000001', currency: 'WETH', txHash: '0xbbb' },
  { ...base, _id: 'a1', type: 'mint', from: ZERO, to: SELLER, txHash: '0xaaa' },
];
const page = (items, extra) => ({ data: { items, page: 1, limit: 10, total: items.length, totalPages: 1, ...extra } });

const renderList = (props) => render(<ActivityList {...props} />, { wrapper: MemoryRouter });

beforeEach(() => vi.clearAllMocks());

test('riwayat NFT: jenis, harga tepat, dan tautan profil', async () => {
  api.get.mockResolvedValue(page(activities));
  renderList({ nftId: 'n1' });
  const sale = (await screen.findByText('Sale')).closest('tr');
  expect(api.get).toHaveBeenCalledWith('/api/activities', {
    params: { nftId: 'n1', address: undefined, page: 1, limit: 10 },
  });
  expect(within(sale).getByText('1.500000000000000001 WETH')).toBeInTheDocument();
  expect(within(sale).getByRole('link', { name: '0xFFcf…09f0' })).toHaveAttribute('href', `/profile/${SELLER}`);
  expect(within(sale).getByRole('link', { name: '0xe78A…a8Ab' })).toHaveAttribute('href', `/profile/${BUYER}`);
  // Alamat nol (mint) dan penerima kosong (batal) bukan profil
  expect(within(screen.getByText('Mint').closest('tr')).getAllByRole('link')).toHaveLength(1);
  expect(within(screen.getByText('Order cancelled').closest('tr')).getAllByRole('link')).toHaveLength(1);
  expect(screen.queryByRole('columnheader', { name: 'Item' })).not.toBeInTheDocument();
});

test('riwayat alamat menautkan item, kecuali token tanpa NFT di situs', async () => {
  api.get.mockResolvedValue(page([activities[1], { ...activities[2], nftId: null, tokenId: '7' }]));
  renderList({ address: SELLER });
  expect(await screen.findByRole('link', { name: '#1' })).toHaveAttribute('href', '/nfts/n1');
  expect(api.get.mock.lastCall[1].params).toMatchObject({ address: SELLER, nftId: undefined });
  expect(screen.getByText('#7')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: '#7' })).not.toBeInTheDocument();
});

test('kosong dan gagal dimuat menampilkan pesan', async () => {
  api.get.mockResolvedValueOnce(page([]));
  const { unmount } = renderList({ nftId: 'n1' });
  expect(await screen.findByText('No activity yet.')).toBeInTheDocument();
  unmount();
  api.get.mockRejectedValueOnce(new Error('x'));
  renderList({ nftId: 'n1' });
  expect(await screen.findByText('Failed to load activity')).toBeInTheDocument();
});

test('pindah halaman, lalu kembali ke halaman 1 saat NFT berganti', async () => {
  api.get.mockResolvedValue(page(activities, { totalPages: 2 }));
  const { rerender } = renderList({ nftId: 'n1' });
  fireEvent.click(await screen.findByText('Next'));
  await screen.findByText('2 / 2');
  expect(api.get.mock.lastCall[1].params.page).toBe(2);
  rerender(<ActivityList nftId="n2" />);
  await screen.findByText('1 / 2');
  expect(api.get.mock.lastCall[1].params).toMatchObject({ nftId: 'n2', page: 1 });
});

test('jawaban lama yang terlambat diabaikan', async () => {
  const pending = {};
  api.get.mockImplementation((_, { params }) => new Promise((resolve) => (pending[params.nftId] = resolve)));
  const { rerender } = renderList({ nftId: 'n1' });
  rerender(<ActivityList nftId="n2" />);
  await act(async () => pending.n2(page([activities[0]])));
  await act(async () => pending.n1(page([activities[1]])));
  expect(screen.getByText('Order cancelled')).toBeInTheDocument();
  expect(screen.queryByText('Sale')).not.toBeInTheDocument();
});
