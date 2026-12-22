// Tahap 4: jual, beli, dan batal lewat Seaport, dengan pembagian uang tepat sampai wei.
const assert = require('node:assert/strict');
const { formatEther, parseEther } = require('viem');
const {
  ADDRESS, API, SEAPORT, api, buy, fillListing, list, login, measure, mint, orderStatus, ownerOf, read, readTable,
  refused, reject, until, upload,
} = require('./helper.cjs');

const NOTHING = { fee: 0n, creator: 0n, buyer: 0n, bidder: 0n };
const show = (changes) =>
  Object.entries(changes).map(([name, wei]) => `${name} ${wei > 0n ? '+' : ''}${formatEther(wei)}`).join(', ');

exports.options = { pinned: true }; // build dengan VITE_FEE_RECIPIENT dan VITE_COLLECTION_ADDRESS

exports.run = async (stack, step, note) => {
  const { config } = stack;
  const [creator, buyer, third] = [await stack.openUser('creator'), await stack.openUser('buyer'), await stack.openUser('bidder')];
  let id;
  let tokenId;
  let cancelled;
  const activeOrders = async () => (await api(`/api/orders?nftId=${id}&status=active`)).items;

  await step('three wallets sign in; creator mints at 5%', async () => {
    await Promise.all([creator, buyer, third].map(login));
    id = await upload(creator, { name: 'Rimba Ulin' });
    ({ tokenId } = await mint(creator, id, 5));
  });

  await step('price breakdown is shown before signing', async () => {
    await fillListing(creator, id, '1');
    assert.deepEqual(await readTable(creator.page, 'New listing breakdown'), {
      Price: '1 ETH',
      'Marketplace fee (2.5%)': '0.025 ETH',
      'Creator royalty (5%)': '0.05 ETH',
      'You receive': '0.925 ETH',
    });
  });

  await step('a server that redirects the fee is refused before any wallet prompt', async () => {
    await creator.page.route(`${API}/api/orders/prepare`, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      const body = await response.json();
      const fee = body.typedData.message.consideration.find((item) => item.recipient === ADDRESS.fee);
      fee.recipient = ADDRESS.bidder;
      return route.fulfill({ response, json: body });
    });
    await refused(stack, creator, 'List for sale', 'Order changed.');
    await creator.page.unrouteAll();
  });

  await step('rejecting the approval, then the signature, creates no listing', async () => {
    await fillListing(creator, id, '1');
    assert.deepEqual(await reject(creator, 'List for sale'), ['eth_sendTransaction']);
    assert.notEqual(await read(stack, config.collection, 'getApproved', [BigInt(tokenId)]), SEAPORT);
    // Persetujuan diterima, tanda tangan ditolak
    assert.deepEqual(await reject(creator, 'List for sale', 'eth_signTypedData_v4'), [
      'eth_sendTransaction', 'eth_signTypedData_v4',
    ]);
    assert.equal(await read(stack, config.collection, 'getApproved', [BigInt(tokenId)]), SEAPORT);
    assert.deepEqual(await activeOrders(), []);
  });

  await step('creator lists for 1 ETH', async () => {
    const order = await list(creator, id, '1');
    assert.equal(order.offerer, ADDRESS.creator);
    assert.equal((await api(`/api/nfts/${id}`)).listing.orderHash, order.orderHash);
  });

  await step('buyer sees the breakdown; rejecting moves no money', async () => {
    await buyer.goto(`/nfts/${id}`);
    assert.deepEqual(await readTable(buyer.page, 'Listing price breakdown'), {
      Price: '1 ETH',
      'Marketplace fee': '0.025 ETH',
      'Creator royalty': '0.05 ETH',
      'Seller receives': '0.925 ETH',
    });
    const { eth } = await measure(stack, () => reject(buyer, 'Buy now'));
    assert.deepEqual(eth, NOTHING);
    assert.equal(await ownerOf(stack, tokenId), ADDRESS.creator);
  });

  await step('buyer buys for 1 ETH: payouts are exact', async () => {
    const [order] = await activeOrders();
    const { eth, weth } = await measure(stack, () => buy(buyer, id));
    note(show(eth));
    assert.deepEqual(eth, {
      fee: parseEther('0.025'),
      creator: parseEther('0.975'), // penjual sekaligus kreator: 0.925 + 0.05
      buyer: parseEther('-1'),
      bidder: 0n,
    });
    assert.deepEqual(weth, NOTHING);
    assert.equal(await ownerOf(stack, tokenId), ADDRESS.buyer);
    const nft = await api(`/api/nfts/${id}`);
    assert.equal(nft.owner, ADDRESS.buyer);
    assert.equal(nft.listing, null);
    assert.equal((await api(`/api/orders/${order.orderHash}`)).order.status, 'filled');
    await buyer.page.getByRole('row', { name: `Owner ${ADDRESS.buyer}` }).waitFor();
  });

  await step('buyer lists again for 2 ETH, then cancels', async () => {
    cancelled = await list(buyer, id, '2');
    // Dua calon pembeli sudah membuka halaman sebelum order dibatalkan
    for (const user of [third, creator]) {
      await user.goto(`/nfts/${id}`);
      await user.button('Buy now').waitFor();
    }
    await buyer.button('Cancel listing').click();
    await buyer.sees('Order cancelled.');
    assert.deepEqual(await orderStatus(stack, cancelled.orderHash), { cancelled: true, filled: false });
    assert.equal((await api(`/api/orders/${cancelled.orderHash}`)).order.status, 'cancelled');
    assert.equal((await api(`/api/nfts/${id}`)).listing, null);
  });

  await step('buying the cancelled order fails, even if the API still calls it active', async () => {
    const gone = 'This order is no longer available.';
    const { eth } = await measure(stack, async () => {
      await refused(stack, creator, 'Buy now', gone);
      // API yang usang atau berbohong: Seaport sendiri yang menolak
      let served = 0;
      await third.page.route(`${API}/api/orders/${cancelled.orderHash}`, (route) => {
        served += 1;
        return route.fulfill({ json: { order: cancelled }, headers: { 'access-control-allow-origin': '*' } });
      });
      await refused(stack, third, 'Buy now', gone);
      assert.equal(served, 1);
      await third.page.unrouteAll();
    });
    assert.deepEqual(eth, NOTHING);
    assert.equal(await ownerOf(stack, tokenId), ADDRESS.buyer);
    await third.button('Reload').click();
    await third.sees('Not for sale.');
    assert.equal(await third.button('Buy now').count(), 0);
  });

  await step('resale at an uneven price pays seller, fee and creator separately, to the wei', async () => {
    const price = 1234567890123456789n;
    await list(buyer, id, formatEther(price));
    const { eth } = await measure(stack, () => buy(third, id));
    note(show(eth));
    const [fee, royalty] = [30864197253086419n, 61728394506172839n]; // 2,5% dan 5%, dibulatkan ke bawah
    assert.deepEqual(eth, { fee, creator: royalty, buyer: price - fee - royalty, bidder: -price });
    assert.equal(await ownerOf(stack, tokenId), ADDRESS.bidder);
  });

  await step('history shows mint, sale, cancel, sale', async () => {
    const { items } = await api(`/api/activities?nftId=${id}`);
    assert.deepEqual(items.map((a) => a.type), ['sale', 'cancel', 'sale', 'mint']);
    assert.deepEqual(items.map((a) => a.priceWei), ['1234567890123456789', null, '1000000000000000000', null]);
    await third.goto(`/nfts/${id}`);
    for (const name of [/^Sale 1\.234567890123456789 ETH/, /^Order cancelled/, /^Sale 1 ETH/, /^Mint —/]) {
      await third.page.getByRole('row', { name }).waitFor();
    }
  });

  await step('a listing can be cancelled from the profile', async () => {
    const { orderHash } = await list(third, id, '3');
    await third.goto(`/profile/${ADDRESS.bidder}?tab=listings`);
    await third.button(/^Cancel/).click();
    await third.sees('Cancelled');
    assert.deepEqual(await orderStatus(stack, orderHash), { cancelled: true, filled: false });
    await until('API shows it cancelled', async () => (await api(`/api/orders/${orderHash}`)).order.status === 'cancelled');
    await until('listing leaves the NFT', async () => (await api(`/api/nfts/${id}`)).listing === null);
  });
};
