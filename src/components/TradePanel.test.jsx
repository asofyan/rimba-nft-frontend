import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import api from '../api';
import { cancelOrder, createOrder, fulfillOrder } from '../wallet/trade';
import TradePanel from './TradePanel';

vi.mock('../api', () => ({
  default: { get: vi.fn() },
  getErrorMessage: (err, fallback) => err.response?.data?.error || fallback,
}));
vi.mock('../wallet/trade', () => ({ cancelOrder: vi.fn(), createOrder: vi.fn(), fulfillOrder: vi.fn() }));

const SELLER = '0xFFcf8FDEE72ac11b5c542428B35EEF5769C409f0';
const BUYER = '0xe78A0F7E598Cc8b0Bb87894B0F60dD2a88d6a8Ab';
const ETH = 10n ** 18n;
const fail = (code, extra) => Object.assign(new Error(`pesan ${code}`), { code, ...extra });

const makeOrder = (kind, orderHash, offerer, extra) => ({
  orderHash, kind, offerer, status: 'active', reason: null, nftId: '1', tokenId: '0',
  priceWei: String(ETH), currency: kind === 'listing' ? 'ETH' : 'WETH',
  feeWei: '25000000000000000', royaltyWei: '50000000000000000', endTime: '2999-01-01T00:00:00.000Z', ...extra,
});

// Server tiruan: isinya diubah oleh tes, seperti indexer mengubah data.
let db;
const list = (items) => ({ items, page: 1, limit: 50, total: items.length, totalPages: 1 });
const serve = async (url, { params = {} } = {}) => {
  if (url === '/api/config') return { data: { feeBps: 250 } };
  if (url === '/api/nfts/1') return { data: db.nft };
  if (url === '/api/activities') return { data: list(db.activities) };
  if (url === '/api/orders') {
    return { data: list(db.orders.filter((o) => ['kind', 'status', 'offerer'].every((k) => !params[k] || o[k] === params[k]))) };
  }
  const order = db.orders.find((o) => url === `/api/orders/${o.orderHash}`);
  if (!order) throw new Error(`tidak ada: ${url}`);
  return { data: { order } };
};

const loginAs = (walletAddress) =>
  localStorage.setItem('token', `x.${btoa(JSON.stringify({ id: 'u1', role: 'Client', walletAddress, exp: 9999999999 }))}.x`);

const Page = () => {
  const [nft, setNft] = useState(db.nft);
  return <TradePanel nft={nft} onNftChange={setNft} />;
};
const renderPanel = () => render(<Page />, { wrapper: MemoryRouter });
const button = (name) => screen.queryByRole('button', { name });
const listed = (extra) => {
  const order = makeOrder('listing', '0x11', SELLER, extra);
  db.orders.push(order);
  db.nft = { ...db.nft, listing: { orderHash: '0x11', priceWei: order.priceWei, endTime: order.endTime } };
};
const settle = (orderHash, status, changes) => {
  db.orders = db.orders.map((o) => (o.orderHash === orderHash ? { ...o, status } : o));
  db.activities = [{ orderHash }];
  db.nft = { ...db.nft, listing: null, ...changes };
};
const amounts = (label) => within(screen.getByRole('table', { name: label })).getAllByRole('row').map((r) => r.textContent);
const typePrice = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  db = {
    nft: { _id: '1', minted: true, tokenId: '0', owner: SELLER, royaltyBps: 500, listing: null },
    orders: [],
    activities: [],
  };
  api.get.mockImplementation(serve);
});
afterEach(() => vi.useRealTimers());

describe('peran', () => {
  test('pengunjung melihat harga dan rincian, lalu diarahkan login', async () => {
    listed();
    renderPanel();
    expect(await screen.findByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(amounts('Listing price breakdown')).toEqual([
      'Price1 ETH', 'Marketplace fee0.025 ETH', 'Creator royalty0.05 ETH', 'Seller receives0.925 ETH',
    ]);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('user tanpa wallet diarahkan menautkan wallet', async () => {
    loginAs(null);
    listed();
    renderPanel();
    expect(await screen.findByRole('link', { name: 'Link a wallet' })).toHaveAttribute('href', '/dashboard');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('pemilik: jual, tanpa beli dan tawar', async () => {
    loginAs(SELLER);
    renderPanel();
    expect(await screen.findByRole('button', { name: 'List for sale' })).toBeInTheDocument();
    expect(button('Buy now')).toBeNull();
    expect(button('Make offer')).toBeNull();
  });

  test('pemilik yang sudah menjual: batal, bukan jual lagi', async () => {
    loginAs(SELLER);
    listed();
    renderPanel();
    expect(await screen.findByRole('button', { name: 'Cancel listing' })).toBeInTheDocument();
    expect(button('List for sale')).toBeNull();
    expect(button('Buy now')).toBeNull();
  });

  test('bukan pemilik: beli dan tawar; penawar membatalkan offer lama', async () => {
    loginAs(BUYER);
    listed();
    const { unmount } = renderPanel();
    expect(await screen.findByRole('button', { name: 'Buy now' })).toBeEnabled();
    expect(button('Make offer')).toBeInTheDocument();
    expect(button('List for sale')).toBeNull();
    unmount();
    db.orders.push(makeOrder('offer', '0x22', BUYER));
    renderPanel();
    expect(await screen.findByRole('button', { name: 'Cancel offer' })).toBeInTheDocument();
    expect(button('Make offer')).toBeNull();
  });

  test('NFT tanpa token tidak menampilkan apa pun', () => {
    db.nft = { ...db.nft, minted: false, tokenId: null, owner: null };
    renderPanel();
    expect(screen.queryByText('Trade')).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });
});

test('listing yang tidak lagi aktif tidak bisa dibeli', async () => {
  loginAs(BUYER);
  listed({ status: 'inactive', reason: 'NOT_APPROVED' });
  renderPanel();
  expect(await screen.findByText(/cannot be bought right now/)).toBeInTheDocument();
  expect(button('Buy now')).toBeNull();
});

test('order inactive milik sendiri: alasan, peringatan, dan tombol batal, juga bagi mantan pemilik', async () => {
  loginAs(BUYER);
  db.orders.push(makeOrder('listing', '0x33', BUYER, { status: 'inactive', reason: 'NOT_OWNER' }));
  renderPanel();
  expect(await screen.findByText(/You no longer own this NFT/)).toBeInTheDocument();
  expect(screen.getByText(/signature is still valid.*become active again/)).toBeInTheDocument();
  expect(button('Cancel listing')).toBeEnabled();
});

test.each([
  ['RECHECKING', /Being re-checked on chain\. This usually takes a few seconds\./],
  ['SIGNATURE_INVALID', /The wallet no longer accepts this signature\./],
])('order inactive milik sendiri menjelaskan %s', async (reason, text) => {
  loginAs(SELLER);
  db.orders.push(makeOrder('listing', '0x33', SELLER, { status: 'inactive', reason }));
  renderPanel();
  expect(await screen.findByText(text)).toBeInTheDocument();
});

test('offer yang ditulis indexer belakangan: tunggu riwayat dan status, bukan hanya pemilik', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  loginAs(SELLER);
  db.orders.push(makeOrder('offer', '0x22', BUYER));
  fulfillOrder.mockImplementation(async () => {
    db.nft = { ...db.nft, owner: BUYER };
    return '0xtx';
  });
  renderPanel();
  fireEvent.click(await screen.findByRole('button', { name: 'Accept' }));
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(screen.queryByText('Offer accepted.')).not.toBeInTheDocument();
  settle('0x22', 'filled');
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(await screen.findByText('Offer accepted.')).toBeInTheDocument();
});

describe('membuat order', () => {
  test('rincian sama dengan pembulatan kontrak, lalu harga di layar dikirim sebagai wei', async () => {
    loginAs(SELLER);
    createOrder.mockImplementation(async () => {
      listed({ priceWei: '1500000000000000001' });
      return db.orders[0];
    });
    renderPanel();
    await screen.findByRole('button', { name: 'List for sale' });
    typePrice('Price (ETH)', '1.500000000000000001');
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '86400' } });
    expect(amounts('New listing breakdown')).toEqual([
      'Price1.500000000000000001 ETH', 'Marketplace fee (2.5%)0.0375 ETH', 'Creator royalty (5%)0.075 ETH',
      'You receive1.387500000000000001 ETH',
    ]);
    fireEvent.click(button('List for sale'));
    expect(await screen.findByText('Your NFT is listed for sale.')).toBeInTheDocument();
    expect(createOrder).toHaveBeenCalledWith({
      feeWei: 37500000000000000n, royaltyWei: 75000000000000000n, kind: 'listing', nft: expect.objectContaining({ _id: '1', tokenId: '0' }), priceWei: 1500000000000000001n,
      durationSeconds: 86400, walletAddress: SELLER,
    });
    expect(await screen.findByRole('button', { name: 'Cancel listing' })).toBeEnabled();
  });

  test.each(['0', '-1', 'abc', '1e3', '1,5', '0.0000000000000000001', '1000000001'])('harga "%s" ditolak', async (price) => {
    loginAs(SELLER);
    renderPanel();
    await screen.findByRole('button', { name: 'List for sale' });
    typePrice('Price (ETH)', price);
    expect(screen.getByText(/Enter a price above 0/)).toBeInTheDocument();
    expect(button('List for sale')).toBeDisabled();
    fireEvent.submit(button('List for sale').closest('form'));
    expect(createOrder).not.toHaveBeenCalled();
  });

  test('royalti belum diketahui: tidak bisa menandatangani tanpa rincian', async () => {
    loginAs(SELLER);
    db.nft = { ...db.nft, royaltyBps: null };
    renderPanel();
    expect(await screen.findByText(/royalty is not available yet/)).toBeInTheDocument();
    expect(button('List for sale')).toBeNull();
  });

  test('offer memakai WETH dan menampilkan yang diterima pemilik', async () => {
    loginAs(BUYER);
    createOrder.mockImplementation(async () => {
      db.orders.push(makeOrder('offer', '0x22', BUYER));
      return db.orders[0];
    });
    renderPanel();
    await screen.findByRole('button', { name: 'Make offer' });
    typePrice('Offer (WETH)', '1');
    expect(amounts('New offer breakdown').at(-1)).toBe('Seller receives0.925 WETH');
    fireEvent.click(button('Make offer'));
    expect(await screen.findByText('Your offer is active.')).toBeInTheDocument();
    expect(createOrder.mock.lastCall[0]).toMatchObject({ kind: 'offer', priceWei: ETH, durationSeconds: 604800 });
  });

  test('409 ORDER_EXISTS: pesan server, lalu muat ulang menampilkan order lama', async () => {
    loginAs(SELLER);
    renderPanel();
    await screen.findByRole('button', { name: 'List for sale' });
    listed(); // dibuat dari tab lain
    createOrder.mockRejectedValue({
      isAxiosError: true, response: { status: 409, data: { error: 'Cancel your existing order first', code: 'ORDER_EXISTS' } },
    });
    typePrice('Price (ETH)', '1');
    fireEvent.click(button('List for sale'));
    expect(await screen.findByText('Cancel your existing order first')).toBeInTheDocument();
    expect(button('List for sale')).toBeDisabled();
    fireEvent.click(button('Reload'));
    expect(await screen.findByRole('button', { name: 'Cancel listing' })).toBeEnabled();
  });

  test('approval yang belum selesai: order belum dibuat, dan form terkunci sampai user memastikan', async () => {
    loginAs(BUYER);
    createOrder.mockRejectedValue(fail('TX_PENDING', { hash: '0xdep' }));
    renderPanel();
    await screen.findByRole('button', { name: 'Make offer' });
    typePrice('Offer (WETH)', '1');
    fireEvent.click(button('Make offer'));
    expect(await screen.findByText(/still processing.*0xdep/)).toHaveTextContent('was not created');
    expect(button('Make offer')).toBeDisabled();
    fireEvent.click(button('It has finished, continue'));
    await waitFor(() => expect(button('Make offer')).toBeEnabled());
  });
});

describe('beli', () => {
  const buy = async () => {
    loginAs(BUYER);
    listed();
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Buy now' }));
  };

  test('mengirim nilai yang tampil di layar dan menunggu server menyusul chain', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fulfillOrder.mockResolvedValue('0xtx');
    await buy();
    expect(await screen.findByText(/confirmed.*Waiting for the site/)).toBeInTheDocument();
    expect(fulfillOrder).toHaveBeenCalledWith({
      orderHash: '0x11', walletAddress: BUYER,
      expected: {
        kind: 'listing', tokenId: '0', priceWei: String(ETH), offerer: SELLER,
        feeWei: '25000000000000000', royaltyWei: '50000000000000000',
      },
    });
    expect(button('Buy now')).toBeDisabled();
    settle('0x11', 'filled', { owner: BUYER });
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(await screen.findByText('You bought this NFT.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'List for sale' })).toBeInTheDocument();
    expect(button('Buy now')).toBeNull();
  });

  test('semua tombol mati selama transaksi supaya tidak terkirim dua kali', async () => {
    fulfillOrder.mockReturnValue(new Promise(() => {}));
    await buy();
    fireEvent.click(button('Buy now'));
    expect(button('Buy now')).toBeDisabled();
    expect(button('Make offer')).toBeDisabled();
    await waitFor(() => expect(fulfillOrder).toHaveBeenCalledTimes(1));
  });

  test('harga berubah: pesan muat ulang, dan tidak bisa membeli sebelum dimuat ulang', async () => {
    fulfillOrder.mockRejectedValue(fail('ORDER_CHANGED', { message: 'Order changed. Reload the page and check the price.' }));
    await buy();
    expect(await screen.findByText(/Reload the page and check the price/)).toBeInTheDocument();
    expect(button('Buy now')).toBeDisabled();
    db.orders = [];
    listed({ priceWei: String(2n * ETH) });
    fireEvent.click(button('Reload'));
    expect(await screen.findByText('2 ETH')).toBeInTheDocument();
    await waitFor(() => expect(button('Buy now')).toBeEnabled());
    expect(screen.queryByText(/Reload the page/)).not.toBeInTheDocument();
  });

  test('user menolak: pesan jelas dan boleh mencoba lagi', async () => {
    fulfillOrder.mockRejectedValue(Object.assign(new Error('x'), { cause: { code: 4001 } }));
    await buy();
    expect(await screen.findByText('You rejected the request in your wallet.')).toBeInTheDocument();
    expect(button('Buy now')).toBeEnabled();
  });

  test('TX_PENDING: tetap terkunci dengan hash, lalu selesai sendiri saat server menyusul', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fulfillOrder.mockRejectedValue(fail('TX_PENDING', { hash: '0xtx' }));
    await buy();
    expect(await screen.findByText(/still processing.*Do not submit it again.*0xtx/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(button('Buy now')).toBeDisabled();
    settle('0x11', 'filled', { owner: BUYER });
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(await screen.findByText('You bought this NFT.')).toBeInTheDocument();
  });

  test('TX_PENDING tetapi orang lain yang membeli: tidak diklaim berhasil', async () => {
    fulfillOrder.mockImplementation(async () => {
      settle('0x11', 'filled', { owner: '0x22d491Bde2303f2f43325b2108D26f1eAbA1e32b' });
      throw fail('TX_PENDING', { hash: '0xtx' });
    });
    await buy();
    expect(await screen.findByText(/listing is no longer available/)).toBeInTheDocument();
    expect(screen.queryByText('You bought this NFT.')).not.toBeInTheDocument();
  });

  test('server tidak menyusul dalam 60 detik: tetap terkunci sampai user memuat ulang', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fulfillOrder.mockResolvedValue('0xtx');
    await buy();
    await screen.findByText(/Waiting for the site/);
    await act(() => vi.advanceTimersByTimeAsync(62000));
    expect(button('Buy now')).toBeDisabled();
    settle('0x11', 'filled', { owner: BUYER });
    fireEvent.click(button('Refresh'));
    expect(await screen.findByRole('button', { name: 'List for sale' })).toBeInTheDocument();
  });
});

test('pemilik menerima offer dengan nilai yang tampil di layar', async () => {
  loginAs(SELLER);
  db.orders.push(makeOrder('offer', '0x22', BUYER));
  fulfillOrder.mockImplementation(async () => {
    settle('0x22', 'filled', { owner: BUYER });
    return '0xtx';
  });
  renderPanel();
  fireEvent.click(await screen.findByRole('button', { name: 'Accept' }));
  expect(await screen.findByText('Offer accepted.')).toBeInTheDocument();
  expect(fulfillOrder).toHaveBeenCalledWith({
    orderHash: '0x22', walletAddress: SELLER,
    expected: {
      kind: 'offer', tokenId: '0', priceWei: String(ETH), offerer: BUYER,
      feeWei: '25000000000000000', royaltyWei: '50000000000000000',
    },
  });
  expect(button('Accept')).toBeNull();
});

test('listing lama menghalangi terima offer: pesan dengan tombol batal, lalu offer bisa diterima', async () => {
  loginAs(SELLER);
  const old = makeOrder('listing', '0x33', SELLER, { status: 'inactive', reason: 'NOT_APPROVED' });
  db.orders.push(makeOrder('offer', '0x22', BUYER));
  renderPanel();
  const accept = await screen.findByRole('button', { name: 'Accept' });
  db.orders.push(old); // belum tampil di layar
  fulfillOrder.mockRejectedValue(fail('LISTING_MUST_BE_CANCELLED', { orderHashes: ['0x33'] }));
  cancelOrder.mockImplementation(async () => {
    settle('0x33', 'cancelled');
    return '0xtx';
  });
  fireEvent.click(accept);
  expect(await screen.findByText('pesan LISTING_MUST_BE_CANCELLED')).toBeInTheDocument();
  fireEvent.click(button('Cancel old listing'));
  expect(await screen.findByText('Order cancelled.')).toBeInTheDocument();
  expect(cancelOrder).toHaveBeenCalledWith({ orderHash: '0x33', walletAddress: SELLER });
  await waitFor(() => expect(button('Accept')).toBeEnabled());
});

test('beberapa offer lama: batalkan satu per satu, lalu lanjut menjual dengan harga yang sudah diisi', async () => {
  loginAs(SELLER);
  renderPanel();
  await screen.findByRole('button', { name: 'List for sale' });
  // 0x45 untuk token lain: riwayatnya tidak ada di halaman NFT ini
  db.orders.push(makeOrder('offer', '0x44', SELLER, { status: 'inactive' }), makeOrder('offer', '0x45', SELLER, { nftId: '2' }));
  createOrder.mockRejectedValue(fail('OFFER_MUST_BE_CANCELLED', { orderHashes: ['0x44', '0x45'] }));
  typePrice('Price (ETH)', '1.2');
  fireEvent.click(button('List for sale'));
  expect(await screen.findByText('pesan OFFER_MUST_BE_CANCELLED')).toBeInTheDocument();
  expect(button('Cancel old offer 2')).toBeEnabled();

  // Penolakan di wallet tidak menghilangkan tombolnya
  cancelOrder.mockRejectedValueOnce(Object.assign(new Error('x'), { cause: { code: 4001 } }));
  fireEvent.click(button('Cancel old offer 1'));
  expect(await screen.findByText('You rejected the request in your wallet.')).toBeInTheDocument();
  expect(button('Cancel old offer 1')).toBeEnabled();

  cancelOrder.mockImplementation(async ({ orderHash }) => settle(orderHash, 'cancelled'));
  fireEvent.click(button('Cancel old offer 1'));
  await waitFor(() => expect(button('Cancel old offer')).toBeEnabled());
  fireEvent.click(button('Cancel old offer'));
  await waitFor(() => expect(button('Cancel old offer')).toBeNull());
  expect(cancelOrder.mock.calls.map(([{ orderHash }]) => orderHash)).toEqual(['0x44', '0x44', '0x45']);
  expect(api.get).toHaveBeenCalledWith('/api/activities', { params: { address: SELLER, type: 'cancel', limit: 50 } });
  expect(screen.getByLabelText('Price (ETH)')).toHaveValue('1.2');
  await waitFor(() => expect(button('List for sale')).toBeEnabled());
});

test('order TOKEN_REUSED milik sendiri: penjelasan dan tombol batal; yang benar-benar batal tidak tampil', async () => {
  loginAs(BUYER);
  db.orders.push(
    makeOrder('offer', '0x55', BUYER, { status: 'cancelled', reason: 'TOKEN_REUSED' }),
    makeOrder('listing', '0x56', BUYER, { status: 'cancelled' })
  );
  renderPanel();
  expect(await screen.findByText(/can still be executed on chain/)).toBeInTheDocument();
  expect(button('Cancel offer')).toBeEnabled();
  expect(button('Cancel listing')).toBeNull();
});

test('batal: form jual kembali setelah server mencatatnya', async () => {
  loginAs(SELLER);
  listed();
  cancelOrder.mockImplementation(async () => {
    settle('0x11', 'cancelled');
    return '0xtx';
  });
  renderPanel();
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel listing' }));
  expect(await screen.findByText('Order cancelled.')).toBeInTheDocument();
  expect(cancelOrder).toHaveBeenCalledWith({ orderHash: '0x11', walletAddress: SELLER });
  expect(await screen.findByRole('button', { name: 'List for sale' })).toBeInTheDocument();
});

test('gagal dimuat: pesan dan tombol coba lagi, tanpa tombol transaksi', async () => {
  loginAs(BUYER);
  listed();
  api.get.mockRejectedValue(new Error('mati'));
  renderPanel();
  expect(await screen.findByText('Failed to load orders')).toBeInTheDocument();
  expect(button('Buy now')).toBeNull();
  api.get.mockImplementation(serve);
  fireEvent.click(button('Try again'));
  expect(await screen.findByRole('button', { name: 'Buy now' })).toBeEnabled();
});
