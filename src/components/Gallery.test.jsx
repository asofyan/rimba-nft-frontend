import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import axios from 'axios';
import api from '../api';
import { mintNft } from '../wallet/trade';
import Gallery from './Gallery';

vi.mock('../api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));

vi.mock('../wallet/trade', () => ({ mintNft: vi.fn() }));

const loginAs = (role, id = 'u1') =>
  localStorage.setItem(
    'token',
    `x.${btoa(JSON.stringify({ id, role, username: 'u', walletAddress: '0xA1', exp: 9999999999 }))}.x`
  );
const listOf = (items) => ({ data: { items, page: 1, limit: 12, total: 30, totalPages: 3 } });
const confirmMint = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Mint' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm mint' }));
};

const nft = { _id: '1', name: 'Meranti', description: 'Pohon', attributes: [], minted: false, uploadedBy: 'u1' };

// GET /api/traits selalu dijawab sama; tiap tes hanya mengatur endpoint lain
const mockGet = (handler) =>
  api.get.mockImplementation((url, options) =>
    url === '/api/traits'
      ? Promise.resolve({ data: { items: [{ trait_type: 'Species', values: [{ value: 'Ulin', count: 1 }, { value: 'Jati', count: 2 }] }] } })
      : handler(url, options)
  );
const listCalls = () => api.get.mock.calls.filter(([url]) => url === '/api/nfts').map(([, { params }]) => params);

let router;
const renderGallery = (props, url = '/nfts') => {
  router = createMemoryRouter([{ path: '/nfts', element: <Gallery {...props} /> }], { initialEntries: [url] });
  return render(<RouterProvider router={router} />);
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockGet(async () => ({ data: { items: [nft], page: 1, limit: 12, total: 30, totalPages: 3 } }));
});

test('uploader bisa mint dan melihat hash transaksi', async () => {
  loginAs('Subscriber');
  mintNft.mockResolvedValue('0x1234567890abcdef1234');
  mockGet(async (url) =>
    url === '/api/nfts' || url === '/api/activities'
      ? listOf([nft])
      : { data: { ...nft, minted: true, owner: '0xA1', mintTxHash: '0x1234567890abcdef1234' } }
  );
  renderGallery();
  await confirmMint();
  expect(await screen.findByText(/0x1234567890abcdef/)).toBeInTheDocument();
  expect(mintNft).toHaveBeenCalledWith(expect.objectContaining({ nftId: '1', royaltyBps: 0, walletAddress: '0xA1' }));
  expect(screen.getByText('Minted')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mint' })).not.toBeInTheDocument();
});

test.each([
  ['pengunjung', null, null],
  ['Client', 'Client', 'u1'],
  ['Subscriber lain', 'Subscriber', 'u2'],
])('%s melihat NFT tanpa tombol Mint dan Edit', async (_, role, id) => {
  if (role) loginAs(role, id);
  renderGallery();
  expect(await screen.findByRole('link', { name: 'Meranti' })).toHaveAttribute('href', '/nfts/1');
  expect(screen.queryByRole('button', { name: 'Mint' })).not.toBeInTheDocument();
  expect(screen.queryByText('Edit')).not.toBeInTheDocument();
});

test('SuperAdmin bisa mengedit NFT milik orang lain, tetapi tidak mint', async () => {
  loginAs('SuperAdmin', 'admin');
  renderGallery();
  expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mint' })).not.toBeInTheDocument();
});

test('pindah halaman dan ganti urutan meminta data baru', async () => {
  renderGallery({}, '/nfts?page=2');
  await screen.findByText('Meranti');
  expect(listCalls()).toEqual([{ page: 2, limit: 12, sort: 'newest' }]);
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() => expect(listCalls().at(-1).page).toBe(3));
  fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'oldest' } });
  await waitFor(() => expect(listCalls().at(-1)).toMatchObject({ page: 1, sort: 'oldest' }));
});

test('mine hanya meminta NFT milik user yang login', async () => {
  loginAs('Subscriber');
  renderGallery({ mine: true });
  expect(await screen.findByRole('heading', { name: 'My NFTs' })).toBeInTheDocument();
  expect(listCalls().at(-1).uploadedBy).toBe('u1');
});

const pageOf = (name, page, totalPages = 3) => ({
  data: { items: [{ ...nft, name }], page, limit: 12, total: 30, totalPages },
});

test('saat pindah halaman, item lama hilang dan jawaban yang terlambat diabaikan', async () => {
  const pending = {};
  mockGet((_, { params }) => new Promise((resolve) => (pending[params.page] = resolve)));
  renderGallery();
  await act(async () => pending[1](pageOf('Satu', 1)));
  fireEvent.click(screen.getByText('Next'));
  expect(screen.queryByText('Satu')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toBeInTheDocument();
  await act(async () => pending[2](pageOf('Dua', 2)));
  fireEvent.click(screen.getByText('Next'));
  const late = pending[3];
  await act(async () => router.navigate(-1));
  await act(async () => pending[2](pageOf('Dua', 2)));
  await act(async () => late(pageOf('Tiga', 3)));
  expect(screen.getByText('Dua')).toBeInTheDocument();
  expect(screen.queryByText('Tiga')).not.toBeInTheDocument();
});

test('mint yang selesai saat halaman lain dimuat tidak merusak galeri', async () => {
  loginAs('Subscriber');
  let finishMint;
  mintNft.mockReturnValue(new Promise((resolve) => (finishMint = resolve)));
  renderGallery();
  await confirmMint();
  await waitFor(() => expect(mintNft).toHaveBeenCalled());
  mockGet(() => new Promise(() => {}));
  fireEvent.click(screen.getByText('Next'));
  await act(async () => finishMint('0xabc'));
  expect(screen.getByRole('status')).toBeInTheDocument();
});

test.each(['-1', '0', 'abc', '1.5'])('?page=%s dianggap halaman 1', async (page) => {
  renderGallery({}, `/nfts?page=${page}`);
  await screen.findByText('Meranti');
  expect(listCalls().map((params) => params.page)).toEqual([1]);
});

test('halaman melewati akhir diganti ke halaman terakhir', async () => {
  mockGet(async (_, { params }) =>
    params.page > 3 ? { data: { items: [], page: params.page, limit: 12, total: 30, totalPages: 3 } } : pageOf('Akhir', 3)
  );
  renderGallery({}, '/nfts?page=9&sort=oldest');
  expect(await screen.findByText('Akhir')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?sort=oldest&page=3');
  expect(router.state.historyAction).toBe('REPLACE');
});

test('galeri kosong dengan ?page=2 kembali ke halaman 1 dan menampilkan pesan', async () => {
  mockGet(async () => ({ data: { items: [], page: 1, limit: 12, total: 0, totalPages: 0 } }));
  renderGallery({}, '/nfts?page=2');
  expect(await screen.findByText(/No NFTs here/)).toBeInTheDocument();
  expect(listCalls().at(-1).page).toBe(1);
});

test('filter di URL menjadi parameter API; harga dalam wei dan trait berulang', async () => {
  renderGallery(
    {},
    '/nfts?q=ulin&trait=Species:Ulin&trait=Species:Jati&trait=Umur:10&listed=true&minPrice=0.5&maxPrice=2&sort=price_asc&page=2'
  );
  await screen.findByText('Meranti');
  expect(listCalls()).toEqual([
    {
      q: 'ulin',
      trait: ['Species:Ulin', 'Species:Jati', 'Umur:10'],
      listed: 'true',
      minPriceWei: '500000000000000000',
      maxPriceWei: '2000000000000000000',
      sort: 'price_asc',
      page: 2,
      limit: 12,
    },
  ]);
  const [, options] = api.get.mock.calls.find(([url]) => url === '/api/nfts');
  const sent = new URL(axios.getUri({ url: 'http://api/api/nfts', ...options })).searchParams;
  expect(sent.getAll('trait')).toEqual(['Species:Ulin', 'Species:Jati', 'Umur:10']);
});

test('ganti filter kembali ke halaman 1, dan Back memulihkan filter serta halaman', async () => {
  renderGallery({}, '/nfts?sort=oldest&page=2');
  await screen.findByText('Meranti');
  fireEvent.click(screen.getByLabelText('Ulin (1)'));
  await waitFor(() => expect(listCalls().at(-1)).toEqual({ trait: ['Species:Ulin'], sort: 'oldest', page: 1, limit: 12 }));
  fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'price_desc' } });
  await waitFor(() =>
    expect(listCalls().at(-1)).toEqual({ trait: ['Species:Ulin'], sort: 'price_desc', page: 1, limit: 12 })
  );
  await act(async () => router.navigate(-2));
  expect(listCalls().at(-1)).toEqual({ sort: 'oldest', page: 2, limit: 12 });
  expect(screen.getByLabelText('Ulin (1)')).not.toBeChecked();
  expect(screen.getByLabelText('Sort')).toHaveValue('oldest');
});

test('hapus filter meminta semua NFT lagi', async () => {
  renderGallery({}, '/nfts?q=ulin&minPrice=1&sort=oldest');
  await screen.findByText('Meranti');
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  await waitFor(() => expect(listCalls().at(-1)).toEqual({ sort: 'oldest', page: 1, limit: 12 }));
});

test('harga tidak valid tidak memicu request', async () => {
  renderGallery();
  await screen.findByText('Meranti');
  fireEvent.change(screen.getByLabelText('Min price (ETH)'), { target: { value: 'abc' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  expect(screen.getByText(/valid ETH amount/)).toBeInTheDocument();
  expect(listCalls()).toHaveLength(1);
});

test('harga tidak valid di URL menampilkan pesan tanpa meminta NFT', async () => {
  renderGallery({}, '/nfts?minPrice=2&maxPrice=1');
  await screen.findByLabelText('Ulin (1)');
  expect(screen.getByText(/must not be higher/)).toBeInTheDocument();
  expect(listCalls()).toEqual([]);
});

test('kotak cari tetap ada dan terfokus saat hasil dimuat', async () => {
  renderGallery();
  await screen.findByText('Meranti');
  const search = screen.getByLabelText('Search');
  search.focus();
  mockGet(() => new Promise(() => {}));
  fireEvent.change(search, { target: { value: 'ulin' } });
  expect(await screen.findByRole('status')).toBeInTheDocument();
  expect(listCalls().at(-1).q).toBe('ulin');
  expect(search).toHaveFocus();
});

test('hasil filter kosong tidak menyuruh upload', async () => {
  loginAs('Subscriber');
  mockGet(async () => ({ data: { items: [], page: 1, limit: 12, total: 0, totalPages: 0 } }));
  renderGallery({}, '/nfts?q=xyz');
  expect(await screen.findByText('No NFTs match these filters.')).toBeInTheDocument();
});
