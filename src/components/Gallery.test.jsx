import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import api from '../api';
import Gallery from './Gallery';

vi.mock('../api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));

const loginAs = (role, id = 'u1') =>
  localStorage.setItem('token', `x.${btoa(JSON.stringify({ id, role, username: 'u', exp: 9999999999 }))}.x`);

const nft = { _id: '1', name: 'Meranti', description: 'Pohon', attributes: [], minted: false, uploadedBy: 'u1' };

const renderGallery = (props, url = '/nfts') =>
  render(<MemoryRouter initialEntries={[url]}><Gallery {...props} /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.get.mockResolvedValue({ data: { items: [nft], page: 1, limit: 12, total: 30, totalPages: 3 } });
});

test('uploader bisa mint dan melihat hash transaksi', async () => {
  loginAs('Subscriber');
  api.post.mockResolvedValue({
    data: { nftRecord: { ...nft, minted: true, mintTxHash: '0x1234567890abcdef1234' } },
  });
  renderGallery();
  fireEvent.click(await screen.findByRole('button', { name: 'Mint' }));
  expect(await screen.findByText(/0x1234567890abcdef/)).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/api/nfts/1/mint');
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

test('SuperAdmin bisa mengurus NFT milik orang lain', async () => {
  loginAs('SuperAdmin', 'admin');
  renderGallery();
  expect(await screen.findByRole('button', { name: 'Mint' })).toBeInTheDocument();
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
