import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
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

let router;
const renderGallery = (props, url = '/nfts') => {
  router = createMemoryRouter([{ path: '/nfts', element: <Gallery {...props} /> }], { initialEntries: [url] });
  return render(<RouterProvider router={router} />);
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.get.mockResolvedValue({ data: { items: [nft], page: 1, limit: 12, total: 30, totalPages: 3 } });
});

test('uploader bisa mint dan melihat hash transaksi', async () => {
  loginAs('Subscriber');
  mintNft.mockResolvedValue('0x1234567890abcdef1234');
  api.get.mockImplementation(async (url) =>
    url === '/api/nfts'
      ? listOf([nft])
      : { data: { ...nft, minted: true, owner: '0xA1', mintTxHash: '0x1234567890abcdef1234' } }
  );
  renderGallery();
  await confirmMint();
  expect(await screen.findByText(/0x1234567890abcdef/)).toBeInTheDocument();
  expect(mintNft).toHaveBeenCalledWith({ nftId: '1', royaltyBps: 0, walletAddress: '0xA1' });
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
  expect(api.get).toHaveBeenLastCalledWith('/api/nfts', {
    params: { page: 2, limit: 12, sort: 'newest', uploadedBy: undefined },
  });
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() => expect(api.get.mock.lastCall[1].params.page).toBe(3));
  fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'oldest' } });
  await waitFor(() => expect(api.get.mock.lastCall[1].params).toMatchObject({ page: 1, sort: 'oldest' }));
});

test('mine hanya meminta NFT milik user yang login', async () => {
  loginAs('Subscriber');
  renderGallery({ mine: true });
  expect(await screen.findByRole('heading', { name: 'My NFTs' })).toBeInTheDocument();
  expect(api.get.mock.lastCall[1].params.uploadedBy).toBe('u1');
});

const pageOf = (name, page, totalPages = 3) => ({
  data: { items: [{ ...nft, name }], page, limit: 12, total: 30, totalPages },
});

test('saat pindah halaman, item lama hilang dan jawaban yang terlambat diabaikan', async () => {
  const pending = {};
  api.get.mockImplementation((_, { params }) => new Promise((resolve) => (pending[params.page] = resolve)));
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
  api.get.mockReturnValue(new Promise(() => {}));
  fireEvent.click(screen.getByText('Next'));
  await act(async () => finishMint('0xabc'));
  expect(screen.getByRole('status')).toBeInTheDocument();
});

test.each(['-1', '0', 'abc', '1.5'])('?page=%s dianggap halaman 1', async (page) => {
  renderGallery({}, `/nfts?page=${page}`);
  await screen.findByText('Meranti');
  expect(api.get.mock.calls.map(([, { params }]) => params.page)).toEqual([1]);
});

test('halaman melewati akhir diganti ke halaman terakhir', async () => {
  api.get.mockImplementation(async (_, { params }) =>
    params.page > 3 ? { data: { items: [], page: params.page, limit: 12, total: 30, totalPages: 3 } } : pageOf('Akhir', 3)
  );
  renderGallery({}, '/nfts?page=9&sort=oldest');
  expect(await screen.findByText('Akhir')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?sort=oldest&page=3');
  expect(router.state.historyAction).toBe('REPLACE');
});

test('galeri kosong dengan ?page=2 kembali ke halaman 1 dan menampilkan pesan', async () => {
  api.get.mockResolvedValue({ data: { items: [], page: 1, limit: 12, total: 0, totalPages: 0 } });
  renderGallery({}, '/nfts?page=2');
  expect(await screen.findByText(/No NFTs here/)).toBeInTheDocument();
  expect(api.get.mock.lastCall[1].params.page).toBe(1);
});
