// Memuat viem: dari komponen, pakai `await import('../wallet/trade')`.
import { getAddress, isAddress, parseAbi, zeroAddress, zeroHash } from 'viem';
import api from '../api';
import { canStillExecute } from '../orders';
import { collectionAbi, seaportAbi, wethAbi } from './abi';
import { WalletError } from './errors';
import { connectAs } from './wallet';

const MAX_ROYALTY_BPS = 1000; // batas kontrak: 10%
const MAX_FEE_BPS = 1000; // batas server: 10%
const CLOCK_SKEW = 600; // detik; jam komputer user boleh sedikit berbeda dari server

// Alamat yang tidak boleh ditentukan server: keduanya menerima approval dan tanda tangan user.
const SEAPORT = '0x0000000000000068F116a894984e2DB1123eB395';
const LOCAL_CHAIN = 1337; // WETH lokal berganti tiap deploy, jadi diambil dari config
const PUBLIC_WETH = { 84532: '0x4200000000000000000000000000000000000006' };

const royaltyAbi = parseAbi(['function royaltyInfo(uint256 tokenId, uint256 salePrice) view returns (address, uint256)']);

// Tipe EIP-712 resmi Seaport 1.6. Tidak diambil dari server, supaya user tidak bisa
// dibuat menandatangani pesan lain, misalnya Permit.
const field = (type, name) => ({ name, type });
const ITEM_FIELDS = [
  field('uint8', 'itemType'),
  field('address', 'token'),
  field('uint256', 'identifierOrCriteria'),
  field('uint256', 'startAmount'),
  field('uint256', 'endAmount'),
];
const ORDER_TYPES = {
  OrderComponents: [
    field('address', 'offerer'),
    field('address', 'zone'),
    field('OfferItem[]', 'offer'),
    field('ConsiderationItem[]', 'consideration'),
    field('uint8', 'orderType'),
    field('uint256', 'startTime'),
    field('uint256', 'endTime'),
    field('bytes32', 'zoneHash'),
    field('uint256', 'salt'),
    field('bytes32', 'conduitKey'),
    field('uint256', 'counter'),
  ],
  OfferItem: ITEM_FIELDS,
  ConsiderationItem: [...ITEM_FIELDS, field('address', 'recipient')],
};

/** Alamat dari variabel build, atau null bila kosong. */
function pinned(name, value) {
  if (!value) return null;
  if (!isAddress(value, { strict: false })) throw new WalletError('NOT_CONFIGURED', `${name} is not a valid address.`);
  return getAddress(value.toLowerCase());
}

/** Penerima uang dikunci saat build, supaya server yang diretas tidak bisa menggantinya. */
function pinAddresses(config) {
  const feeRecipient = pinned('VITE_FEE_RECIPIENT', import.meta.env.VITE_FEE_RECIPIENT);
  const collection = pinned('VITE_COLLECTION_ADDRESS', import.meta.env.VITE_COLLECTION_ADDRESS);
  if (config.chainId !== LOCAL_CHAIN && !(feeRecipient && collection)) {
    throw new WalletError('NOT_CONFIGURED', 'This site was built without its marketplace addresses. Trading is disabled.');
  }
  if (collection && config.collection !== collection) {
    throw new WalletError('BAD_COLLECTION', 'Unexpected collection address.');
  }
  return { ...config, feeRecipient: feeRecipient ?? config.feeRecipient };
}

/** connectAs, lalu tolak chain, Seaport, WETH, atau koleksi yang tidak dikenal. */
async function connectTrusted(walletAddress) {
  const session = await connectAs(walletAddress);
  const { chainId, seaport, weth } = session.config;
  if (chainId !== LOCAL_CHAIN && !PUBLIC_WETH[chainId]) {
    throw new WalletError('UNSUPPORTED_CHAIN', `Trading on chain ${chainId} is not supported.`);
  }
  if (seaport !== SEAPORT) throw new WalletError('BAD_SEAPORT', 'Unexpected Seaport address.');
  if (chainId !== LOCAL_CHAIN && weth !== PUBLIC_WETH[chainId]) {
    throw new WalletError('BAD_WETH', 'Unexpected WETH address.');
  }
  return { ...session, config: pinAddresses(session.config) };
}

const orderUnavailable = (cause) =>
  new WalletError('ORDER_UNAVAILABLE', 'This order is no longer available.', { cause });

// Order terisi, dibatalkan, atau kedaluwarsa di antara jawaban server dan simulasi
const DEAD_ORDER = ['OrderIsCancelled', 'OrderAlreadyFilled', 'OrderPartiallyFilled', 'InvalidTime'];
const isDeadOrder = (err) => {
  for (let e = err; e; e = e.cause) if (DEAD_ORDER.includes(e.data?.errorName)) return true;
  return false;
};

// Simulasi dulu agar kegagalan muncul sebagai pesan, bukan transaksi yang membuang gas.
async function send({ client, wallet, address: account }, request, onSent) {
  const { request: simulated } = await client.simulateContract({ ...request, account }).catch((err) => {
    throw isDeadOrder(err) ? orderUnavailable(err) : err;
  });
  const hash = await wallet.writeContract({ ...simulated, account });
  onSent?.(hash);
  let replaced = false;
  const receipt = await client
    .waitForTransactionReceipt({ hash, onReplaced: ({ reason }) => (replaced = reason !== 'repriced') })
    .catch((cause) => {
      throw new WalletError('TX_PENDING', `Transaction is still pending: ${hash}`, { hash, cause });
    });
  const finalHash = receipt.transactionHash; // berbeda dari `hash` bila user mempercepat transaksi
  if (replaced) throw new WalletError('TX_REPLACED', 'Transaction was cancelled in your wallet.', { hash: finalHash });
  if (receipt.status !== 'success') {
    throw new WalletError('TX_REVERTED', `Transaction reverted: ${finalHash}`, { hash: finalHash });
  }
  return finalHash;
}

async function approveNft(session, tokenId) {
  const nft = { address: session.config.collection, abi: collectionAbi };
  const approved = await session.client.readContract({ ...nft, functionName: 'getApproved', args: [BigInt(tokenId)] });
  if (approved === session.config.seaport) return;
  await send(session, { ...nft, functionName: 'approve', args: [session.config.seaport, BigInt(tokenId)] });
}

/** Semua order user dengan jenis dan status ini, dari semua halaman. */
async function listOwnOrders({ address }, kind, status) {
  const orders = new Map(); // per hash: halaman bisa bergeser saat dimuat
  let page = 1;
  let totalPages;
  do {
    const params = { offerer: address, kind, status, page, limit: 50 };
    const { data } = await api.get('/api/orders', { params });
    for (const o of data.items) if (o.kind === kind && o.offerer === address) orders.set(o.orderHash, o);
    totalPages = data.totalPages;
    page += 1;
  } while (page <= totalPages);
  return [...orders.values()];
}

/** Order user yang tanda tangannya masih bisa dieksekusi, termasuk yang sudah ditutup di situs ini. */
async function listExecutable(session, kind) {
  const lists = await Promise.all(
    ['active', 'inactive', 'cancelled'].map((status) => listOwnOrders(session, kind, status))
  );
  return lists.flat().filter(canStillExecute);
}

const MUST_CANCEL = {
  LISTING_MUST_BE_CANCELLED:
    'You have an older listing for this NFT that someone could still buy at its old price. Cancel it first.',
  OFFER_MUST_BE_CANCELLED:
    'You have older offers that could become active again, and someone could accept them at their old price. Cancel them first.',
};

function requireNone(code, orders) {
  if (orders.length === 0) return;
  throw new WalletError(code, MUST_CANCEL[code], { orderHashes: [...new Set(orders.map((o) => o.orderHash))] });
}

/**
 * Sebelum NFT disetujui untuk dijual. Listing lama hidup lagi begitu token disetujui, dan offer lama
 * milik penjual hidup lagi begitu NFT berpindah: pembelinya bisa menjualnya balik dengan harga lama.
 */
async function assertSafeToSell(session, tokenId) {
  const sameToken = (o) => o.tokenId === String(tokenId);
  requireNone('LISTING_MUST_BE_CANCELLED', (await listExecutable(session, 'listing')).filter(sameToken));
  requireNone('OFFER_MUST_BE_CANCELLED', (await listExecutable(session, 'offer')).filter(sameToken));
}

/** Sebelum menambah WETH atau allowance: keduanya menghidupkan offer lama untuk token mana pun. */
async function assertSafeToOffer(session) {
  const waiting = ['NOT_APPROVED', 'INSUFFICIENT_WETH'];
  const offers = await listExecutable(session, 'offer');
  requireNone(
    'OFFER_MUST_BE_CANCELLED',
    offers.filter((o) => o.status === 'cancelled' || (o.status === 'inactive' && waiting.includes(o.reason)))
  );
}

/** api.post ke route order; penolakan server karena order lama menjadi WalletError yang sama. */
const postOrder = (url, body) =>
  api.post(url, body).catch((err) => {
    const { code, error, orderHash, orderHashes = orderHash ? [orderHash] : [] } = err.response?.data ?? {};
    if (!MUST_CANCEL[code]) throw err;
    throw new WalletError(code, error || MUST_CANCEL[code], { orderHashes, cause: err });
  });

// Allowance mencakup semua offer aktif. Saldo hanya dijamin cukup untuk offer ini:
// offer lain berbagi saldo yang sama, seperti di marketplace lain.
async function fundWeth(session, price) {
  const offers = await listOwnOrders(session, 'offer', 'active'); // satu allowance WETH untuk semuanya
  const required = offers.reduce((sum, o) => sum + BigInt(o.priceWei), price);
  const weth = { address: session.config.weth, abi: wethAbi };
  const [balance, allowance] = await Promise.all([
    session.client.readContract({ ...weth, functionName: 'balanceOf', args: [session.address] }),
    session.client.readContract({ ...weth, functionName: 'allowance', args: [session.address, session.config.seaport] }),
  ]);
  if (balance < price) await send(session, { ...weth, functionName: 'deposit', value: price - balance });
  if (allowance < required) {
    await send(session, { ...weth, functionName: 'approve', args: [session.config.seaport, required] });
  }
}

/** Seaport "basic order": satu jalur untuk beli listing (ETH) dan terima offer (WETH). */
export function toBasicOrder(c, signature) {
  const [offer] = c.offer;
  const [first, ...rest] = c.consideration;
  return {
    considerationToken: first.token,
    considerationIdentifier: BigInt(first.identifierOrCriteria),
    considerationAmount: BigInt(first.startAmount),
    offerer: c.offerer,
    zone: c.zone,
    offerToken: offer.token,
    offerIdentifier: BigInt(offer.identifierOrCriteria),
    offerAmount: BigInt(offer.startAmount),
    basicOrderType: offer.itemType === 2 ? 0 : 16, // ETH_TO_ERC721 : ERC721_TO_ERC20, FULL_OPEN
    startTime: BigInt(c.startTime),
    endTime: BigInt(c.endTime),
    zoneHash: c.zoneHash,
    salt: BigInt(c.salt),
    offererConduitKey: c.conduitKey,
    fulfillerConduitKey: zeroHash,
    totalOriginalAdditionalRecipients: BigInt(rest.length),
    additionalRecipients: rest.map((r) => ({ amount: BigInt(r.startAmount), recipient: r.recipient })),
    signature,
  };
}

const orderChanged = () => new WalletError('ORDER_CHANGED', 'Order changed. Reload the page and check the price.');

/** Royalti token menurut kontrak: [penerima, jumlah wei]. */
const readRoyalty = ({ client, config }, tokenId, priceWei) =>
  client.readContract({
    address: config.collection,
    abi: royaltyAbi,
    functionName: 'royaltyInfo',
    args: [BigInt(tokenId), BigInt(priceWei)],
  });

/**
 * Periksa setiap bagian order terhadap layar dan chain; jangan percaya API begitu saja.
 * expected: { kind, tokenId, priceWei, offerer, feeWei?, royaltyWei? } yang dilihat user.
 * royalty: hasil readRoyalty. config.feeRecipient: dari build, atau dari server di chain lokal;
 * undefined berarti server lama yang belum mengirimnya.
 */
export function assertOrderMatches(order, expected, config, royalty) {
  const { kind, components: c } = order;
  const listing = kind === 'listing';
  const price = BigInt(expected.priceWei);
  const portion = (bps) => (price * BigInt(bps)) / 10000n;
  const payToken = listing ? zeroAddress : config.weth;

  const isNft = (i) =>
    i.itemType === 2 &&
    i.token === config.collection &&
    String(i.identifierOrCriteria) === String(expected.tokenId) &&
    BigInt(i.startAmount) === 1n &&
    BigInt(i.endAmount) === 1n;
  const isPayment = (i) =>
    i.itemType === (listing ? 0 : 1) &&
    i.token === payToken &&
    BigInt(i.identifierOrCriteria) === 0n &&
    BigInt(i.startAmount) > 0n &&
    BigInt(i.startAmount) === BigInt(i.endAmount);

  const check = () => {
    const [first, ...cuts] = c.consideration;
    const [offered] = c.offer;
    const payments = listing ? c.consideration : c.offer;
    const total = payments.reduce((sum, p) => sum + BigInt(p.startAmount), 0n);

    // Urutan dari server: penjual atau NFT, lalu fee, lalu royalti. Bagian bernilai nol tidak ada.
    const [royaltyTo, royaltyAmount] = royalty;
    const royaltyWei = royaltyTo === zeroAddress ? 0n : royaltyAmount;
    if (royaltyWei > portion(MAX_ROYALTY_BPS)) return false;
    if (expected.royaltyWei != null && BigInt(expected.royaltyWei) !== royaltyWei) return false;
    if (royaltyWei > 0n) {
      const last = cuts.pop();
      if (last?.recipient !== royaltyTo || BigInt(last.startAmount) !== royaltyWei || !isPayment(last)) return false;
    }
    const feeWei = cuts.length ? BigInt(cuts[0].startAmount) : 0n;

    return (
      kind === expected.kind &&
      c.offerer === expected.offerer &&
      c.zone === zeroAddress &&
      c.zoneHash === zeroHash &&
      c.conduitKey === zeroHash &&
      c.orderType === 0 &&
      c.offer.length === 1 &&
      first.recipient === c.offerer &&
      (listing ? isNft(offered) && isPayment(first) : isPayment(offered) && isNft(first)) &&
      total === price &&
      cuts.length <= 1 &&
      cuts.every(isPayment) &&
      (config.feeRecipient === undefined || cuts.every((cut) => cut.recipient === config.feeRecipient)) &&
      feeWei <= BigInt(expected.feeWei ?? portion(config.feeBps)) &&
      feeWei <= portion(MAX_FEE_BPS)
    );
  };
  if (!check()) throw new WalletError('ORDER_CHANGED', 'Order changed. Reload the page and check the price.');
}

/**
 * Mint dari wallet user. royaltyBps: bilangan bulat 0-1000.
 * Selesai saat transaksi masuk blok; `minted` di API menyusul lewat indexer. Mengembalikan hash transaksi.
 * onSent(hash) dipanggil begitu wallet mengirimnya, sebelum masuk blok.
 */
export async function mintNft({ nftId, royaltyBps, walletAddress, onSent }) {
  if (!Number.isInteger(royaltyBps) || royaltyBps < 0 || royaltyBps > MAX_ROYALTY_BPS) {
    throw new WalletError('BAD_ROYALTY', 'Royalty must be between 0% and 10%.');
  }
  const session = await connectTrusted(walletAddress);
  const { data } = await api.post(`/api/nfts/${nftId}/mint`); // mengunci metadata 10 menit
  const request = {
    address: session.config.collection,
    abi: collectionAbi,
    functionName: 'mint',
    args: [data.tokenURI, BigInt(royaltyBps)],
  };
  return send(session, request, onSent);
}

/**
 * Jual NFT (kind 'listing', ETH) atau tawar (kind 'offer', WETH). Approval dan pembungkusan ETH
 * dikirim dulu bila perlu, jadi wallet bisa muncul sampai tiga kali. Mengembalikan Order.
 * feeWei dan royaltyWei: rincian yang tampil di layar. Tanpa keduanya, fee dibatasi feeBps dari config.
 */
export async function createOrder({ kind, nft, priceWei, feeWei, royaltyWei, durationSeconds, walletAddress }) {
  const session = await connectTrusted(walletAddress);
  if (kind === 'listing') await assertSafeToSell(session, nft.tokenId);
  else await assertSafeToOffer(session);
  const { data } = await postOrder('/api/orders/prepare', {
    kind,
    nftId: nft._id,
    priceWei: String(priceWei),
    durationSeconds,
  });
  const components = data.typedData.message;
  if (data.typedData.domain.verifyingContract !== SEAPORT) {
    throw new WalletError('BAD_SEAPORT', 'Unexpected Seaport address.');
  }
  const expected = { kind, tokenId: nft.tokenId, priceWei, offerer: session.address, feeWei, royaltyWei };
  assertOrderMatches({ kind, components }, expected, session.config, await readRoyalty(session, nft.tokenId, priceWei));
  // Dibandingkan dengan jam, bukan startTime: server memundurkan startTime, dan startTime di masa
  // depan akan membuat order hidup lebih lama dari pilihan user.
  if (Number(components.endTime) > Date.now() / 1000 + durationSeconds + CLOCK_SKEW) {
    throw new WalletError('ORDER_CHANGED', 'Order changed. Reload the page and check the duration.');
  }
  if (kind === 'listing') await approveNft(session, nft.tokenId);
  else await fundWeth(session, BigInt(priceWei));
  const signature = await session.wallet.signTypedData({
    domain: { name: 'Seaport', version: '1.6', chainId: session.config.chainId, verifyingContract: SEAPORT },
    types: ORDER_TYPES,
    primaryType: 'OrderComponents',
    message: components,
  });
  const res = await postOrder('/api/orders', { ...data.order, signature });
  return res.data.order;
}

/**
 * Beli listing atau terima offer. `expected` = { kind, tokenId, priceWei, offerer, feeWei, royaltyWei }
 * yang sedang dilihat user di layar. Mengembalikan hash transaksi.
 */
export async function fulfillOrder({ orderHash, expected, walletAddress }) {
  const session = await connectTrusted(walletAddress);
  const { order } = (await api.get(`/api/orders/${orderHash}`)).data;
  if (order.status !== 'active') throw orderUnavailable();
  assertOrderMatches(order, expected, session.config, await readRoyalty(session, expected.tokenId, expected.priceWei));
  if (order.kind === 'offer') {
    await assertSafeToSell(session, expected.tokenId);
    await approveNft(session, expected.tokenId);
  }
  return send(session, {
    address: session.config.seaport,
    abi: seaportAbi,
    functionName: 'fulfillBasicOrder',
    args: [toBasicOrder(order.components, order.signature)],
    value: order.kind === 'listing' ? BigInt(expected.priceWei) : 0n,
  });
}

/** Batalkan order sendiri on-chain, juga yang `inactive`. Mengembalikan hash transaksi. */
export async function cancelOrder({ orderHash, walletAddress }) {
  const session = await connectTrusted(walletAddress);
  const { order } = (await api.get(`/api/orders/${orderHash}`)).data;
  return send(session, {
    address: session.config.seaport,
    abi: seaportAbi,
    functionName: 'cancel',
    args: [[order.components]],
  });
}
