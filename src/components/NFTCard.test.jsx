import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NFTCard from './NFTCard';

const nft = {
  _id: '1',
  name: 'Meranti',
  description: 'Pohon',
  image: 'http://localhost/m.png',
  attributes: [{ trait_type: 'Umur', value: 10 }],
  minted: true,
  listing: null,
};
const listing = { orderHash: '0x1', priceWei: '1500000000000000000', endTime: '2999-01-01T00:00:00.000Z' };

const renderCard = (changes, children) =>
  render(
    <MemoryRouter>
      <NFTCard nft={{ ...nft, ...changes }}>{children}</NFTCard>
    </MemoryRouter>
  );

test('menampilkan nama bertautan, gambar, atribut, dan status mint', () => {
  renderCard({}, <button>Aksi</button>);
  expect(screen.getByRole('link', { name: 'Meranti' })).toHaveAttribute('href', '/nfts/1');
  expect(screen.getByRole('img', { name: 'Meranti' })).toHaveAttribute('src', nft.image);
  expect(screen.getByText('Umur: 10')).toBeInTheDocument();
  expect(screen.getByText('Minted')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Aksi' })).toBeInTheDocument();
  expect(screen.queryByText(/ETH/)).not.toBeInTheDocument();
});

test('menampilkan harga listing yang masih berlaku', () => {
  renderCard({ listing });
  expect(screen.getByText('1.5 ETH')).toBeInTheDocument();
});

test('listing kedaluwarsa tidak ditampilkan sebagai harga', () => {
  renderCard({ listing: { ...listing, endTime: '2020-01-01T00:00:00.000Z' } });
  expect(screen.queryByText(/ETH/)).not.toBeInTheDocument();
});

test('NFT tanpa gambar dan atribut tetap tampil', () => {
  renderCard({ image: undefined, attributes: undefined, minted: false });
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByText('Not minted')).toBeInTheDocument();
});

test('gambar yang gagal dimuat diganti pengganti, dan gambar baru dicoba lagi', () => {
  const { rerender } = renderCard({});
  fireEvent.error(screen.getByRole('img', { name: 'Meranti' }));
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByText('Image unavailable')).toBeInTheDocument();
  rerender(
    <MemoryRouter>
      <NFTCard nft={{ ...nft, image: 'http://localhost/baru.png' }} />
    </MemoryRouter>
  );
  expect(screen.getByRole('img', { name: 'Meranti' })).toHaveAttribute('src', 'http://localhost/baru.png');
});
