import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../api';
import Collection from './Collection';

vi.mock('../api', () => ({
  default: { get: vi.fn() },
  getErrorMessage: (err, fallback) => err.response?.data.error ?? fallback,
}));

const address = `0x${'a1'.repeat(20)}`;
const stats = {
  address,
  name: 'Rimba Collection',
  symbol: 'RIMBA',
  items: 4,
  owners: 3,
  floorWei: null,
  volumeWei: '0',
  sales: 2,
};
const nft = { _id: '1', name: 'Meranti', attributes: [], minted: true };

const renderCollection = (path = address) =>
  render(
    <MemoryRouter initialEntries={[`/collections/${path}`]}>
      <Routes>
        <Route path="/collections/:address" element={<Collection />} />
      </Routes>
    </MemoryRouter>
  );
const mockStats = (get) =>
  api.get.mockImplementation(async (url) =>
    url === '/api/nfts' ? { data: { items: [nft], page: 1, limit: 12, total: 1, totalPages: 1 } } : get()
  );
const stat = (label) => screen.getByText(label).closest('div').querySelector('dd');

beforeEach(() => {
  vi.clearAllMocks();
  mockStats(() => ({ data: stats }));
});

test('menampilkan statistik dan NFT; floor kosong menjadi tanda hubung', async () => {
  renderCollection();
  expect(await screen.findByRole('heading', { name: 'Rimba Collection' })).toBeInTheDocument();
  expect(stat('Items')).toHaveTextContent('4');
  expect(stat('Owners')).toHaveTextContent('3');
  expect(stat('Sales')).toHaveTextContent('2');
  expect(stat('Floor price')).toHaveTextContent(/^-$/);
  expect(stat('Volume')).toHaveTextContent(/^0 ETH$/);
  expect(await screen.findByRole('link', { name: 'Meranti' })).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith(`/api/collections/${address}`);
  expect(api.get.mock.lastCall).toMatchObject(['/api/nfts', { params: { minted: 'true', page: 1 } }]);
  expect(screen.queryByText(/not minted yet/)).not.toBeInTheDocument();
});

test('floor dan volume besar tampil tepat', async () => {
  mockStats(() => ({ data: { ...stats, floorWei: '1', volumeWei: '123456789000000000000000001' } }));
  renderCollection();
  await screen.findByText('Floor price');
  expect(stat('Floor price')).toHaveTextContent('0.000000000000000001 ETH');
  expect(stat('Volume')).toHaveTextContent('123456789.000000000000000001 ETH');
});

test('koleksi tidak ditemukan menampilkan pesan server tanpa daftar NFT', async () => {
  mockStats(() => Promise.reject({ response: { status: 404, data: { error: 'Collection not found' } } }));
  renderCollection();
  expect(await screen.findByRole('alert')).toHaveTextContent('Collection not found');
  expect(api.get).toHaveBeenCalledTimes(1);
});

test.each(['0xC0', 'abc', `${address}0`, `0x${'g'.repeat(40)}`])('alamat tidak valid %s tidak memicu request', (path) => {
  renderCollection(path);
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid address');
  expect(api.get).not.toHaveBeenCalled();
});
