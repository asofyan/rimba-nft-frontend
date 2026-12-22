import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../api';
import { mintNft } from '../wallet/trade';
import { transactionFailed } from '../wallet/wallet';
import NFTDetail from './NFTDetail';

vi.mock('../api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  getErrorMessage: (err, fallback) => err.message || fallback,
}));
vi.mock('../wallet/trade', () => ({ mintNft: vi.fn() }));
vi.mock('../wallet/wallet', () => ({ transactionFailed: vi.fn() }));

const OWNER = '0xFFcf8FDEE72ac11b5c542428B35EEF5769C409f0';
const nft = {
  _id: '1', bidPrice: 3, name: 'Meranti', description: 'Pohon', metadataURL: 'http://localhost/m.json', uploadedBy: 'u1',
  attributes: [{ trait_type: 'Luas', value: '10 Ha' }], minted: false, tokenId: null, owner: null,
  royaltyBps: null, listing: null,
};
const mintedNft = {
  ...nft, minted: true, tokenId: '0', contractAddress: '0xC0', owner: OWNER, mintTxHash: '0xabc', royaltyBps: 250,
};

let current; // jawaban GET /api/nfts/1
let history; // riwayat; null = satu baris mint begitu NFT-nya di-mint
const mintRow = { _id: 'a1', type: 'mint', tokenId: '0', from: null, to: OWNER, priceWei: null, txHash: '0xabc1234567', timestamp: '2026-01-01' };
const nftRequests = () => api.get.mock.calls.filter(([url]) => url === '/api/nfts/1').length;

const loginAs = (claims) =>
  localStorage.setItem(
    'token',
    `x.${btoa(JSON.stringify({ id: 'u1', role: 'Subscriber', walletAddress: OWNER, exp: 9999999999, ...claims }))}.x`
  );

const renderDetail = () =>
  render(
    <MemoryRouter initialEntries={['/nfts/1']}>
      <Routes><Route path="/nfts/:id" element={<NFTDetail />} /></Routes>
    </MemoryRouter>
  );

const openMint = async (royalty) => {
  fireEvent.click(await screen.findByRole('button', { name: 'Mint' }));
  if (royalty !== undefined) {
    fireEvent.change(screen.getByLabelText('Creator royalty (%)'), { target: { value: royalty } });
  }
};
const confirmMint = () => fireEvent.click(screen.getByRole('button', { name: 'Confirm mint' }));

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  current = nft;
  transactionFailed.mockRejectedValue(new Error('belum masuk blok'));
  history = null;
  const answer = (url) => {
    if (url === '/api/nfts/1') return current;
    const items = url === '/api/activities' ? (history ?? (current.owner ? [mintRow] : [])) : [];
    return { items, page: 1, limit: 10, total: items.length, totalPages: items.length };
  };
  api.get.mockImplementation(async (url) => ({ data: answer(url) }));
});
afterEach(() => vi.useRealTimers());

test('pengunjung melihat detail dan data token, termasuk token ID 0', async () => {
  current = mintedNft;
  renderDetail();
  expect(await screen.findByRole('heading', { name: 'Meranti' })).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/api/nfts/1');
  expect(screen.getByText('Luas: 10 Ha')).toBeInTheDocument();
  expect(screen.getByRole('row', { name: 'Token ID 0' })).toBeInTheDocument();
  expect(screen.getByRole('row', { name: 'Creator royalty 2.5%' })).toBeInTheDocument();
  expect(screen.queryByText('Edit')).not.toBeInTheDocument();
});

test('panel jual beli hanya untuk NFT yang sudah di-mint; bidPrice tidak tampil', async () => {
  const { unmount } = renderDetail();
  await screen.findByRole('heading', { name: 'Meranti' });
  expect(screen.queryByRole('heading', { name: 'Trade' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Bid price/)).not.toBeInTheDocument();
  unmount();
  current = mintedNft;
  renderDetail();
  expect(await screen.findByRole('heading', { name: 'Trade' })).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument();
});

test('pemilik dan kontrak menjadi tautan, dan riwayat dimuat', async () => {
  current = mintedNft;
  history = [];
  renderDetail();
  expect(await screen.findByRole('link', { name: OWNER })).toHaveAttribute('href', `/profile/${OWNER}`);
  expect(screen.getByRole('link', { name: '0xC0' })).toHaveAttribute('href', '/collections/0xC0');
  expect(await screen.findByText('No activity yet.')).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/api/activities', expect.objectContaining({ params: expect.objectContaining({ nftId: '1' }) }));
});

test('uploader mint dari wallet-nya, lalu data token tampil setelah server menyusul', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  loginAs();
  mintNft.mockResolvedValue('0xabc');
  renderDetail();
  await openMint('2.5');
  confirmMint();
  expect(await screen.findByRole('button', { name: 'Finishing mint…' })).toBeDisabled();
  expect(mintNft).toHaveBeenCalledWith({
    nftId: '1', royaltyBps: 250, walletAddress: OWNER, onSent: expect.any(Function),
  });
  // `minted` ditulis sedikit lebih dulu daripada pemilik
  current = { ...mintedNft, owner: null };
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(screen.queryByText('0xabc')).not.toBeInTheDocument();
  current = mintedNft;
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(await screen.findByText('0xabc')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mint' })).not.toBeInTheDocument();
});

test('mint selesai setelah riwayatnya tercatat, jadi riwayat tidak tampil kosong', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  loginAs();
  mintNft.mockResolvedValue('0xabc');
  renderDetail();
  await openMint();
  confirmMint();
  await screen.findByRole('button', { name: 'Finishing mint…' });
  current = mintedNft;
  history = []; // indexer menulis pemilik sedikit lebih dulu daripada riwayat
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(screen.queryByText('No activity yet.')).not.toBeInTheDocument();
  history = null;
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(await screen.findByRole('row', { name: /^Mint —/ })).toBeInTheDocument();
  expect(screen.queryByText('No activity yet.')).not.toBeInTheDocument();
});

test('user menolak: pesan jelas dan boleh mencoba lagi', async () => {
  loginAs();
  mintNft.mockRejectedValue(Object.assign(new Error('x'), { cause: { code: 4001 } }));
  renderDetail();
  await openMint();
  confirmMint();
  expect(await screen.findByText('You rejected the request in your wallet.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Confirm mint' })).toBeEnabled();
  expect(nftRequests()).toBe(1);
});

test('tombol mati selama proses, jadi mint tidak terkirim dua kali', async () => {
  loginAs();
  mintNft.mockReturnValue(new Promise(() => {}));
  renderDetail();
  await openMint();
  const form = screen.getByRole('button', { name: 'Confirm mint' }).closest('form');
  confirmMint();
  expect(await screen.findByRole('button', { name: 'Confirm in your wallet…' })).toBeDisabled();
  fireEvent.submit(form);
  await waitFor(() => expect(mintNft).toHaveBeenCalledTimes(1));
});

test('belum punya wallet: diarahkan untuk menautkan wallet', async () => {
  loginAs({ walletAddress: null });
  renderDetail();
  expect(await screen.findByRole('button', { name: 'Link a wallet to mint' })).toHaveAttribute('href', '/dashboard');
  expect(screen.queryByRole('button', { name: 'Mint' })).not.toBeInTheDocument();
});

test('SuperAdmin tidak bisa mint milik orang lain', async () => {
  loginAs({ id: 'admin', role: 'SuperAdmin' });
  renderDetail();
  expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mint' })).not.toBeInTheDocument();
});

test.each(['10.01', '11', '-1', '2.555', '', 'abc'])('royalti "%s" ditolak', async (royalty) => {
  loginAs();
  renderDetail();
  await openMint(royalty);
  expect(screen.getByText(/Enter a number from 0 to 10/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Confirm mint' })).toBeDisabled();
  fireEvent.submit(screen.getByRole('button', { name: 'Confirm mint' }).closest('form'));
  expect(mintNft).not.toHaveBeenCalled();
});

test.each([
  ['receipt belum ada', () => mintNft.mockRejectedValue(Object.assign(new Error('x'), { code: 'TX_PENDING', hash: '0xabc' }))],
  ['indexer belum menyusul', () => mintNft.mockResolvedValue('0xabc')],
])('batas waktu habis (%s): hash tampil, tidak bisa mint lagi, bisa diperiksa ulang', async (_, setup) => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  loginAs();
  setup();
  renderDetail();
  await openMint();
  confirmMint();
  await screen.findByRole('button', { name: 'Finishing mint…' });
  await act(() => vi.advanceTimersByTimeAsync(62000));
  expect(screen.getByText(/still being processed.*0xabc/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /mint/i })).not.toBeInTheDocument();
  current = mintedNft;
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(await screen.findByRole('link', { name: OWNER })).toBeInTheDocument();
  expect(screen.queryByText(/still being processed/)).not.toBeInTheDocument();
  expect(mintNft).toHaveBeenCalledTimes(1);
});

describe('mint yang tertunda saat halaman dimuat ulang', () => {
  // Transaksi terkirim, lalu halaman ditutup sebelum masuk blok
  const mintThenReload = async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    loginAs();
    mintNft.mockImplementation(({ onSent }) => {
      onSent('0xabc');
      return new Promise(() => {});
    });
    const { unmount } = renderDetail();
    await openMint();
    confirmMint();
    await waitFor(() => expect(mintNft).toHaveBeenCalled());
    unmount();
    return renderDetail();
  };

  test('tidak menawarkan mint lagi, dan selesai sendiri setelah server menyusul', async () => {
    const { unmount } = await mintThenReload();
    expect(await screen.findByRole('button', { name: 'Finishing mint…' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Mint' })).not.toBeInTheDocument();
    current = mintedNft;
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(await screen.findByRole('link', { name: OWNER })).toBeInTheDocument();
    expect(mintNft).toHaveBeenCalledTimes(1);
    // Chain lokal di-reset: catatan lama tidak boleh menahan mint baru
    unmount();
    current = nft;
    renderDetail();
    expect(await screen.findByRole('button', { name: 'Mint' })).toBeInTheDocument();
  });

  test('catatan dihapus walau NFT sudah di-mint saat halaman dibuka', async () => {
    sessionStorage.setItem('mint:1', '0xabc');
    loginAs();
    current = mintedNft;
    renderDetail();
    await screen.findByRole('link', { name: OWNER });
    expect(sessionStorage).toHaveLength(0);
  });

  test('transaksi gagal di chain: pesan jelas dan boleh mint lagi', async () => {
    transactionFailed.mockResolvedValue(true);
    await mintThenReload();
    expect(await screen.findByText(/Transaction failed.*0xabc/)).toBeInTheDocument();
    expect(transactionFailed).toHaveBeenCalledWith('0xabc');
    expect(screen.getByRole('button', { name: 'Confirm mint' })).toBeEnabled();
    expect(sessionStorage).toHaveLength(0);
  });

  test('transaksi hilang: user bisa mulai lagi setelah batas waktu', async () => {
    await mintThenReload();
    await screen.findByRole('button', { name: 'Finishing mint…' });
    await act(() => vi.advanceTimersByTimeAsync(62000));
    fireEvent.click(screen.getByRole('button', { name: 'It failed in my wallet, start over' }));
    expect(screen.getByRole('button', { name: 'Confirm mint' })).toBeEnabled();
    expect(screen.queryByText(/still being processed/)).not.toBeInTheDocument();
    expect(sessionStorage).toHaveLength(0);
  });

  test('mint yang gagal setelah terkirim tidak diingat', async () => {
    loginAs();
    mintNft.mockImplementation(async ({ onSent }) => {
      onSent('0xabc');
      throw Object.assign(new Error('Transaction reverted: 0xabc'), { code: 'TX_REVERTED' });
    });
    renderDetail();
    await openMint();
    confirmMint();
    expect(await screen.findByText(/Transaction reverted/)).toBeInTheDocument();
    expect(sessionStorage).toHaveLength(0);
  });
});

test('meninggalkan halaman menghentikan pemeriksaan', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  loginAs();
  mintNft.mockResolvedValue('0xabc');
  const { unmount } = renderDetail();
  await openMint();
  confirmMint();
  await screen.findByRole('button', { name: 'Finishing mint…' });
  await act(() => vi.advanceTimersByTimeAsync(2000));
  unmount();
  const before = nftRequests();
  await vi.advanceTimersByTimeAsync(10000);
  expect(nftRequests()).toBe(before);
});

test('menampilkan pesan bila NFT tidak ada', async () => {
  api.get.mockRejectedValue(new Error('NFT not found'));
  renderDetail();
  expect(await screen.findByText('NFT not found')).toBeInTheDocument();
});
