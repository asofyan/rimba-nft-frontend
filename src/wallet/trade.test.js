import { encodeFunctionData, keccak256, toFunctionSelector, toHex, zeroAddress, zeroHash } from 'viem';
import api from '../api';
import { seaportAbi } from './abi';
import { assertOrderMatches, cancelOrder, createOrder, fulfillOrder, mintNft, toBasicOrder } from './trade';
import { connectAs } from './wallet';

vi.mock('../api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('./wallet', () => ({ connectAs: vi.fn() }));

const ME = '0xFFcf8FDEE72ac11b5c542428B35EEF5769C409f0';
const COLLECTION = '0xe78A0F7E598Cc8b0Bb87894B0F60dD2a88d6a8Ab';
const WETH = '0x5b1869D9A4C187F2EAa108f3062412ecf0526b24';
const SEAPORT = '0x0000000000000068F116a894984e2DB1123eB395';
const FEE = '0x22d491Bde2303f2f43325b2108D26f1eAbA1e32b';
const CREATOR = '0xd03ea8624C8C5987235048901fB614fDcA89b117';
const STRANGER = '0x95cED938F7991cd0dFcb48F0a06a40FA1aF46EBC';
const BASE_WETH = '0x4200000000000000000000000000000000000006';
const config = { chainId: 1337, collection: COLLECTION, weth: WETH, seaport: SEAPORT, feeBps: 250, feeRecipient: FEE };

const item = (itemType, token, id, amount) => ({
  itemType, token, identifierOrCriteria: id, startAmount: amount, endAmount: amount,
});
// Harga 1000: fee 25 (2,5%), royalti 50 (5%), sisanya untuk penjual.
const makeOrder = (kind) => ({
  kind,
  status: 'active',
  tokenId: '1',
  signature: '0x',
  components: {
    offerer: ME,
    zone: zeroAddress,
    offer: [kind === 'listing' ? item(2, COLLECTION, '1', '1') : item(1, WETH, '0', '1000')],
    consideration:
      kind === 'listing'
        ? [
            { ...item(0, zeroAddress, '0', '925'), recipient: ME },
            { ...item(0, zeroAddress, '0', '25'), recipient: FEE },
            { ...item(0, zeroAddress, '0', '50'), recipient: CREATOR },
          ]
        : [
            { ...item(2, COLLECTION, '1', '1'), recipient: ME },
            { ...item(1, WETH, '0', '25'), recipient: FEE },
            { ...item(1, WETH, '0', '50'), recipient: CREATOR },
          ],
    orderType: 0,
    startTime: '1',
    endTime: '2',
    zoneHash: zeroHash,
    salt: '3',
    conduitKey: zeroHash,
    counter: '0',
  },
});
const seen = (kind) => ({ kind, tokenId: '1', priceWei: '1000', offerer: ME, feeWei: '25', royaltyWei: '50' });
const royalty = [CREATOR, 50n]; // jawaban royaltyInfo

let chain; // jawaban readContract
let session;
const sent = () => session.wallet.writeContract.mock.calls.map(([{ functionName, args, value }]) => ({ functionName, args, value }));

afterEach(() => vi.unstubAllEnvs());

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('VITE_FEE_RECIPIENT', '');
  vi.stubEnv('VITE_COLLECTION_ADDRESS', '');
  chain = { getApproved: zeroAddress, balanceOf: 0n, allowance: 0n, royaltyInfo: royalty };
  session = {
    address: ME,
    config,
    client: {
      readContract: vi.fn(async ({ functionName }) => chain[functionName]),
      simulateContract: vi.fn(async (request) => ({ request })),
      waitForTransactionReceipt: vi.fn(async ({ hash }) => ({ status: 'success', transactionHash: hash })),
    },
    wallet: { writeContract: vi.fn(async () => '0xhash'), signTypedData: vi.fn(async () => '0xsig') },
  };
  connectAs.mockResolvedValue(session);
});

const pin = (fee = '', collection = '') => {
  vi.stubEnv('VITE_FEE_RECIPIENT', fee);
  vi.stubEnv('VITE_COLLECTION_ADDRESS', collection);
};
const now = () => Math.floor(Date.now() / 1000);
const amount = (target, value) => Object.assign(target, { startAmount: value, endAmount: value });

describe('assertOrderMatches', () => {
  test.each(['listing', 'offer'])('%s yang sama dengan layar diterima', (kind) => {
    expect(() => assertOrderMatches(makeOrder(kind), seen(kind), config, royalty)).not.toThrow();
  });

  test.each([
    ['harga', 'listing', (o) => { o.components.consideration[0].startAmount = '926'; }],
    ['harga akhir', 'listing', (o) => { o.components.consideration[1].endAmount = '26'; }],
    ['kontrak', 'listing', (o) => { o.components.offer[0].token = WETH; }],
    ['token', 'listing', (o) => { o.components.offer[0].identifierOrCriteria = '2'; }],
    ['jenis order', 'listing', (o) => { o.kind = 'offer'; }],
    ['jumlah item', 'listing', (o) => { o.components.offer.push(o.components.offer[0]); }],
    ['mata uang listing', 'listing', (o) => { o.components.consideration[0].itemType = 1; }],
    ['mata uang offer', 'offer', (o) => { o.components.offer[0].token = COLLECTION; }],
    ['harga offer', 'offer', (o) => { Object.assign(o.components.offer[0], { startAmount: '999', endAmount: '999' }); }],
    ['token offer', 'offer', (o) => { o.components.consideration[0].identifierOrCriteria = '2'; }],
    ['pembuat order', 'listing', (o) => { o.components.offerer = STRANGER; o.components.consideration[0].recipient = STRANGER; }],
    ['penerima hasil jual', 'listing', (o) => { o.components.consideration[0].recipient = STRANGER; }],
    ['penerima NFT', 'offer', (o) => { o.components.consideration[0].recipient = STRANGER; }],
    ['penerima royalti listing', 'listing', (o) => { o.components.consideration[2].recipient = STRANGER; }],
    ['penerima royalti offer', 'offer', (o) => { o.components.consideration[2].recipient = STRANGER; }],
    ['penerima fee listing', 'listing', (o) => { o.components.consideration[1].recipient = STRANGER; }],
    ['penerima fee offer', 'offer', (o) => { o.components.consideration[1].recipient = STRANGER; }],
    ['jumlah royalti', 'offer', (o) => { amount(o.components.consideration[2], '51'); }],
    ['royalti dihapus', 'offer', (o) => { o.components.consideration.pop(); }],
    ['fee lebih besar dari layar', 'listing', (o) => { amount(o.components.consideration[0], '924'); amount(o.components.consideration[1], '26'); }],
    ['fee offer lebih besar dari layar', 'offer', (o) => { amount(o.components.consideration[1], '26'); }],
    ['fee negatif', 'listing', (o) => { amount(o.components.consideration[0], '951'); amount(o.components.consideration[1], '-1'); }],
    ['item tambahan', 'offer', (o) => { o.components.consideration.splice(1, 0, { ...item(1, WETH, '0', '1'), recipient: STRANGER }); }],
    ['NFT lain sebagai pembayaran', 'offer', (o) => { o.components.consideration[1] = { ...item(2, COLLECTION, '2', '1'), recipient: STRANGER }; }],
    ['token fee', 'offer', (o) => { o.components.consideration[1].token = COLLECTION; }],
    ['zone', 'listing', (o) => { o.components.zone = STRANGER; }],
    ['zoneHash', 'listing', (o) => { o.components.zoneHash = `0x${'1'.repeat(64)}`; }],
    ['conduit', 'offer', (o) => { o.components.conduitKey = `0x${'1'.repeat(64)}`; }],
    ['orderType', 'listing', (o) => { o.components.orderType = 2; }],
  ])('%s berbeda ditolak', (_, kind, change) => {
    const order = makeOrder(kind);
    change(order);
    expect(() => assertOrderMatches(order, seen(kind), config, royalty)).toThrow(
      expect.objectContaining({ code: 'ORDER_CHANGED' })
    );
  });
});

test('fee di atas 10% ditolak walau tampil di layar', () => {
  const order = makeOrder('offer');
  amount(order.components.consideration[1], '101');
  const check = (feeWei) => () => assertOrderMatches(order, { ...seen('offer'), feeWei }, config, royalty);
  expect(check('101')).toThrow(expect.objectContaining({ code: 'ORDER_CHANGED' }));
  amount(order.components.consideration[1], '100');
  expect(check('100')).not.toThrow();
});

test('royalti di layar harus sama dengan royalti di chain', () => {
  const shown = { ...seen('listing'), royaltyWei: '0' };
  expect(() => assertOrderMatches(makeOrder('listing'), shown, config, royalty)).toThrow(
    expect.objectContaining({ code: 'ORDER_CHANGED' })
  );
});

test('tanpa fee dan royalti hanya ada satu item', () => {
  const order = makeOrder('listing');
  order.components.consideration = [{ ...item(0, zeroAddress, '0', '1'), recipient: ME }];
  const shown = { ...seen('listing'), priceWei: '1', feeWei: '0', royaltyWei: '0' };
  expect(() => assertOrderMatches(order, shown, config, [CREATOR, 0n])).not.toThrow();
});

describe('config dari server', () => {
  const cancel = async (changes) => {
    session.config = { ...config, ...changes };
    api.get.mockResolvedValue({ data: { order: makeOrder('listing') } });
    return cancelOrder({ orderHash: '0xabc', walletAddress: ME });
  };

  test.each([
    ['Seaport lain', 'BAD_SEAPORT', { seaport: STRANGER }],
    ['WETH lain di Base Sepolia', 'BAD_WETH', { chainId: 84532 }],
    ['mainnet', 'UNSUPPORTED_CHAIN', { chainId: 1 }],
    ['Base mainnet', 'UNSUPPORTED_CHAIN', { chainId: 8453, weth: BASE_WETH }],
  ])('%s ditolak sebelum transaksi', async (_, code, changes) => {
    await expect(cancel(changes)).rejects.toMatchObject({ code });
    expect(sent()).toEqual([]);
  });

  test('Base Sepolia dengan WETH resmi diterima', async () => {
    pin(FEE, COLLECTION);
    expect(await cancel({ chainId: 84532, weth: BASE_WETH })).toBe('0xhash');
  });
});

describe('alamat yang dikunci saat build', () => {
  const buy = async (changes) => {
    session.config = { ...config, ...changes };
    api.get.mockResolvedValue({ data: { order: makeOrder('listing') } });
    return fulfillOrder({ orderHash: '0xabc', expected: seen('listing'), walletAddress: ME });
  };
  const PUBLIC = { chainId: 84532, weth: BASE_WETH };

  test('penerima fee yang dikunci mengalahkan jawaban server', async () => {
    pin(STRANGER);
    await expect(buy()).rejects.toMatchObject({ code: 'ORDER_CHANGED' });
    expect(sent()).toEqual([]);
    pin(FEE.toLowerCase()); // format alamat tidak berpengaruh
    expect(await buy({ feeRecipient: STRANGER })).toBe('0xhash');
  });

  test('koleksi lain ditolak sebelum approve, mint, atau beli', async () => {
    pin('', STRANGER);
    await expect(buy()).rejects.toMatchObject({ code: 'BAD_COLLECTION' });
    await expect(mintNft({ nftId: 'n1', royaltyBps: 0, walletAddress: ME })).rejects.toMatchObject({ code: 'BAD_COLLECTION' });
    expect(api.post).not.toHaveBeenCalled();
    expect(sent()).toEqual([]);
    pin('', COLLECTION);
    expect(await buy()).toBe('0xhash');
  });

  test.each([
    ['keduanya kosong', '', ''],
    ['penerima fee kosong', '', COLLECTION],
    ['koleksi kosong', FEE, ''],
  ])('jaringan publik menuntut keduanya: %s', async (_, fee, collection) => {
    pin(fee, collection);
    await expect(buy(PUBLIC)).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
    expect(sent()).toEqual([]);
  });

  test('jaringan publik dengan keduanya', async () => {
    pin(FEE, COLLECTION);
    expect(await buy(PUBLIC)).toBe('0xhash');
  });

  test('alamat rusak ditolak, bukan diabaikan', async () => {
    pin('0x123');
    await expect(buy()).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
  });

  test('server lama tanpa feeRecipient hanya diterima di chain lokal', async () => {
    expect(await buy({ feeRecipient: undefined })).toBe('0xhash');
    await expect(buy({ feeRecipient: null })).rejects.toMatchObject({ code: 'ORDER_CHANGED' });
  });
});

test('fulfillBasicOrder memakai selector resmi', () => {
  expect(toFunctionSelector(seaportAbi.find((x) => x.name === 'fulfillBasicOrder'))).toBe('0xfb0f3ee1');
  const args = [toBasicOrder(makeOrder('listing').components, '0x')];
  expect(encodeFunctionData({ abi: seaportAbi, functionName: 'fulfillBasicOrder', args })).toMatch(/^0xfb0f3ee1/);
});

describe('mintNft', () => {
  test('mengunci metadata lalu mint dengan URI server', async () => {
    api.post.mockResolvedValue({ data: { tokenURI: 'ipfs://x' } });
    expect(await mintNft({ nftId: 'n1', royaltyBps: 500, walletAddress: ME })).toBe('0xhash');
    expect(connectAs).toHaveBeenCalledWith(ME);
    expect(api.post).toHaveBeenCalledWith('/api/nfts/n1/mint');
    expect(sent()).toMatchObject([{ functionName: 'mint', args: ['ipfs://x', 500n] }]);
  });

  test('hash dilaporkan sebelum menunggu blok, supaya tidak hilang saat halaman dimuat ulang', async () => {
    api.post.mockResolvedValue({ data: { tokenURI: 'ipfs://x' } });
    session.client.waitForTransactionReceipt.mockReturnValue(new Promise(() => {}));
    const onSent = vi.fn();
    mintNft({ nftId: 'n1', royaltyBps: 500, walletAddress: ME, onSent });
    await vi.waitFor(() => expect(onSent).toHaveBeenCalledWith('0xhash'));
  });

  test.each([-1, 1001, 2.5, NaN, '500'])('royalti %s ditolak sebelum metadata dikunci', async (royaltyBps) => {
    await expect(mintNft({ nftId: 'n1', royaltyBps, walletAddress: ME })).rejects.toMatchObject({ code: 'BAD_ROYALTY' });
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('transaksi', () => {
  const cancel = () => {
    api.get.mockResolvedValue({ data: { order: makeOrder('listing') } });
    return cancelOrder({ orderHash: '0xabc', walletAddress: ME });
  };

  test('cancelOrder mengirim components apa adanya', async () => {
    expect(await cancel()).toBe('0xhash');
    expect(sent()).toMatchObject([{ functionName: 'cancel', args: [[makeOrder('listing').components]] }]);
  });

  test('simulasi gagal berarti tidak ada transaksi', async () => {
    session.client.simulateContract.mockRejectedValue(new Error('revert'));
    await expect(cancel()).rejects.toThrow('revert');
    expect(sent()).toEqual([]);
  });

  test('revert membawa hash', async () => {
    session.client.waitForTransactionReceipt.mockResolvedValue({ status: 'reverted', transactionHash: '0xhash' });
    await expect(cancel()).rejects.toMatchObject({ code: 'TX_REVERTED', hash: '0xhash' });
  });

  test('batas waktu menunggu receipt membawa hash', async () => {
    session.client.waitForTransactionReceipt.mockRejectedValue(new Error('timeout'));
    await expect(cancel()).rejects.toMatchObject({ code: 'TX_PENDING', hash: '0xhash' });
  });

  test('dipercepat di wallet memakai hash baru, dibatalkan di wallet dianggap gagal', async () => {
    const replaced = (reason) => async ({ onReplaced }) => {
      onReplaced({ reason });
      return { status: 'success', transactionHash: '0xnew' };
    };
    session.client.waitForTransactionReceipt.mockImplementation(replaced('repriced'));
    expect(await cancel()).toBe('0xnew');
    session.client.waitForTransactionReceipt.mockImplementation(replaced('cancelled'));
    await expect(cancel()).rejects.toMatchObject({ code: 'TX_REPLACED', hash: '0xnew' });
  });
});

describe('createOrder', () => {
  const nft = { _id: 'n1', tokenId: '1' };
  const create = (kind) => createOrder({
      kind, nft, priceWei: '1000', feeWei: '25', royaltyWei: '50', durationSeconds: 3600, walletAddress: ME,
    });
  const offer = (orderHash, priceWei, extra) => ({ orderHash, priceWei, kind: 'offer', offerer: ME, ...extra });
  let prepared;

  const setup = (kind, pages = [[]]) => {
    prepared = {
      order: { kind, nftId: 'n1', priceWei: '1000', startTime: 1, endTime: 2, salt: '3' },
      typedData: { domain: { verifyingContract: SEAPORT }, message: makeOrder(kind).components },
    };
    api.post.mockImplementation(async (url) => ({
      data: url === '/api/orders/prepare' ? prepared : { order: { orderHash: '0xnew' } },
    }));
    api.get.mockImplementation(async (_, { params }) => ({
      data: { items: pages[params.page - 1], page: params.page, totalPages: pages.length },
    }));
  };

  test('listing: approve satu token, tanda tangan, lalu kirim', async () => {
    setup('listing');
    expect(await create('listing')).toEqual({ orderHash: '0xnew' });
    expect(sent()).toMatchObject([{ functionName: 'approve', args: [SEAPORT, 1n] }]);
    expect(api.post).toHaveBeenLastCalledWith('/api/orders', { ...prepared.order, signature: '0xsig' });
  });

  // Server memundurkan startTime 60 detik untuk jam chain yang tertinggal
  test.each([0, 120, -120])('waktu dari server diterima, selisih jam %s detik', async (skew) => {
    setup('listing');
    Object.assign(prepared.typedData.message, {
      startTime: String(now() + skew - 60), endTime: String(now() + skew + 3600),
    });
    expect(await create('listing')).toEqual({ orderHash: '0xnew' });
  });

  test('listing yang sudah disetujui tidak approve lagi', async () => {
    setup('listing');
    chain.getApproved = SEAPORT;
    await create('listing');
    expect(sent()).toEqual([]);
  });

  test('offer pertama: bungkus kekurangan WETH dan approve sebesar harga', async () => {
    setup('offer');
    chain.balanceOf = 400n;
    await create('offer');
    expect(sent()).toMatchObject([
      { functionName: 'deposit', value: 600n },
      { functionName: 'approve', args: [SEAPORT, 1000n] },
    ]);
  });

  test('approval mencakup semua offer aktif user dari semua halaman, tanpa hitungan ganda', async () => {
    setup('offer', [
      [offer('0x1', '70'), offer('0x2', '50')],
      [offer('0x2', '50'), offer('0x3', '999', { offerer: FEE }), offer('0x4', '999', { kind: 'listing' })],
    ]);
    Object.assign(chain, { balanceOf: 1000n, allowance: 1020n });
    await create('offer');
    expect(sent()).toMatchObject([{ functionName: 'approve', args: [SEAPORT, 1120n] }]);
    expect(api.get).toHaveBeenCalledWith('/api/orders', {
      params: { offerer: ME, kind: 'offer', status: 'active', page: 2, limit: 50 },
    });
  });

  test('allowance yang sudah cukup tidak diubah', async () => {
    setup('offer', [[offer('0x1', '70')]]);
    Object.assign(chain, { balanceOf: 1000n, allowance: 1070n });
    await create('offer');
    expect(sent()).toEqual([]);
  });

  test('daftar offer gagal dimuat: berhenti sebelum transaksi dan tanda tangan', async () => {
    setup('offer');
    api.get.mockRejectedValue(new Error('mati'));
    await expect(create('offer')).rejects.toThrow('mati');
    expect(sent()).toEqual([]);
    expect(session.wallet.signTypedData).not.toHaveBeenCalled();
  });

  test.each([
    ['alamat Seaport', 'BAD_SEAPORT', (p) => { p.typedData.domain.verifyingContract = FEE; }],
    ['harga', 'ORDER_CHANGED', (p) => { p.typedData.message.consideration[0].startAmount = '1'; }],
    ['offerer', 'ORDER_CHANGED', (p) => { p.typedData.message.offerer = FEE; }],
    ['penerima', 'ORDER_CHANGED', (p) => { p.typedData.message.consideration[0].recipient = FEE; }],
    ['fee', 'ORDER_CHANGED', (p) => {
      amount(p.typedData.message.consideration[0], '900');
      amount(p.typedData.message.consideration[1], '50');
    }],
    ['masa berlaku', 'ORDER_CHANGED', (p) => { p.typedData.message.endTime = String(now() + 3600 + 3600); }],
    ['masa berlaku yang digeser ke depan', 'ORDER_CHANGED', (p) => {
      Object.assign(p.typedData.message, { startTime: String(now() + 86400), endTime: String(now() + 86400 + 3600) });
    }],
  ])('%s dari server tidak cocok: tidak ada yang ditandatangani', async (_, code, change) => {
    setup('listing');
    change(prepared);
    await expect(create('listing')).rejects.toMatchObject({ code });
    expect(sent()).toEqual([]);
    expect(session.wallet.signTypedData).not.toHaveBeenCalled();
  });
});

test('yang ditandatangani memakai domain dan tipe milik klien, bukan dari server', async () => {
  const { components } = makeOrder('listing');
  api.get.mockResolvedValue({ data: { items: [], totalPages: 0 } });
  api.post.mockResolvedValue({
    data: {
      order: {},
      typedData: {
        domain: { name: 'WETH', chainId: 1, verifyingContract: SEAPORT },
        types: { Permit: [{ name: 'spender', type: 'address' }] },
        primaryType: 'Permit',
        message: components,
      },
    },
  });
  await createOrder({
    kind: 'listing', nft: { _id: 'n1', tokenId: '1' }, priceWei: '1000', durationSeconds: 3600, walletAddress: ME,
  });
  const [signed] = session.wallet.signTypedData.mock.lastCall;
  expect(signed).toMatchObject({
    domain: { name: 'Seaport', version: '1.6', chainId: 1337, verifyingContract: SEAPORT },
    primaryType: 'OrderComponents',
    message: components,
  });
  // Typehash OrderComponents resmi Seaport
  const typeString = ['OrderComponents', 'ConsiderationItem', 'OfferItem']
    .map((name) => `${name}(${signed.types[name].map((f) => `${f.type} ${f.name}`).join(',')})`)
    .join('');
  expect(keccak256(toHex(typeString))).toBe('0xfa445660b7e21515a59617fcd68910b487aa5808b8abda3d78bc85df364b2c2f');
});

describe('listing sendiri yang masih bisa hidup lagi', () => {
  const FUTURE = '2999-01-01T00:00:00.000Z';
  const own = (extra) => ({
    orderHash: '0xold', kind: 'listing', offerer: ME, tokenId: '1', status: 'inactive', endTime: FUTURE, ...extra,
  });
  const serve = (listings) =>
    api.get.mockImplementation(async (url, { params } = {}) => ({
      data:
        url === '/api/orders'
          ? { items: listings.filter((o) => o.status === params.status), totalPages: 1 }
          : { order: makeOrder('offer') },
    }));
  const accept = () => fulfillOrder({ orderHash: '0xabc', expected: seen('offer'), walletAddress: ME });

  test.each(['active', 'inactive'])('%s: terima offer ditolak sebelum approve', async (status) => {
    serve([own({ status })]);
    await expect(accept()).rejects.toMatchObject({ code: 'LISTING_MUST_BE_CANCELLED', orderHashes: ['0xold'] });
    expect(sent()).toEqual([]);
  });

  test('membuat listing baru juga ditolak, sebelum apa pun dikirim', async () => {
    serve([own()]);
    await expect(
      createOrder({ kind: 'listing', nft: { _id: 'n1', tokenId: '1' }, priceWei: '1000', durationSeconds: 3600, walletAddress: ME })
    ).rejects.toMatchObject({ code: 'LISTING_MUST_BE_CANCELLED' });
    expect(api.post).not.toHaveBeenCalled();
    expect(sent()).toEqual([]);
  });

  test('kedaluwarsa, token lain, atau milik orang lain tidak menghalangi', async () => {
    serve([own({ endTime: '2020-01-01T00:00:00.000Z' }), own({ tokenId: '2' }), own({ offerer: STRANGER })]);
    expect(await accept()).toBe('0xhash');
  });

  test('daftar gagal dimuat: berhenti sebelum approve', async () => {
    serve([]);
    const working = api.get.getMockImplementation();
    api.get.mockImplementation(async (url, options) => {
      if (url === '/api/orders') throw new Error('mati');
      return working(url, options);
    });
    await expect(accept()).rejects.toThrow('mati');
    expect(sent()).toEqual([]);
  });
});

describe('order sendiri yang bisa hidup lagi', () => {
  const own = (orderHash, extra) => ({
    orderHash, kind: 'offer', offerer: ME, tokenId: '1', status: 'inactive', reason: 'ALREADY_OWNER',
    endTime: '2999-01-01T00:00:00.000Z', priceWei: '2000', ...extra,
  });
  const serve = (orders) => {
    api.get.mockImplementation(async (url, { params } = {}) => ({
      data:
        url === '/api/orders'
          ? { items: orders.filter((o) => o.status === params.status && o.kind === params.kind), totalPages: 1 }
          : { order: makeOrder('offer') },
    }));
    api.post.mockImplementation(async (url) => ({
      data: url.endsWith('prepare')
        ? { order: {}, typedData: { domain: { verifyingContract: SEAPORT }, message: makeOrder(kind).components } }
        : { order: { orderHash: '0xnew' } },
    }));
  };
  let kind;
  const create = (k) => {
    kind = k;
    return createOrder({ kind, nft: { _id: 'n1', tokenId: '1' }, priceWei: '1000', durationSeconds: 3600, walletAddress: ME });
  };
  const accept = () => fulfillOrder({ orderHash: '0xabc', expected: seen('offer'), walletAddress: ME });

  test.each([['listing baru', () => create('listing')], ['terima offer', accept]])(
    '%s ditolak bila listing lama berstatus TOKEN_REUSED', async (_, action) => {
      serve([own('0x1', { kind: 'listing', status: 'cancelled', reason: 'TOKEN_REUSED' })]);
      await expect(action()).rejects.toMatchObject({ code: 'LISTING_MUST_BE_CANCELLED', orderHashes: ['0x1'] });
      expect(sent()).toEqual([]);
    }
  );

  test.each([['listing baru', () => create('listing')], ['terima offer', accept]])(
    '%s ditolak selama ada offer sendiri untuk token itu, dengan semua hash', async (_, action) => {
      serve([
        own('0x1'), own('0x2', { status: 'active' }), own('0x3', { status: 'cancelled', reason: 'TOKEN_REUSED' }),
        own('0x4', { tokenId: '2' }), own('0x5', { endTime: '2020-01-01T00:00:00.000Z' }),
        own('0x6', { status: 'cancelled', reason: null }), own('0x7', { offerer: STRANGER }),
      ]);
      const error = await action().catch((err) => err);
      expect(error).toMatchObject({ code: 'OFFER_MUST_BE_CANCELLED' });
      expect([...error.orderHashes].sort()).toEqual(['0x1', '0x2', '0x3']);
      expect(sent()).toEqual([]);
      expect(api.post).not.toHaveBeenCalled();
    }
  );

  test('offer baru ditolak bila approval WETH menghidupkan offer lama, juga untuk token lain', async () => {
    serve([
      own('0x1', { reason: 'NOT_APPROVED', tokenId: '2' }), own('0x2', { reason: 'INSUFFICIENT_WETH' }),
      own('0x3', { status: 'cancelled', reason: 'TOKEN_REUSED', tokenId: '3' }),
    ]);
    const error = await create('offer').catch((err) => err);
    expect(error).toMatchObject({ code: 'OFFER_MUST_BE_CANCELLED' });
    expect([...error.orderHashes].sort()).toEqual(['0x1', '0x2', '0x3']);
    expect(sent()).toEqual([]);
  });

  test('offer aktif atau yang tertahan karena sudah memiliki NFT lain tidak menghalangi offer baru', async () => {
    serve([own('0x1', { status: 'active', tokenId: '2' }), own('0x2', { tokenId: '3' })]);
    expect(await create('offer')).toEqual({ orderHash: '0xnew' });
  });

  test.each(['prepare', 'submit'])('kode yang sama dari server saat %s dipetakan', async (step) => {
    serve([]);
    const working = api.post.getMockImplementation();
    api.post.mockImplementation(async (url) => {
      if (url.endsWith('prepare') === (step === 'prepare')) {
        const data = { error: 'Cancel your old offer', code: 'OFFER_MUST_BE_CANCELLED', orderHash: '0x9', orderHashes: ['0x9', '0xa'] };
        throw Object.assign(new Error('409'), { response: { status: 409, data } });
      }
      return working(url);
    });
    await expect(create('listing')).rejects.toMatchObject({
      code: 'OFFER_MUST_BE_CANCELLED', message: 'Cancel your old offer', orderHashes: ['0x9', '0xa'],
    });
  });
});

describe('fulfillOrder', () => {
  const fulfill = (kind, order = makeOrder(kind)) => {
    api.get.mockImplementation(async (url) => ({ data: url === '/api/orders' ? { items: [], totalPages: 0 } : { order } }));
    return fulfillOrder({ orderHash: '0xabc', expected: seen(kind), walletAddress: ME });
  };

  test('beli listing mengirim ETH sebesar harga di layar', async () => {
    expect(await fulfill('listing')).toBe('0xhash');
    expect(sent()).toMatchObject([{ functionName: 'fulfillBasicOrder', value: 1000n }]);
  });

  test('terima offer: approve NFT dulu, tanpa ETH', async () => {
    await fulfill('offer');
    expect(sent()).toMatchObject([
      { functionName: 'approve', args: [SEAPORT, 1n] },
      { functionName: 'fulfillBasicOrder', value: 0n },
    ]);
  });

  test('royalti dibaca dari chain untuk token dan harga di layar', async () => {
    chain.royaltyInfo = [CREATOR, 40n];
    await expect(fulfill('offer')).rejects.toMatchObject({ code: 'ORDER_CHANGED' });
    expect(session.client.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ address: COLLECTION, functionName: 'royaltyInfo', args: [1n, 1000n] })
    );
    expect(sent()).toEqual([]);
  });

  test.each(['OrderIsCancelled', 'OrderAlreadyFilled', 'OrderPartiallyFilled', 'InvalidTime'])(
    'order mati setelah diperiksa server (%s): pesan jelas, bukan teks revert',
    async (errorName) => {
      const revert = Object.assign(new Error('revert'), { cause: { data: { errorName } } });
      session.client.simulateContract.mockRejectedValue(revert);
      await expect(fulfill('listing')).rejects.toMatchObject({
        code: 'ORDER_UNAVAILABLE', message: 'This order is no longer available.',
      });
      expect(sent()).toEqual([]);
    }
  );

  test('order yang tidak aktif atau berubah ditolak', async () => {
    await expect(fulfill('listing', { ...makeOrder('listing'), status: 'filled' })).rejects.toMatchObject({
      code: 'ORDER_UNAVAILABLE',
    });
    await expect(fulfill('listing', makeOrder('offer'))).rejects.toMatchObject({ code: 'ORDER_CHANGED' });
    expect(sent()).toEqual([]);
  });
});
