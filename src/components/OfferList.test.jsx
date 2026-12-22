import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import OfferList from './OfferList';

const ME = '0xFFcf8FDEE72ac11b5c542428B35EEF5769C409f0';
const OTHER = '0xe78A0F7E598Cc8b0Bb87894B0F60dD2a88d6a8Ab';
const offer = (orderHash, offerer, priceWei) => ({
  orderHash, offerer, priceWei, kind: 'offer', currency: 'WETH',
  feeWei: '50000000000000000', royaltyWei: '100000000000000000', endTime: '2027-01-01T00:00:00.000Z',
});
const offers = [offer('0x1', OTHER, '2000000000000000000'), offer('0x2', ME, '1000000000000000000')];
const renderList = (props) => render(<OfferList offers={offers} {...props} />, { wrapper: MemoryRouter });

test('pemilik melihat rincian lengkap dan bisa menerima offer', () => {
  const onAccept = vi.fn();
  renderList({ walletAddress: ME, isOwner: true, onAccept });
  const row = screen.getByRole('row', { name: /0xe78A…a8Ab/ });
  for (const text of ['2 WETH', '0.05 WETH', '0.1 WETH', '1.85 WETH']) {
    expect(within(row).getByText(text)).toBeInTheDocument();
  }
  fireEvent.click(within(row).getByRole('button', { name: 'Accept' }));
  expect(onAccept).toHaveBeenCalledWith(offers[0]);
  // Offer lama milik pemilik sendiri tidak bisa diterima
  expect(within(screen.getByText('You').closest('tr')).queryByRole('button')).not.toBeInTheDocument();
});

test('bukan pemilik tidak melihat tombol terima; tombol mati saat transaksi', () => {
  const { unmount } = renderList({ walletAddress: ME, isOwner: false });
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  unmount();
  renderList({ walletAddress: ME, isOwner: true, disabled: true });
  expect(screen.getByRole('button', { name: 'Accept' })).toBeDisabled();
});

test('tanpa offer', () => {
  renderList({ offers: [] });
  expect(screen.getByText('No offers yet.')).toBeInTheDocument();
});
