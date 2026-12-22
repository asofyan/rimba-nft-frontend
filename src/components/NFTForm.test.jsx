import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../api';
import NFTForm from './NFTForm';

vi.mock('../api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));

const nft = { _id: '1', name: 'Meranti', description: 'Pohon', bidPrice: 1, attributes: [], minted: false };

const renderEdit = () =>
  render(
    <MemoryRouter initialEntries={['/nfts/1/edit']}>
      <Routes>
        <Route path="/nfts/:id/edit" element={<NFTForm />} />
        <Route path="/nfts/:id" element={<p>halaman detail</p>} />
      </Routes>
    </MemoryRouter>
  );

const setPriceAndSave = () => {
  fireEvent.change(screen.getByLabelText('Bid Price (ETH)'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
};

beforeEach(() => {
  vi.clearAllMocks();
  api.put.mockResolvedValue({ data: {} });
});

test('memuat satu item, menyimpan, lalu membuka detail', async () => {
  api.get.mockResolvedValue({ data: nft });
  renderEdit();
  expect(await screen.findByLabelText('Name')).toHaveValue('Meranti');
  expect(api.get).toHaveBeenCalledWith('/api/nfts/1');
  setPriceAndSave();
  expect(await screen.findByText('halaman detail')).toBeInTheDocument();
  expect(api.put).toHaveBeenCalledWith('/api/nfts/1', { name: 'Meranti', description: 'Pohon', bidPrice: 2 });
});

test('NFT yang sudah di-mint: metadata terkunci, hanya bidPrice terkirim', async () => {
  api.get.mockResolvedValue({ data: { ...nft, minted: true } });
  renderEdit();
  expect(await screen.findByLabelText('Name')).toBeDisabled();
  expect(screen.getByLabelText('Description')).toBeDisabled();
  expect(screen.getByLabelText('Attributes (JSON, optional)')).toBeDisabled();
  setPriceAndSave();
  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/api/nfts/1', { bidPrice: 2 }));
});
