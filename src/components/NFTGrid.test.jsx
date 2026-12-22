import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import api from '../api';
import NFTGrid from './NFTGrid';

vi.mock('../api', () => ({
  default: { get: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));

const pageOf = (name, page = 1, totalPages = 3) => ({
  data: { items: [{ _id: name, name, attributes: [], minted: true }], page, limit: 12, total: 30, totalPages },
});

let router;
const renderGrid = (url = '/', params = { owner: '0xA1' }) => {
  router = createMemoryRouter([{ path: '/', element: <NFTGrid params={params} /> }], { initialEntries: [url] });
  return render(<RouterProvider router={router} />);
};

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockImplementation(async (_, { params }) => pageOf(`NFT ${params.page}`, params.page));
});

test('meminta NFT sesuai params dan pindah halaman tanpa membuang isi URL lain', async () => {
  renderGrid('/?tab=nfts');
  expect(screen.getByRole('status')).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'NFT 1' })).toHaveAttribute('href', '/nfts/NFT 1');
  expect(api.get).toHaveBeenCalledTimes(1); // params baru tiap render tidak memicu request baru
  expect(api.get.mock.lastCall).toMatchObject(['/api/nfts', { params: { owner: '0xA1', page: 1, limit: 12 } }]);
  fireEvent.click(screen.getByText('Next'));
  expect(await screen.findByText('NFT 2')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?tab=nfts&page=2');
  await act(async () => router.navigate(-1));
  expect(await screen.findByText('NFT 1')).toBeInTheDocument();
});

test('kosong menampilkan pesan', async () => {
  api.get.mockResolvedValue({ data: { items: [], page: 1, limit: 12, total: 0, totalPages: 0 } });
  renderGrid();
  expect(await screen.findByText(/No NFTs here/)).toBeInTheDocument();
  expect(screen.queryByText('Next')).not.toBeInTheDocument();
});

test('gagal memuat menampilkan error', async () => {
  api.get.mockRejectedValue(new Error('x'));
  renderGrid();
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load NFTs');
});

test.each(['-1', '0', 'abc', '1.5'])('?page=%s dianggap halaman 1', async (page) => {
  renderGrid(`/?page=${page}`);
  await screen.findByText('NFT 1');
  expect(api.get.mock.calls.map(([, { params }]) => params.page)).toEqual([1]);
});

test('halaman melewati akhir diganti ke halaman terakhir', async () => {
  renderGrid('/?page=9&tab=nfts');
  expect(await screen.findByText('NFT 3')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?tab=nfts&page=3');
  expect(router.state.historyAction).toBe('REPLACE');
});

test('item lama hilang saat memuat dan jawaban yang terlambat diabaikan', async () => {
  const pending = {};
  api.get.mockImplementation((_, { params }) => new Promise((resolve) => (pending[params.page] = resolve)));
  renderGrid();
  const late = pending[1];
  await act(async () => router.navigate('/?page=2'));
  await act(async () => pending[2](pageOf('Dua', 2)));
  await act(async () => late(pageOf('Satu', 1)));
  expect(screen.getByText('Dua')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
  expect(screen.queryByText('Dua')).not.toBeInTheDocument();
});
