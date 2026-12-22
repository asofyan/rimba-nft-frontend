import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Pagination, Spinner, Table } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import { formatWei, shortAddress } from '../format';

const PAGE_SIZE = 10;
const LABELS = { mint: 'Mint', transfer: 'Transfer', sale: 'Sale', cancel: 'Order cancelled' };

const Address = ({ value }) =>
  value && !/^0x0{40}$/.test(value) ? (
    <Link to={`/profile/${value}`} title={value}>
      {shortAddress(value)}
    </Link>
  ) : (
    '—'
  );

const ActivityPages = ({ nftId, address }) => {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    setData(null);
    setError('');
    api
      .get('/api/activities', { params: { nftId, address, page, limit: PAGE_SIZE } })
      .then((res) => !ignore && setData(res.data))
      .catch((err) => !ignore && setError(getErrorMessage(err, 'Failed to load activity')));
    return () => {
      ignore = true;
    };
  }, [nftId, address, page]);

  if (error) return <Alert variant="danger">{error}</Alert>;
  if (!data) {
    return (
      <Spinner animation="border" size="sm" role="status">
        <span className="visually-hidden">Loading activity…</span>
      </Spinner>
    );
  }
  if (data.items.length === 0) return <p className="text-muted">No activity yet.</p>;

  return (
    <>
      <Table size="sm" responsive className="table-stack">
        <thead>
          <tr>
            <th>Event</th>
            {!nftId && <th>Item</th>}
            <th>Price</th>
            <th>From</th>
            <th>To</th>
            <th>Date</th>
            <th>Transaction</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((a) => (
            <tr key={a._id}>
              <td data-label="Event">{LABELS[a.type] ?? a.type}</td>
              {!nftId && <td data-label="Item">{a.nftId ? <Link to={`/nfts/${a.nftId}`}>#{a.tokenId}</Link> : `#${a.tokenId}`}</td>}
              <td data-label="Price">{a.priceWei == null ? '—' : `${formatWei(a.priceWei)} ${a.currency}`}</td>
              <td data-label="From">
                <Address value={a.from} />
              </td>
              <td data-label="To">
                <Address value={a.to} />
              </td>
              <td data-label="Date">{new Date(a.timestamp).toLocaleString()}</td>
              <td data-label="Transaction" title={a.txHash}>{shortAddress(a.txHash)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {data.totalPages > 1 && (
        <Pagination size="sm">
          <Pagination.Prev disabled={page <= 1} onClick={() => setPage(page - 1)} />
          <Pagination.Item active>
            {page} / {data.totalPages}
          </Pagination.Item>
          <Pagination.Next disabled={page >= data.totalPages} onClick={() => setPage(page + 1)} />
        </Pagination>
      )}
    </>
  );
};

// Riwayat on-chain satu NFT atau satu alamat, terbaru dulu.
// `key` mengembalikan halaman ke 1 saat NFT atau alamatnya berganti.
const ActivityList = ({ nftId, address }) => (
  <ActivityPages key={`${nftId}:${address}`} nftId={nftId} address={address} />
);

export default ActivityList;
