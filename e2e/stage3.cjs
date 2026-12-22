// Tahap 3: login wallet, upload, mint sendiri, dan indexer yang tahan gangguan.
const assert = require('node:assert/strict');
const {
  ADDRESS, API, api, fillMint, login, mint, ownerOf, read, sendDirect, until, upload,
} = require('./helper.cjs');

exports.run = async (stack, step, note) => {
  const { config, publicClient, testClient } = stack;
  const creator = await stack.openUser('creator');
  const { page } = creator;
  const attributes = [{ trait_type: 'Species', value: 'Meranti' }, { trait_type: 'Umur', value: 10 }];
  let id;
  let nft;

  const supply = async () => (await publicClient.getLogs({ address: config.collection, fromBlock: 0n }))
    .filter((log) => log.topics.length === 4 && /^0x0+$/.test(log.topics[1])).length; // Transfer dari alamat nol

  await step('rejecting the login signature shows a message, no session', async () => {
    await creator.goto('/login');
    creator.wallet.rejectNext = true;
    await creator.button('Sign in with wallet').click();
    await creator.sees('You rejected the request in your wallet.');
    assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
  });

  await step('wallet login opens the dashboard with the proven wallet', async () => {
    await login(creator);
    await creator.sees(ADDRESS.creator);
    const me = await api('/api/me', await page.evaluate(() => localStorage.getItem('token')));
    assert.equal(me.walletAddress, ADDRESS.creator);
    assert.equal(me.role, 'Subscriber');
  });

  await step('upload stores image and metadata', async () => {
    id = await upload(creator, { name: 'Rimba Meranti', attributes });
    nft = await api(`/api/nfts/${id}`);
    assert.equal(nft.minted, false);
    assert.deepEqual(nft.attributes, attributes);
    const metadata = await (await fetch(nft.metadataURL)).json();
    assert.deepEqual(metadata, { name: 'Rimba Meranti', description: 'Pohon Rimba Meranti', image: nft.image, attributes });
    const image = page.getByRole('img', { name: 'Rimba Meranti' });
    await until('image is drawn', () => image.evaluate((el) => el.complete && el.naturalWidth > 0));
  });

  await step('rejecting the mint leaves nothing on chain', async () => {
    await fillMint(creator, id, 5);
    creator.wallet.rejectNext = true;
    await creator.button('Confirm mint').click();
    await creator.sees('You rejected the request in your wallet.');
    assert.equal(await supply(), 0);
  });

  await step('mint at 5% royalty survives a page reload without a second mint', async () => {
    await testClient.setAutomine(false);
    await creator.button('Confirm mint').click();
    await until('mint is in the mempool', async () =>
      (await publicClient.getTransactionCount({ address: ADDRESS.creator, blockTag: 'pending' })) === 1);
    assert.equal(await supply(), 0);
    await until('page stored the hash', () => page.evaluate(() => sessionStorage.length === 1));
    await page.reload();
    const waiting = creator.button('Finishing mint…');
    await waiting.waitFor();
    assert.equal(await waiting.isDisabled(), true);
    assert.equal(await creator.button('Mint').count(), 0);
    await testClient.mine({ blocks: 1 });
    await testClient.setAutomine(true);
    await creator.sees('Minted');
    assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    assert.equal(await supply(), 1);
  });

  await step('chain, API and item page agree on owner, URI and royalty', async () => {
    nft = await api(`/api/nfts/${id}`);
    assert.equal(nft.owner, ADDRESS.creator);
    assert.equal(await ownerOf(stack, nft.tokenId), ADDRESS.creator);
    assert.equal(await read(stack, config.collection, 'tokenURI', [BigInt(nft.tokenId)]), nft.metadataURL);
    assert.deepEqual(await read(stack, config.collection, 'royaltyInfo', [BigInt(nft.tokenId), 10000n]), [ADDRESS.creator, 500n]);
    assert.equal(nft.royaltyBps, 500);
    await page.getByRole('link', { name: ADDRESS.creator }).waitFor();
    await page.getByRole('row', { name: 'Creator royalty 5%' }).waitFor();
    await page.getByRole('row', { name: /^Mint —/ }).waitFor(); // baris riwayat
  });

  await step('collection and profile show the NFT', async () => {
    await page.getByRole('link', { name: config.collection }).click();
    await page.getByRole('heading', { name: 'Rimba Collection' }).waitFor();
    await page.getByRole('link', { name: 'Rimba Meranti' }).waitFor();
    const { items, owners, floorWei, volumeWei, sales } = await api(`/api/collections/${config.collection}`);
    assert.deepEqual({ items, owners, floorWei, volumeWei, sales }, { items: 1, owners: 1, floorWei: null, volumeWei: '0', sales: 0 });
    await creator.goto(`/profile/${ADDRESS.creator}`);
    await page.getByRole('link', { name: 'Rimba Meranti' }).waitFor();
  });

  await step('kill -9 of the server during a transfer: the new owner is right after restart', async () => {
    await testClient.setAutomine(false);
    const hash = await sendDirect(stack, creator, 'transferFrom', [ADDRESS.creator, ADDRESS.buyer, BigInt(nft.tokenId)]);
    await stack.killServer();
    await assert.rejects(fetch(`${API}/api/config`));
    await testClient.mine({ blocks: 1 });
    await testClient.setAutomine(true);
    assert.equal((await publicClient.waitForTransactionReceipt({ hash })).status, 'success');
    assert.equal(await ownerOf(stack, nft.tokenId), ADDRESS.buyer);
    await stack.startServer();
    const since = Date.now();
    await until('API shows the new owner', async () => (await api(`/api/nfts/${id}`)).owner === ADDRESS.buyer);
    note(`owner correct ${Date.now() - since} ms after the server came back`);
    // Riwayat ditulis sesaat setelah pemilik
    await until('transfer is recorded', async () => (await api(`/api/activities?nftId=${id}`)).total === 2);
    const { items } = await api(`/api/activities?nftId=${id}`);
    assert.deepEqual(items.map((a) => a.type), ['transfer', 'mint']);
    await creator.goto(`/nfts/${id}`);
    await page.getByRole('row', { name: `Owner ${ADDRESS.buyer}` }).waitFor();
    await page.getByRole('row', { name: /^Transfer / }).waitFor();
    await creator.goto(`/profile/${ADDRESS.buyer}`);
    await page.getByRole('link', { name: 'Rimba Meranti' }).waitFor();
  });

  await step('chain reset: the NFT returns to "Not minted" and can be minted again', async () => {
    const { collection } = config;
    await stack.resetChain();
    assert.equal((await api('/api/config')).collection, collection);
    await until('API releases the token', async () => !(await api(`/api/nfts/${id}`)).minted);
    // Indexer melepas NFT dulu, baru menghapus riwayat lama
    await until('old history is gone', async () => (await api(`/api/activities?nftId=${id}`)).total === 0);
    await creator.goto(`/nfts/${id}`);
    await creator.sees('Not minted');
    const again = await mint(creator, id, 5);
    assert.equal(await ownerOf(stack, again.tokenId), ADDRESS.creator);
    assert.equal(again.owner, ADDRESS.creator);
  });
};
