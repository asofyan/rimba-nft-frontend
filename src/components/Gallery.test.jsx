import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import api from '../api';
import Gallery from './Gallery';

vi.mock('../api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  getErrorMessage: (err, fallback) => fallback,
}));

const loginAs = (role) =>
  localStorage.setItem('token', `x.${btoa(JSON.stringify({ role, username: 'u', exp: 9999999999 }))}.x`);

const renderGallery = () => render(<MemoryRouter><Gallery /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.get.mockResolvedValue({
    data: [{ _id: '1', name: 'Meranti', description: 'Pohon', metadataURL: 'ipfs://a', minted: false }],
  });
});

test('penjual bisa mint dan melihat hash transaksi', async () => {
  loginAs('Subscriber');
  api.post.mockResolvedValue({ data: { receipt: { transactionHash: '0x1234567890abcdef1234' } } });
  renderGallery();
  fireEvent.click(await screen.findByRole('button', { name: 'Mint' }));
  expect(await screen.findByText(/0x1234567890abcdef/)).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/api/nfts/mint', { metadataURI: 'ipfs://a' });
});

test('Client tidak melihat tombol Mint', async () => {
  loginAs('Client');
  renderGallery();
  expect(await screen.findByText('Meranti')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mint' })).not.toBeInTheDocument();
});
