import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import api from '../api';
import Profile from './Profile';

vi.mock('../api', () => ({
  default: { get: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));
vi.mock('./ActivityList', () => ({ default: ({ address }) => <p>Activity of {address}</p> }));

const address = `0x${'a1'.repeat(20)}`;
const nft = { _id: '1', name: 'Meranti', attributes: [], minted: true };

let router;
const renderProfile = (path = address) => {
  router = createMemoryRouter([{ path: '/profile/:address', element: <Profile /> }], {
    initialEntries: [`/profile/${path}`],
  });
  return render(<RouterProvider router={router} />);
};

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockImplementation(async (url) => ({
    data: { items: url === '/api/nfts' ? [nft] : [], page: 1, limit: 12, total: 1, totalPages: 1 },
  }));
});

test('menampilkan alamat dan NFT milik wallet itu', async () => {
  renderProfile();
  expect(screen.getByRole('heading', { name: 'Profile' })).toBeInTheDocument();
  expect(screen.getByText(address)).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Meranti' })).toBeInTheDocument();
  expect(api.get.mock.lastCall).toMatchObject(['/api/nfts', { params: { owner: address, page: 1 } }]);
});

test('wallet tanpa NFT', async () => {
  api.get.mockResolvedValue({ data: { items: [], page: 1, limit: 12, total: 0, totalPages: 0 } });
  renderProfile();
  expect(await screen.findByText(/No NFTs here/)).toBeInTheDocument();
});

test('gagal memuat menampilkan error', async () => {
  api.get.mockRejectedValue(new Error('x'));
  renderProfile();
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load NFTs');
});

test('alamat tidak valid tidak memicu request', () => {
  renderProfile('0xA1');
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid address');
  expect(api.get).not.toHaveBeenCalled();
});

test('tab memuat isinya sendiri, disimpan di URL, dan mulai dari halaman 1', async () => {
  renderProfile(`${address}?page=1`);
  await screen.findByText('Meranti');
  fireEvent.click(screen.getByRole('tab', { name: 'Listings' }));
  expect(await screen.findByText('No listings.')).toBeInTheDocument();
  expect(screen.queryByText('Meranti')).not.toBeInTheDocument();
  expect(router.state.location.search).toBe('?tab=listings');
  expect(api.get.mock.lastCall).toMatchObject(['/api/orders', { params: { kind: 'listing', offerer: address } }]);

  fireEvent.click(screen.getByRole('tab', { name: 'Offers' }));
  expect(await screen.findByText('No offers.')).toBeInTheDocument();
  expect(api.get.mock.lastCall[1].params.kind).toBe('offer');

  fireEvent.click(screen.getByRole('tab', { name: 'Activity' }));
  expect(await screen.findByText(`Activity of ${address}`)).toBeInTheDocument();

  await act(async () => router.navigate(-1));
  expect(await screen.findByText('No offers.')).toBeInTheDocument();
});

test('tab dari URL langsung terbuka; tab tidak dikenal menjadi NFTs', async () => {
  const { unmount } = renderProfile(`${address}?tab=offers`);
  expect(await screen.findByText('No offers.')).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledTimes(1);
  unmount();
  renderProfile(`${address}?tab=xyz`);
  expect(await screen.findByText('Meranti')).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'NFTs' })).toHaveAttribute('aria-selected', 'true');
});
