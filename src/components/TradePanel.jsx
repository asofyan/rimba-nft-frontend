import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Form, Spinner, Table } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import { getUser, getWalletAddress } from '../auth';
import { formatWei, parseEth } from '../format';
import { canStillExecute, LIVE, STILL_EXECUTABLE_TEXT } from '../orders';
import { pollUntil } from '../poll';
import { walletErrorMessage } from '../wallet/errors';
import OfferList from './OfferList';
import WalletPicker from './WalletPicker';

const MAX_PRICE = 10n ** 27n; // batas server
const DAY = 24 * 60 * 60;
const DURATIONS = [1, 3, 7, 30, 90, 180];

// Order lama yang harus dibatalkan dulu, dan jenisnya
const BLOCKED_BY = { LISTING_MUST_BE_CANCELLED: 'listing', OFFER_MUST_BE_CANCELLED: 'offer' };

// Data di layar sudah usang: user harus memuat ulang sebelum bertransaksi lagi.
const STALE_CODES = ['ORDER_CHANGED', 'ORDER_UNAVAILABLE', 'ORDER_EXISTS', 'TX_REVERTED'];

const REASONS = {
  NOT_OWNER: 'You no longer own this NFT.',
  NOT_APPROVED: 'The marketplace approval was removed or is too low.',
  TOKEN_MISSING: 'The token was not found on chain.',
  ALREADY_OWNER: 'You already own this NFT.',
  INSUFFICIENT_WETH: 'Your WETH balance is too low.',
  RECHECKING: 'Being re-checked on chain. This usually takes a few seconds.',
  SIGNATURE_INVALID: 'The wallet no longer accepts this signature.',
};

const share = (wei, bps) => (wei * BigInt(bps)) / 10000n; // dibulatkan ke bawah, sama dengan kontrak

const Breakdown = ({ label, priceWei, feeWei, royaltyWei, currency, feeBps, royaltyBps, sellerLabel, className }) => (
  <Table size="sm" aria-label={label} className={`breakdown ${className ?? ''}`}>
    <tbody>
      {[
        ['Price', priceWei],
        [`Marketplace fee${feeBps == null ? '' : ` (${feeBps / 100}%)`}`, feeWei],
        [`Creator royalty${royaltyBps == null ? '' : ` (${royaltyBps / 100}%)`}`, royaltyWei],
        [sellerLabel, BigInt(priceWei) - BigInt(feeWei) - BigInt(royaltyWei)],
      ].map(([name, wei]) => (
        <tr key={name}>
          <th>{name}</th>
          <td>
            {formatWei(wei)} {currency}
          </td>
        </tr>
      ))}
    </tbody>
  </Table>
);

const OrderForm = ({ kind, nft, feeBps, disabled, onSubmit }) => {
  const [price, setPrice] = useState('');
  const [duration, setDuration] = useState(7 * DAY);
  const listing = kind === 'listing';
  const currency = listing ? 'ETH' : 'WETH';
  const parsed = parseEth(price);
  const priceWei = parsed !== null && parsed > 0n && parsed <= MAX_PRICE ? parsed : null;
  // Nilai yang tampil di rincian juga yang diperiksa sebelum tanda tangan
  const terms = priceWei !== null && {
    priceWei,
    feeWei: share(priceWei, feeBps),
    royaltyWei: share(priceWei, nft.royaltyBps ?? 0),
  };

  if (nft.royaltyBps == null) {
    return <p className="text-muted">The creator royalty is not available yet. Reload the page in a moment.</p>;
  }

  const handleSubmit = (e) => {
    e.preventDefault();
    if (disabled || priceWei === null) return;
    onSubmit({ ...terms, durationSeconds: duration });
  };

  return (
    <Form onSubmit={handleSubmit} className="mb-3" noValidate>
      <fieldset disabled={disabled}>
        <Form.Group controlId={`${kind}Price`} className="mb-2">
          <Form.Label>{listing ? 'Price (ETH)' : 'Offer (WETH)'}</Form.Label>
          <Form.Control
            inputMode="decimal"
            autoComplete="off"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            isInvalid={price !== '' && priceWei === null}
          />
          <Form.Control.Feedback type="invalid">
            Enter a price above 0, such as 0.5, with up to 18 decimals.
          </Form.Control.Feedback>
        </Form.Group>
        <Form.Group controlId={`${kind}Duration`} className="mb-2">
          <Form.Label>Duration</Form.Label>
          <Form.Select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
            {DURATIONS.map((days) => (
              <option key={days} value={days * DAY}>
                {days === 1 ? '1 day' : `${days} days`}
              </option>
            ))}
          </Form.Select>
        </Form.Group>
        {terms && (
          <Breakdown
            label={listing ? 'New listing breakdown' : 'New offer breakdown'}
            {...terms}
            currency={currency}
            feeBps={feeBps}
            royaltyBps={nft.royaltyBps}
            sellerLabel={listing ? 'You receive' : 'Seller receives'}
          />
        )}
        <Form.Text as="p" muted>
          {listing
            ? 'Your wallet may ask twice: approve this NFT, then sign the listing.'
            : 'Offers use WETH. Your wallet may ask up to three times: wrap ETH, approve WETH, then sign the offer.'}
        </Form.Text>
        <Button type="submit" className="w-100" disabled={disabled || priceWei === null}>
          {listing ? 'List for sale' : 'Make offer'}
        </Button>
      </fieldset>
    </Form>
  );
};

const OwnOrder = ({ order, disabled, onCancel }) => (
  <div className="border rounded p-3 mb-3">
    <p className="mb-1">
      Your {order.kind}: {formatWei(order.priceWei)} {order.currency}, expires {new Date(order.endTime).toLocaleString()}
    </p>
    {order.status === 'inactive' && (
      <Alert variant="warning" className="mb-2">
        This {order.kind} is inactive. {REASONS[order.reason]} Your signature is still valid, so it can become active
        again at the same price. Cancel it if you no longer want it.
      </Alert>
    )}
    {order.status === 'cancelled' && (
      <Alert variant="warning" className="mb-2">
        {STILL_EXECUTABLE_TEXT}
      </Alert>
    )}
    <Button variant="outline-danger" size="sm" disabled={disabled} onClick={() => onCancel(order.orderHash)}>
      Cancel {order.kind}
    </Button>
  </div>
);

async function loadOrders(nft, walletAddress) {
  const orders = async (params) =>
    (await api.get('/api/orders', { params: { nftId: nft._id, limit: 50, ...params } })).data.items;
  const [config, listing, offers, ...own] = await Promise.all([
    api.get('/api/config'),
    nft.listing && api.get(`/api/orders/${nft.listing.orderHash}`), // status disegarkan dari chain
    orders({ kind: 'offer', status: 'active' }),
    ...(walletAddress ? [...LIVE, 'cancelled'].map((status) => orders({ offerer: walletAddress, status })) : []),
  ]);
  return { feeBps: config.data.feeBps, listing: listing?.data.order ?? null, offers, own: own.flat().filter(canStillExecute) };
}

// Jual, beli, tawar, terima, dan batal untuk satu NFT yang sudah di-mint.
const TradePanel = ({ nft, onNftChange }) => {
  const walletAddress = getWalletAddress();
  const tradeable = nft.minted && nft.tokenId != null;
  const [version, setVersion] = useState(0);
  const [data, setData] = useState(null);
  const [tx, setTx] = useState(null); // { text, action? } selama transaksi berjalan
  const [notice, setNotice] = useState(null); // { variant, text, stale? }
  const [blockers, setBlockers] = useState([]); // [{ kind, orderHash }] yang harus dibatalkan sebelum mengulang
  const running = useRef(null); // AbortController; juga menahan klik kedua sebelum render

  const key = [nft._id, nft.owner, nft.listing?.orderHash, walletAddress, version].join(':');

  useEffect(() => {
    if (!tradeable) return undefined;
    let ignore = false;
    loadOrders(nft, walletAddress)
      .then((loaded) => !ignore && setData({ key, ...loaded }))
      .catch((err) => !ignore && setData({ key, error: getErrorMessage(err, 'Failed to load orders') }));
    return () => {
      ignore = true;
    };
    // key mewakili semua nilai yang dipakai
  }, [key, tradeable]);

  useEffect(() => () => running.current?.abort(), []);

  if (!tradeable) return null;

  const getNft = async () => (await api.get(`/api/nfts/${nft._id}`)).data;

  const begin = (text) => {
    running.current?.abort();
    running.current = new AbortController();
    setNotice(null);
    setTx({ text });
    return running.current.signal;
  };

  const end = (nextNotice, fresh) => {
    running.current = null;
    if (fresh) {
      onNftChange(fresh);
      setVersion((v) => v + 1);
    }
    setTx(null);
    setNotice(nextNotice);
  };

  const reload = async () => {
    const signal = begin('Refreshing…');
    try {
      const fresh = await getNft();
      if (!signal.aborted) end(null, fresh);
    } catch (err) {
      if (!signal.aborted) end({ variant: 'danger', text: getErrorMessage(err, 'Failed to reload'), stale: true });
    }
  };

  /**
   * Jalankan satu transaksi. `settled` mengembalikan NFT terbaru setelah server mencatat hasilnya, dan
   * `describe` membuat pesan akhirnya. Panel terkunci sampai itu terjadi, atau sampai user memastikan sendiri.
   */
  const run = async ({ action, settled, describe, creates = false }) => {
    if (running.current) return;
    const signal = begin('Continue in your wallet…');
    let pending = false;
    try {
      await action(await import('../wallet/trade'));
    } catch (err) {
      if (signal.aborted) return;
      if (err.code !== 'TX_PENDING') {
        const stale = STALE_CODES.includes(err.response?.data?.code ?? err.code);
        const kind = BLOCKED_BY[err.code];
        if (kind) setBlockers(err.orderHashes.map((orderHash) => ({ kind, orderHash })));
        end({ variant: 'danger', text: walletErrorMessage(err, 'Transaction failed'), stale });
        return;
      }
      pending = true;
      setTx({
        text: `Your transaction is still processing. ${
          creates ? 'The order was not created yet. Wait for it to finish, then submit again.' : 'Do not submit it again.'
        } Check its status in your wallet. Transaction: ${err.hash}`,
        action: 'It has finished, continue',
      });
      if (creates) return; // yang tertunda baru approval atau WETH, jadi tidak ada order untuk ditunggu
    }
    if (signal.aborted) return;
    if (!pending) setTx({ text: 'Transaction confirmed. Waiting for the site to update…' });
    const fresh = await pollUntil(settled, { signal });
    if (signal.aborted) return;
    if (fresh) end(describe(fresh), fresh);
    else if (!pending) {
      setTx({ text: 'Your transaction is confirmed, but the site has not updated yet. Do not submit it again.', action: 'Refresh' });
    }
  };

  // Riwayat ditulis indexer setelah pemilik diperbarui, jadi ketiganya sudah cocok dengan chain.
  const orderSettled = (orderHash, history = { nftId: nft._id }) => async () => {
    const [order, activities] = await Promise.all([
      api.get(`/api/orders/${orderHash}`),
      api.get('/api/activities', { params: { ...history, limit: 50 } }),
    ]);
    if (LIVE.includes(order.data.order.status)) return null;
    if (!activities.data.items.some((a) => a.orderHash === orderHash)) return null;
    const fresh = await getNft();
    return fresh.listing?.orderHash === orderHash ? null : fresh;
  };

  const success = (text) => ({ variant: 'success', text });

  const create = (kind, terms) => {
    setBlockers([]);
    return run({
      action: ({ createOrder }) => createOrder({ kind, nft, ...terms, walletAddress }),
      settled: getNft,
      describe: () => success(kind === 'listing' ? 'Your NFT is listed for sale.' : 'Your offer is active.'),
      creates: true,
    });
  };

  const fulfill = (order) => {
    const { kind, orderHash, priceWei, feeWei, royaltyWei, offerer } = order;
    const expected = {
      kind,
      tokenId: nft.tokenId,
      priceWei,
      feeWei,
      royaltyWei,
      offerer: kind === 'listing' ? nft.owner : offerer,
    };
    const buyer = kind === 'listing' ? walletAddress : offerer;
    setBlockers([]);
    return run({
      action: ({ fulfillOrder }) => fulfillOrder({ orderHash, expected, walletAddress }),
      settled: orderSettled(orderHash),
      describe: (fresh) =>
        fresh.owner === buyer
          ? success(kind === 'listing' ? 'You bought this NFT.' : 'Offer accepted.')
          : { variant: 'warning', text: `This ${kind} is no longer available. Check your transaction in your wallet.` },
    });
  };

  // Order lama bisa untuk NFT lain, jadi riwayatnya dicari lewat wallet
  const cancel = (orderHash) =>
    run({
      action: ({ cancelOrder }) => cancelOrder({ orderHash, walletAddress }),
      settled: orderSettled(orderHash, { address: walletAddress, type: 'cancel' }),
      describe: () => {
        setBlockers((prev) => prev.filter((b) => b.orderHash !== orderHash));
        return success('Order cancelled.');
      },
    });

  const isOwner = walletAddress !== null && nft.owner === walletAddress;
  const disabled = tx !== null || data?.key !== key || Boolean(notice?.stale);

  const renderOrders = () => {
    if (!data) {
      return (
        <Spinner animation="border" size="sm" role="status">
          <span className="visually-hidden">Loading orders…</span>
        </Spinner>
      );
    }
    if (data.error) {
      return (
        <Alert variant="danger">
          <p>{data.error}</p>
          <Button variant="outline-danger" size="sm" onClick={reload} disabled={tx !== null}>
            Try again
          </Button>
        </Alert>
      );
    }
    const listing = data.listing?.orderHash === nft.listing?.orderHash ? data.listing : null;
    const hasOwn = (kind) => data.own.some((order) => order.kind === kind && LIVE.includes(order.status));
    const newKind = isOwner ? 'listing' : 'offer';
    return (
      <>
        {!listing && <p>Not for sale.</p>}
        {listing && listing.status !== 'active' && <p>The current listing cannot be bought right now.</p>}
        {listing?.status === 'active' && (
          <>
            <Breakdown
              label="Listing price breakdown"
              className="breakdown-lg"
              priceWei={listing.priceWei}
              feeWei={listing.feeWei}
              royaltyWei={listing.royaltyWei}
              currency={listing.currency}
              sellerLabel="Seller receives"
            />
            {walletAddress && !isOwner && (
              <Button size="lg" className="w-100 mb-3" disabled={disabled} onClick={() => fulfill(listing)}>
                Buy now
              </Button>
            )}
          </>
        )}
        {!getUser() && (
          <p>
            <Link to="/login">Log in</Link> to buy, sell or make an offer.
          </p>
        )}
        {getUser() && !walletAddress && (
          <p>
            <Link to="/dashboard">Link a wallet</Link> to buy, sell or make an offer.
          </p>
        )}
        {data.own.map((order) => (
          <OwnOrder key={order.orderHash} order={order} disabled={disabled} onCancel={cancel} />
        ))}
        {walletAddress && !hasOwn(newKind) && (
          <OrderForm
            key={newKind}
            kind={newKind}
            nft={nft}
            feeBps={data.feeBps}
            disabled={disabled}
            onSubmit={(terms) => create(newKind, terms)}
          />
        )}
        <h4 className="mt-4">Offers</h4>
        <OfferList
          offers={data.offers}
          walletAddress={walletAddress}
          isOwner={isOwner}
          disabled={disabled}
          onAccept={fulfill}
        />
      </>
    );
  };

  return (
    <section className="panel mt-4">
      <h3>Trade</h3>
      {walletAddress && <WalletPicker />}
      {tx && (
        <Alert variant="info">
          <p className="mb-0 text-break">{tx.text}</p>
          {tx.action && (
            <Button className="mt-2" variant="outline-primary" size="sm" onClick={reload}>
              {tx.action}
            </Button>
          )}
        </Alert>
      )}
      {notice && (
        <Alert variant={notice.variant}>
          <p className="mb-0 text-break">{notice.text}</p>
          {notice.stale && (
            <Button className="mt-2" variant="outline-danger" size="sm" onClick={reload}>
              Reload
            </Button>
          )}
        </Alert>
      )}
      {blockers.length > 0 && (
        <Alert variant="warning">
          <p>Cancel these on chain, then try again:</p>
          {blockers.map(({ kind, orderHash }, i) => (
            <Button
              key={orderHash}
              className="me-2"
              variant="outline-danger"
              size="sm"
              title={orderHash}
              disabled={disabled}
              onClick={() => cancel(orderHash)}
            >
              Cancel old {kind}
              {blockers.length > 1 && ` ${i + 1}`}
            </Button>
          ))}
        </Alert>
      )}
      {renderOrders()}
    </section>
  );
};

export default TradePanel;
