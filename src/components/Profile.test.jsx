import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../api';
import Profile from './Profile';

vi.mock('../api', () => ({
  default: { get: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));

const address = `0x${'a1'.repeat(20)}`;
const nft = { _id: '1', name: 'Meranti', attributes: [], minted: true };

const renderProfile = (path = address) =>
  render(
    <MemoryRouter initialEntries={[`/profile/${path}`]}>
      <Routes>
        <Route path="/profile/:address" element={<Profile />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue({ data: { items: [nft], page: 1, limit: 12, total: 1, totalPages: 1 } });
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
