import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Button, Table } from 'react-bootstrap';
import { getWalletAddress } from '../auth';
import { formatWei } from '../format';
import { canStillExecute, STILL_EXECUTABLE_TEXT } from '../orders';
import { walletErrorMessage } from '../wallet/errors';
import PagedList from './PagedList';
import WalletPicker from './WalletPicker';

const PAGE_SIZE = 20;

const STATUSES = {
  active: { label: 'Active', bg: 'success' },
  inactive: { label: 'Inactive', bg: 'warning', text: 'dark' },
  filled: { label: 'Filled', bg: 'primary' },
  cancelled: { label: 'Cancelled', bg: 'secondary' },
  expired: { label: 'Expired', bg: 'secondary' },
};

const REASONS = {
  NOT_OWNER: 'This wallet no longer owns the NFT.',
  NOT_APPROVED: 'The marketplace is not approved to move this item.',
  TOKEN_MISSING: 'The token does not exist.',
  ALREADY_OWNER: 'This wallet already owns the NFT.',
  INSUFFICIENT_WETH: 'Not enough WETH in the wallet.',
  RECHECKING: 'Being re-checked on chain. This usually takes a few seconds.',
  SIGNATURE_INVALID: 'The wallet no longer accepts this signature.',
};

const ListSkeleton = () => (
  <div role="status">
    <span className="visually-hidden">Loading…</span>
    {Array.from({ length: 4 }, (_, i) => (
      <span className="skeleton mb-2" style={{ height: '3rem' }} key={i} />
    ))}
  </div>
);

// Listing atau offer milik satu wallet. Tombol batal hanya untuk pemilik wallet itu.
const OrderList = ({ kind, offerer }) => {
  const walletAddress = getWalletAddress();
  const own = walletAddress?.toLowerCase() === offerer.toLowerCase();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  // Transaksi batal sudah masuk blok; status di API menyusul lewat indexer
  const [cancelled, setCancelled] = useState([]);

  const handleCancel = async (orderHash) => {
    setBusy(orderHash);
    setError('');
    try {
      const { cancelOrder } = await import('../wallet/trade');
      await cancelOrder({ orderHash, walletAddress });
      setCancelled((prev) => [...prev, orderHash]);
    } catch (err) {
      setError(walletErrorMessage(err, 'Failed to cancel order'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {own && <WalletPicker />}
      {error && (
        <Alert variant="danger" className="text-break" dismissible onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      <PagedList
        url="/api/orders"
        params={{ kind, offerer }}
        limit={PAGE_SIZE}
        errorText={`Failed to load ${kind}s`}
        empty={`No ${kind}s.`}
        loading={<ListSkeleton />}
      >
        {(orders) => (
          <Table responsive className="table-stack align-middle">
            <thead>
              <tr>
                <th>Item</th>
                <th>Price</th>
                <th>Status</th>
                <th>Expires</th>
                {own && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const status = cancelled.includes(order.orderHash) ? 'cancelled' : order.status;
                const canCancel = !cancelled.includes(order.orderHash) && canStillExecute(order);
                const { label, ...badge } = STATUSES[status];
                return (
                  <tr key={order.orderHash}>
                    <td data-label="Item">
                      <div>
                        <Link to={`/nfts/${order.nftId}`}>{order.nftName || `Token #${order.tokenId}`}</Link>
                        {order.nftName && <span className="text-muted small"> #{order.tokenId}</span>}
                      </div>
                    </td>
                    <td data-label="Price" className="price order-price">
                      {formatWei(order.priceWei)} {order.currency}
                    </td>
                    <td data-label="Status">
                      <div>
                        <Badge {...badge}>{label}</Badge>
                        {status === 'inactive' && (
                          <div className="small text-muted mt-1">
                            <div>{REASONS[order.reason] ?? order.reason}</div>
                            <div>The signature is still valid, so this order can become active again until it is cancelled.</div>
                          </div>
                        )}
                        {own && canCancel && status === 'cancelled' && (
                          <div className="small text-muted mt-1">{STILL_EXECUTABLE_TEXT}</div>
                        )}
                      </div>
                    </td>
                    <td data-label="Expires">{new Date(order.endTime).toLocaleString()}</td>
                    {own && (
                      <td>
                        {canCancel && (
                          <Button
                            variant="outline-danger"
                            size="sm"
                            disabled={busy !== null}
                            onClick={() => handleCancel(order.orderHash)}
                          >
                            {busy === order.orderHash ? 'Cancelling…' : 'Cancel'}{' '}
                            <span className="visually-hidden">{order.nftName || `token #${order.tokenId}`}</span>
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </PagedList>
    </>
  );
};

export default OrderList;
