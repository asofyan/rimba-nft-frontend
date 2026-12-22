import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../api';
import NFTDetail from './NFTDetail';

vi.mock('../api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  getErrorMessage: (err, fallback) => err.message || fallback,
}));

const nft = {
  _id: '1', name: 'Meranti', description: 'Pohon', metadataURL: 'http://localhost/m.json', uploadedBy: 'u1',
  attributes: [{ trait_type: 'Luas', value: '10 Ha' }], minted: false, tokenId: null, owner: null,
};
const mintedNft = { ...nft, minted: true, tokenId: '0', contractAddress: '0xC0', owner: '0xA1', mintTxHash: '0xabc' };

const renderDetail = () =>
  render(
    <MemoryRouter initialEntries={['/nfts/1']}>
      <Routes><Route path="/nfts/:id" element={<NFTDetail />} /></Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

test('pengunjung melihat detail dan data token, termasuk token ID 0', async () => {
  api.get.mockResolvedValue({ data: mintedNft });
  renderDetail();
  expect(await screen.findByRole('heading', { name: 'Meranti' })).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/api/nfts/1');
  expect(screen.getByText('Luas: 10 Ha')).toBeInTheDocument();
  expect(screen.getByRole('row', { name: 'Token ID 0' })).toBeInTheDocument();
  expect(screen.getByText('0xA1')).toBeInTheDocument();
  expect(screen.queryByText('Edit')).not.toBeInTheDocument();
});

test('uploader melihat pesan gagal, lalu data token setelah mint berhasil', async () => {
  localStorage.setItem('token', `x.${btoa(JSON.stringify({ id: 'u1', role: 'Subscriber', exp: 9999999999 }))}.x`);
  api.get.mockResolvedValue({ data: nft });
  api.post.mockRejectedValueOnce(new Error('Server error')).mockResolvedValueOnce({ data: { nftRecord: mintedNft } });
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: 'Mint' }));
  expect(await screen.findByText('Server error')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Mint' }));
  expect(await screen.findByText('0xabc')).toBeInTheDocument();
  expect(screen.queryByText('Server error')).not.toBeInTheDocument();
});

test('menampilkan pesan bila NFT tidak ada', async () => {
  api.get.mockRejectedValue(new Error('NFT not found'));
  renderDetail();
  expect(await screen.findByText('NFT not found')).toBeInTheDocument();
});
