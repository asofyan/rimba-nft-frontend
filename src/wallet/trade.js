// Memuat viem: dari komponen, pakai `await import('../wallet/trade')`.
import { zeroHash } from 'viem';
import api from '../api';
import { collectionAbi, seaportAbi, wethAbi } from './abi';
import { WalletError } from './errors';
import { connectAs } from './wallet';

const MAX_ROYALTY_BPS = 1000; // batas kontrak: 10%

// Simulasi dulu agar kegagalan muncul sebagai pesan, bukan transaksi yang membuang gas.
async function send({ client, wallet, address: account }, request) {
  const { request: simulated } = await client.simulateContract({ ...request, account });
  const hash = await wallet.writeContract({ ...simulated, account });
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

/** Jumlah semua offer aktif user. Seaport memakai satu allowance WETH untuk semuanya. */
async function sumActiveOffers({ address }) {
  const prices = new Map(); // per hash: halaman bisa bergeser saat dimuat
  let page = 1;
  let totalPages;
  do {
    const params = { offerer: address, kind: 'offer', status: 'active', page, limit: 50 };
    const { data } = await api.get('/api/orders', { params });
    for (const o of data.items) {
      if (o.kind === 'offer' && o.offerer === address) prices.set(o.orderHash, BigInt(o.priceWei));
    }
    totalPages = data.totalPages;
    page += 1;
  } while (page <= totalPages);
  return [...prices.values()].reduce((sum, price) => sum + price, 0n);
}

// Allowance mencakup semua offer aktif. Saldo hanya dijamin cukup untuk offer ini:
// offer lain berbagi saldo yang sama, seperti di marketplace lain.
async function fundWeth(session, price) {
  const required = price + (await sumActiveOffers(session));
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

/** Hitung ulang harga dari order yang akan dikirim; jangan percaya priceWei dari API begitu saja. */
export function assertOrderMatches(order, { kind, tokenId, priceWei }, config) {
  const { offer, consideration } = order.components;
  const listing = kind === 'listing';
  const nft = listing ? offer[0] : consideration[0];
  const payments = listing ? consideration : offer;
  const total = payments.reduce((sum, p) => sum + BigInt(p.startAmount), 0n);
  const ok =
    order.kind === kind &&
    offer.length === 1 &&
    nft.itemType === 2 &&
    nft.token === config.collection &&
    String(nft.identifierOrCriteria) === String(tokenId) &&
    payments.every((p) => p.startAmount === p.endAmount && p.itemType === (listing ? 0 : 1)) &&
    (listing || offer[0].token === config.weth) &&
    total === BigInt(priceWei);
  if (!ok) throw orderChanged();
}

/**
 * Mint dari wallet user. royaltyBps: bilangan bulat 0-1000.
 * Selesai saat transaksi masuk blok; `minted` di API menyusul lewat indexer. Mengembalikan hash transaksi.
 */
export async function mintNft({ nftId, royaltyBps, walletAddress }) {
  if (!Number.isInteger(royaltyBps) || royaltyBps < 0 || royaltyBps > MAX_ROYALTY_BPS) {
    throw new WalletError('BAD_ROYALTY', 'Royalty must be between 0% and 10%.');
  }
  const session = await connectAs(walletAddress);
  const { data } = await api.post(`/api/nfts/${nftId}/mint`); // mengunci metadata 10 menit
  return send(session, {
    address: session.config.collection,
    abi: collectionAbi,
    functionName: 'mint',
    args: [data.tokenURI, BigInt(royaltyBps)],
  });
}

/**
 * Jual NFT (kind 'listing', ETH) atau tawar (kind 'offer', WETH). Approval dan pembungkusan ETH
 * dikirim dulu bila perlu, jadi wallet bisa muncul sampai tiga kali. Mengembalikan Order.
 */
export async function createOrder({ kind, nft, priceWei, durationSeconds, walletAddress }) {
  const session = await connectAs(walletAddress);
  const { data } = await api.post('/api/orders/prepare', {
    kind,
    nftId: nft._id,
    priceWei: String(priceWei),
    durationSeconds,
  });
  const components = data.typedData.message;
  if (data.typedData.domain.verifyingContract !== session.config.seaport) {
    throw new WalletError('BAD_SEAPORT', 'Unexpected Seaport address.');
  }
  assertOrderMatches({ kind, components }, { kind, tokenId: nft.tokenId, priceWei }, session.config);
  // Item pertama selalu untuk pembuat order: ETH hasil jual, atau NFT yang ditawar.
  if (components.offerer !== session.address || components.consideration[0].recipient !== session.address) {
    throw orderChanged();
  }
  if (kind === 'listing') await approveNft(session, nft.tokenId);
  else await fundWeth(session, BigInt(priceWei));
  const signature = await session.wallet.signTypedData(data.typedData);
  const res = await api.post('/api/orders', { ...data.order, signature });
  return res.data.order;
}

/**
 * Beli listing atau terima offer. `expected` = { kind, tokenId, priceWei } yang sedang dilihat user
 * di layar. Mengembalikan hash transaksi.
 */
export async function fulfillOrder({ orderHash, expected, walletAddress }) {
  const session = await connectAs(walletAddress);
  const { order } = (await api.get(`/api/orders/${orderHash}`)).data;
  if (order.status !== 'active') throw new WalletError('ORDER_UNAVAILABLE', 'This order is no longer available.');
  assertOrderMatches(order, expected, session.config);
  if (order.kind === 'offer') await approveNft(session, expected.tokenId);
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
  const session = await connectAs(walletAddress);
  const { order } = (await api.get(`/api/orders/${orderHash}`)).data;
  return send(session, {
    address: session.config.seaport,
    abi: seaportAbi,
    functionName: 'cancel',
    args: [[order.components]],
  });
}
