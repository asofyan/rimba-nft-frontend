import { encodeFunctionData, toFunctionSelector, zeroAddress, zeroHash } from 'viem';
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
const config = { collection: COLLECTION, weth: WETH, seaport: SEAPORT };

const item = (itemType, token, id, amount) => ({
  itemType, token, identifierOrCriteria: id, startAmount: amount, endAmount: amount,
});
const makeOrder = (kind) => ({
  kind,
  status: 'active',
  tokenId: '1',
  signature: '0x',
  components: {
    offerer: ME,
    zone: zeroAddress,
    offer: [kind === 'listing' ? item(2, COLLECTION, '1', '1') : item(1, WETH, '0', '100')],
    consideration:
      kind === 'listing'
        ? [{ ...item(0, zeroAddress, '0', '95'), recipient: ME }, { ...item(0, zeroAddress, '0', '5'), recipient: FEE }]
        : [{ ...item(2, COLLECTION, '1', '1'), recipient: ME }, { ...item(1, WETH, '0', '5'), recipient: FEE }],
    orderType: 0,
    startTime: '1',
    endTime: '2',
    zoneHash: zeroHash,
    salt: '3',
    conduitKey: zeroHash,
    counter: '0',
  },
});
const seen = (kind) => ({ kind, tokenId: '1', priceWei: '100' });

let chain; // jawaban readContract
let session;
const sent = () => session.wallet.writeContract.mock.calls.map(([{ functionName, args, value }]) => ({ functionName, args, value }));

beforeEach(() => {
  vi.resetAllMocks();
  chain = { getApproved: zeroAddress, balanceOf: 0n, allowance: 0n };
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

describe('assertOrderMatches', () => {
  test.each(['listing', 'offer'])('%s yang sama dengan layar diterima', (kind) => {
    expect(() => assertOrderMatches(makeOrder(kind), seen(kind), config)).not.toThrow();
  });

  test.each([
    ['harga', 'listing', (o) => { o.components.consideration[0].startAmount = '96'; }],
    ['harga akhir', 'listing', (o) => { o.components.consideration[1].endAmount = '6'; }],
    ['kontrak', 'listing', (o) => { o.components.offer[0].token = WETH; }],
    ['token', 'listing', (o) => { o.components.offer[0].identifierOrCriteria = '2'; }],
    ['jenis order', 'listing', (o) => { o.kind = 'offer'; }],
    ['jumlah item', 'listing', (o) => { o.components.offer.push(o.components.offer[0]); }],
    ['mata uang listing', 'listing', (o) => { o.components.consideration[0].itemType = 1; }],
    ['mata uang offer', 'offer', (o) => { o.components.offer[0].token = COLLECTION; }],
    ['harga offer', 'offer', (o) => { Object.assign(o.components.offer[0], { startAmount: '99', endAmount: '99' }); }],
    ['token offer', 'offer', (o) => { o.components.consideration[0].identifierOrCriteria = '2'; }],
  ])('%s berbeda ditolak', (_, kind, change) => {
    const order = makeOrder(kind);
    change(order);
    expect(() => assertOrderMatches(order, seen(kind), config)).toThrow(
      expect.objectContaining({ code: 'ORDER_CHANGED' })
    );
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
  const create = (kind) => createOrder({ kind, nft, priceWei: '100', durationSeconds: 3600, walletAddress: ME });
  const offer = (orderHash, priceWei, extra) => ({ orderHash, priceWei, kind: 'offer', offerer: ME, ...extra });
  let prepared;

  const setup = (kind, pages = [[]]) => {
    prepared = {
      order: { kind, nftId: 'n1', priceWei: '100', startTime: 1, endTime: 2, salt: '3' },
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

  test('listing yang sudah disetujui tidak approve lagi', async () => {
    setup('listing');
    chain.getApproved = SEAPORT;
    await create('listing');
    expect(sent()).toEqual([]);
  });

  test('offer pertama: bungkus kekurangan WETH dan approve sebesar harga', async () => {
    setup('offer');
    chain.balanceOf = 40n;
    await create('offer');
    expect(sent()).toMatchObject([
      { functionName: 'deposit', value: 60n },
      { functionName: 'approve', args: [SEAPORT, 100n] },
    ]);
  });

  test('approval mencakup semua offer aktif user dari semua halaman, tanpa hitungan ganda', async () => {
    setup('offer', [
      [offer('0x1', '70'), offer('0x2', '50')],
      [offer('0x2', '50'), offer('0x3', '999', { offerer: FEE }), offer('0x4', '999', { kind: 'listing' })],
    ]);
    Object.assign(chain, { balanceOf: 100n, allowance: 120n });
    await create('offer');
    expect(sent()).toMatchObject([{ functionName: 'approve', args: [SEAPORT, 220n] }]);
    expect(api.get).toHaveBeenCalledWith('/api/orders', {
      params: { offerer: ME, kind: 'offer', status: 'active', page: 2, limit: 50 },
    });
  });

  test('allowance yang sudah cukup tidak diubah', async () => {
    setup('offer', [[offer('0x1', '70')]]);
    Object.assign(chain, { balanceOf: 100n, allowance: 170n });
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
  ])('%s dari server tidak cocok: tidak ada yang ditandatangani', async (_, code, change) => {
    setup('listing');
    change(prepared);
    await expect(create('listing')).rejects.toMatchObject({ code });
    expect(sent()).toEqual([]);
    expect(session.wallet.signTypedData).not.toHaveBeenCalled();
  });
});

describe('fulfillOrder', () => {
  const fulfill = (kind, order = makeOrder(kind)) => {
    api.get.mockResolvedValue({ data: { order } });
    return fulfillOrder({ orderHash: '0xabc', expected: seen(kind), walletAddress: ME });
  };

  test('beli listing mengirim ETH sebesar harga di layar', async () => {
    expect(await fulfill('listing')).toBe('0xhash');
    expect(sent()).toMatchObject([{ functionName: 'fulfillBasicOrder', value: 100n }]);
  });

  test('terima offer: approve NFT dulu, tanpa ETH', async () => {
    await fulfill('offer');
    expect(sent()).toMatchObject([
      { functionName: 'approve', args: [SEAPORT, 1n] },
      { functionName: 'fulfillBasicOrder', value: 0n },
    ]);
  });

  test('order yang tidak aktif atau berubah ditolak', async () => {
    await expect(fulfill('listing', { ...makeOrder('listing'), status: 'filled' })).rejects.toMatchObject({
      code: 'ORDER_UNAVAILABLE',
    });
    await expect(fulfill('listing', makeOrder('offer'))).rejects.toMatchObject({ code: 'ORDER_CHANGED' });
    expect(sent()).toEqual([]);
  });
});
