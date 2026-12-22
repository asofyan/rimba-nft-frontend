// Tahap 5: pencarian, filter, lalu offer WETH dari tawar sampai diterima.
const assert = require('node:assert/strict');
const { formatEther, parseEther } = require('viem');
const {
  ADDRESS, API, SEAPORT, api, buy, fillListing, list, login, measure, mint, orderStatus, ownerOf, read, readTable, refused, reject,
  sendDirect, until, upload, wethOf,
} = require('./helper.cjs');

const NOTHING = { fee: 0n, creator: 0n, buyer: 0n, bidder: 0n };
const ITEMS = [
  { name: 'Rimba Meranti', attributes: [{ trait_type: 'Species', value: 'Meranti' }, { trait_type: 'Umur', value: 10 }], price: '1' },
  { name: 'Kebun Ulin (C++)', attributes: [{ trait_type: 'Species', value: 'Ulin' }, { trait_type: 'Umur', value: 10 }], price: '10' },
  { name: 'Rimba Jati', attributes: [{ trait_type: 'Species', value: 'Jati' }, { trait_type: 'Umur', value: 25 }] },
];
const [MERANTI, ULIN, JATI] = ITEMS.map((item) => item.name);

exports.run = async (stack, step, note) => {
  const { config } = stack;
  const [creator, buyer, bidder] = [await stack.openUser('creator'), await stack.openUser('buyer'), await stack.openUser('bidder')];
  const { page } = bidder;
  const ids = {};
  let tokenId;
  let oldListing;
  let offer;
  let ownOffer;

  // Kartu yang tampil, berurutan
  const shown = () => page.getByRole('link', { name: /^(Rimba|Kebun) / }).allInnerTexts();
  const shows = (names) =>
    until(`gallery shows ${names.join(', ') || 'nothing'}`, async () => JSON.stringify(await shown()) === JSON.stringify(names))
      .catch(async (err) => {
        throw new Error(`${err.message}; it shows ${(await shown()).join(', ')}`);
      });
  const query = () => new URL(page.url()).searchParams;
  const stats = async () => {
    const { items, owners, floorWei, volumeWei, sales } = await api(`/api/collections/${config.collection}`);
    return { items, owners, floorWei, volumeWei, sales };
  };

  await step('without pinned addresses, the fee recipient comes from the API', async () => {
    assert.equal(config.feeRecipient, ADDRESS.fee);
  });

  await step('wallets sign in; creator mints three NFTs and lists two', async () => {
    await Promise.all([creator, buyer, bidder].map(login));
    for (const { name, attributes, price } of ITEMS) {
      ids[name] = await upload(creator, { name, attributes });
      await mint(creator, ids[name], 5);
      if (price) await list(creator, ids[name], price);
    }
    ({ tokenId } = await api(`/api/nfts/${ids[MERANTI]}`));
  });

  await step('search finds names, also with special characters', async () => {
    await bidder.goto('/nfts');
    await shows([JATI, ULIN, MERANTI]);
    const search = page.getByRole('searchbox', { name: 'Search' });
    await search.fill('rimba');
    await shows([JATI, MERANTI]);
    assert.equal(query().get('q'), 'rimba');
    await search.fill('(c++)');
    await shows([ULIN]);
    await search.fill('tidak ada');
    await bidder.sees('No NFTs match these filters.');
    await bidder.button('Clear filters').click();
    await shows([JATI, ULIN, MERANTI]);
  });

  await step('traits: OR within one trait, AND between traits; filters survive a reload', async () => {
    const trait = (name) => page.getByRole('checkbox', { name, exact: true });
    await trait('Meranti (1)').click();
    await shows([MERANTI]);
    await trait('Jati (1)').click();
    await shows([JATI, MERANTI]);
    await trait('10 (2)').click();
    await shows([MERANTI]);
    await page.reload();
    await shows([MERANTI]);
    assert.equal(await trait('Jati (1)').isChecked(), true);
    assert.deepEqual(query().getAll('trait'), ['Species:Meranti', 'Species:Jati', 'Umur:10']);
    await page.goBack();
    await shows([JATI, MERANTI]);
    await bidder.button('Clear filters').click();
    await shows([JATI, ULIN, MERANTI]);
  });

  await step('price range, for sale only, and price order', async () => {
    const [min, max] = [page.getByLabel('Min price (ETH)'), page.getByLabel('Max price (ETH)')];
    await min.fill('1.5');
    await bidder.button('Apply').click();
    await shows([ULIN]);
    await min.fill('');
    await max.fill('1');
    await bidder.button('Apply').click();
    await shows([MERANTI]);
    await bidder.button('Clear filters').click();
    await page.getByRole('checkbox', { name: 'For sale only' }).click();
    await shows([ULIN, MERANTI]);
    await page.getByRole('combobox', { name: 'Sort' }).selectOption('price_asc');
    await shows([MERANTI, ULIN]);
    await page.getByRole('combobox', { name: 'Sort' }).selectOption('price_desc');
    await shows([ULIN, MERANTI]);
  });

  await step('first sale sets volume and floor', async () => {
    assert.deepEqual(await stats(), { items: 3, owners: 1, floorWei: String(parseEther('1')), volumeWei: '0', sales: 0 });
    await buy(buyer, ids[MERANTI]);
    assert.deepEqual(await stats(), {
      items: 3, owners: 2, floorWei: String(parseEther('10')), volumeWei: String(parseEther('1')), sales: 1,
    });
  });

  await step('new owner lists for 5 ETH, then removes the approval: the listing sleeps', async () => {
    oldListing = await list(buyer, ids[MERANTI], '5');
    await sendDirect(stack, buyer, 'approve', ['0x0000000000000000000000000000000000000000', BigInt(tokenId)]);
    await until('listing is inactive', async () =>
      (await api(`/api/orders/${oldListing.orderHash}`)).order.reason === 'NOT_APPROVED');
  });

  await step('bidder offers 1 WETH: wrap, approve, sign', async () => {
    await bidder.goto(`/nfts/${ids[MERANTI]}`);
    await page.getByLabel('Offer (WETH)', { exact: true }).fill('1');
    assert.deepEqual(await readTable(page, 'New offer breakdown'), {
      Price: '1 WETH',
      'Marketplace fee (2.5%)': '0.025 WETH',
      'Creator royalty (5%)': '0.05 WETH',
      'Seller receives': '0.925 WETH',
    });
    assert.deepEqual(await reject(bidder, 'Make offer'), ['eth_sendTransaction']);
    const prompts = bidder.prompts().length;
    const { eth, weth } = await measure(stack, async () => {
      await bidder.button('Make offer').click();
      await bidder.sees('Your offer is active.');
    });
    assert.deepEqual(bidder.prompts().slice(prompts), ['eth_sendTransaction', 'eth_sendTransaction', 'eth_signTypedData_v4']);
    assert.deepEqual(eth, { ...NOTHING, bidder: parseEther('-1') });
    assert.deepEqual(weth, { ...NOTHING, bidder: parseEther('1') });
    assert.equal(await read(stack, config.weth, 'allowance', [ADDRESS.bidder, SEAPORT]), parseEther('1'));
    const { items } = await api(`/api/orders?nftId=${ids[MERANTI]}&kind=offer&status=active`);
    assert.deepEqual(items.map((o) => [o.offerer, o.priceWei]), [[ADDRESS.bidder, String(parseEther('1'))]]);
    [offer] = items;
  });

  await step('owner must cancel the old listing before accepting', async () => {
    await buyer.goto(`/nfts/${ids[MERANTI]}`);
    await buyer.sees(/This listing is inactive\./);
    const prompts = buyer.prompts().length;
    await buyer.button('Accept').click();
    await buyer.sees(/You have an older listing for this NFT/);
    assert.equal(buyer.prompts().length, prompts); // belum ada approval yang bisa menghidupkan listing lama
    assert.equal(await ownerOf(stack, tokenId), ADDRESS.buyer);
    await buyer.button('Cancel old listing').click();
    await buyer.sees('Order cancelled.');
    assert.deepEqual(await orderStatus(stack, oldListing.orderHash), { cancelled: true, filled: false });
  });

  await step('owner accepts: WETH payouts are exact', async () => {
    const { eth, weth } = await measure(stack, async () => {
      await buyer.button('Accept').click();
      await buyer.sees('Offer accepted.');
    });
    note(Object.entries(weth).map(([name, wei]) => `${name} ${wei > 0n ? '+' : ''}${formatEther(wei)} WETH`).join(', '));
    assert.deepEqual(weth, {
      fee: parseEther('0.025'), creator: parseEther('0.05'), buyer: parseEther('0.925'), bidder: parseEther('-1'),
    });
    assert.deepEqual(eth, NOTHING);
    assert.equal(await wethOf(stack, 'bidder'), 0n);
    assert.equal(await ownerOf(stack, tokenId), ADDRESS.bidder);
    assert.deepEqual(await orderStatus(stack, offer.orderHash), { cancelled: false, filled: true });
    assert.equal((await api(`/api/orders/${offer.orderHash}`)).order.status, 'filled');
  });

  await step('owner, floor, volume and history changed on the pages', async () => {
    assert.equal((await api(`/api/nfts/${ids[MERANTI]}`)).owner, ADDRESS.bidder);
    assert.deepEqual(await stats(), {
      items: 3, owners: 2, floorWei: String(parseEther('10')), volumeWei: String(parseEther('2')), sales: 2,
    });
    await bidder.goto(`/nfts/${ids[MERANTI]}`);
    await page.getByRole('row', { name: `Owner ${ADDRESS.bidder}` }).waitFor();
    await page.getByRole('row', { name: /^Sale 1 WETH/ }).waitFor();
    await bidder.goto(`/collections/${config.collection}`);
    for (const [label, value] of [['Items', '3'], ['Owners', '2'], ['Floor price', '10 ETH'], ['Volume', '2 ETH'], ['Sales', '2']]) {
      const term = page.getByRole('term').filter({ hasText: new RegExp(`^${label}$`) });
      await term.waitFor();
      assert.equal(await term.evaluate((el) => el.nextElementSibling.textContent), value, label);
    }
    await bidder.goto(`/profile/${ADDRESS.bidder}`);
    await page.getByRole('link', { name: MERANTI }).waitFor();
    assert.equal((await fetch(`${API}/api/activities?nftId=${ids[MERANTI]}&type=cancel`).then((r) => r.json())).total, 1);
  });

  await step('a buyer with an open offer buys the NFT directly: seller and royalty are paid exactly', async () => {
    const { page: buyerPage } = buyer;
    await buyer.goto(`/nfts/${ids[ULIN]}`);
    await buyerPage.getByLabel('Offer (WETH)', { exact: true }).fill('2');
    const wrapped = await measure(stack, async () => {
      await buyer.button('Make offer').click();
      await buyer.sees('Your offer is active.');
    });
    assert.equal(wrapped.eth.buyer, parseEther('-1.075')); // hanya kekurangan dari 0.925 WETH yang dibungkus
    assert.equal(await wethOf(stack, 'buyer'), parseEther('2'));
    [ownOffer] = (await api(`/api/orders?nftId=${ids[ULIN]}&kind=offer&status=active`)).items;
    assert.equal(ownOffer.offerer, ADDRESS.buyer);

    const { eth, weth } = await measure(stack, () => buy(buyer, ids[ULIN]));
    assert.deepEqual(eth, { fee: parseEther('0.25'), creator: parseEther('9.75'), buyer: parseEther('-10'), bidder: 0n });
    assert.deepEqual(weth, NOTHING);
    // Offer lama tertidur, tetapi belum batal: ia hidup lagi begitu NFT dijual
    assert.deepEqual(await orderStatus(stack, ownOffer.orderHash), { cancelled: false, filled: false });
  });

  await step('that offer must be cancelled on the page before relisting, then relisting works', async () => {
    const { tokenId: ulin } = await api(`/api/nfts/${ids[ULIN]}`);
    await fillListing(buyer, ids[ULIN], '12');
    await refused(stack, buyer, 'List for sale', /older offers? .*[Cc]ancel/);
    assert.notEqual(await read(stack, config.collection, 'getApproved', [BigInt(ulin)]), SEAPORT);
    await buyer.button('Cancel old offer').click();
    await buyer.sees('Order cancelled.');
    assert.deepEqual(await orderStatus(stack, ownOffer.orderHash), { cancelled: true, filled: false });
    // Harga yang sudah diisi tetap ada, jadi cukup klik lagi
    await buyer.button('List for sale').click();
    await buyer.sees('Your NFT is listed for sale.');
    const { listing } = await api(`/api/nfts/${ids[ULIN]}`);
    assert.equal(listing.priceWei, String(parseEther('12')));
    assert.deepEqual(await stats(), {
      items: 3, owners: 3, floorWei: String(parseEther('12')), volumeWei: String(parseEther('12')), sales: 3,
    });
  });
};
