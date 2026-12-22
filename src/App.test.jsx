import { render, screen } from '@testing-library/react';
import api from './api';
import App from './App';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));

const nft = { _id: '1', name: 'Meranti', attributes: [], minted: false, uploadedBy: 'u1' };

const openAs = (path, role, claims) => {
  localStorage.clear();
  if (role) {
    localStorage.setItem('token', `x.${btoa(JSON.stringify({ id: 'u1', role, username: 'u', exp: 9999999999, ...claims }))}.x`);
  }
  window.history.pushState({}, '', path);
  render(<App />);
};

beforeEach(() => {
  api.get.mockImplementation(async (url) => ({
    data: url === '/api/nfts' ? { items: [nft], page: 1, limit: 12, total: 1, totalPages: 1 } : nft,
  }));
});

test('pengunjung tanpa login langsung melihat galeri', async () => {
  openAs('/');
  expect(await screen.findByRole('heading', { name: 'NFT Gallery' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Login' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'My NFTs' })).not.toBeInTheDocument();
});

test('pengunjung tanpa login bisa membuka halaman detail', async () => {
  openAs('/nfts/1');
  expect(await screen.findByRole('heading', { name: 'Meranti' })).toBeInTheDocument();
});

test('/nfts/mine butuh login dan tidak dianggap sebagai ID', async () => {
  openAs('/nfts/mine');
  expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument();
});

test('penjual bisa membuka My NFTs', async () => {
  openAs('/nfts/mine', 'Subscriber');
  expect(await screen.findByRole('heading', { name: 'My NFTs' })).toBeInTheDocument();
});

test.each([
  ['/collections/0xC0', 'Collection'],
  ['/profile/0xA1', 'Profile'],
])('%s terbuka tanpa login', async (path, heading) => {
  openAs(path);
  expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
});

test('user dengan wallet tertaut melihat tautan ke profilnya', async () => {
  openAs('/nfts', 'Subscriber', { walletAddress: '0xA1' });
  expect(await screen.findByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile/0xA1');
});
