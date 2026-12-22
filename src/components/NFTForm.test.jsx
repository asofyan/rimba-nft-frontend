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

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

beforeEach(() => {
  vi.clearAllMocks();
  api.put.mockResolvedValue({ data: {} });
});

test('memuat satu item, menyimpan tanpa bidPrice, lalu membuka detail', async () => {
  api.get.mockResolvedValue({ data: nft });
  renderEdit();
  expect(await screen.findByLabelText('Name')).toHaveValue('Meranti');
  expect(api.get).toHaveBeenCalledWith('/api/nfts/1');
  expect(screen.queryByLabelText(/price/i)).not.toBeInTheDocument();
  save();
  expect(await screen.findByText('halaman detail')).toBeInTheDocument();
  expect(api.put).toHaveBeenCalledWith('/api/nfts/1', { name: 'Meranti', description: 'Pohon', attributes: '[]' });
});

test('NFT yang sudah di-mint: metadata terkunci dan tidak ada yang bisa disimpan', async () => {
  api.get.mockResolvedValue({ data: { ...nft, minted: true } });
  renderEdit();
  expect(await screen.findByLabelText('Name')).toBeDisabled();
  expect(screen.getByLabelText('Description')).toBeDisabled();
  expect(screen.getByLabelText('Attributes (JSON, optional)')).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Save Changes' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Back to NFT' })).toHaveAttribute('href', '/nfts/1');
});

test('mengosongkan atribut mengirim "[]"', async () => {
  api.get.mockResolvedValue({ data: { ...nft, attributes: [{ trait_type: 'Luas', value: '10 Ha' }] } });
  renderEdit();
  fireEvent.change(await screen.findByLabelText('Attributes (JSON, optional)'), { target: { value: '' } });
  save();
  await waitFor(() =>
    expect(api.put).toHaveBeenCalledWith('/api/nfts/1', { name: 'Meranti', description: 'Pohon', attributes: '[]' })
  );
});

test('gagal memuat: hanya pesan dan tautan kembali, tanpa form', async () => {
  api.get.mockRejectedValue(new Error('x'));
  renderEdit();
  expect(await screen.findByText('Failed to load NFT')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to gallery' })).toHaveAttribute('href', '/nfts');
  expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
});

test('upload tidak mengirim bidPrice', async () => {
  api.post.mockResolvedValue({ data: {} });
  const { container } = render(<MemoryRouter><NFTForm /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'A' } });
  fireEvent.submit(container.querySelector('form'));
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  expect(api.post.mock.lastCall[1].has('bidPrice')).toBe(false);
});
