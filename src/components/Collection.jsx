import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Container, Spinner } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import { formatWei } from '../format';
import NFTGrid from './NFTGrid';

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const CollectionStats = ({ stats }) => (
  <dl className="d-flex flex-wrap gap-4">
    {[
      ['Items', stats.items],
      ['Owners', stats.owners],
      ['Floor price', stats.floorWei === null ? '-' : `${formatWei(stats.floorWei)} ETH`],
      ['Volume', `${formatWei(stats.volumeWei)} ETH`],
      ['Sales', stats.sales],
    ].map(([label, value]) => (
      <div key={label}>
        <dt className="text-muted fw-normal">{label}</dt>
        <dd className="fs-5 mb-0 text-break">{value}</dd>
      </div>
    ))}
  </dl>
);

const Collection = () => {
  const { address } = useParams();
  const valid = ADDRESS.test(address);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!valid) return undefined;
    let ignore = false;
    setStats(null);
    setError('');
    api
      .get(`/api/collections/${address}`)
      .then((res) => !ignore && setStats(res.data))
      .catch((err) => !ignore && setError(getErrorMessage(err, 'Failed to load collection')));
    return () => {
      ignore = true;
    };
  }, [address, valid]);

  const problem = valid ? error : 'Invalid address';

  return (
    <Container className="mt-4">
      <h2>{(!problem && stats?.name) || 'Collection'}</h2>
      <p className="text-muted text-break">{address}</p>
      {problem && <Alert variant="danger">{problem}</Alert>}
      {!problem && !stats && (
        <div className="text-center">
          <Spinner animation="border" role="status">
            <span className="visually-hidden">Loading…</span>
          </Spinner>
        </div>
      )}
      {!problem && stats && (
        <>
          <CollectionStats stats={stats} />
          {/* GET /api/nfts belum bisa menyaring per kontrak, jadi yang belum di-mint ikut tampil */}
          <p className="text-muted">Includes uploads that are not minted yet.</p>
          <NFTGrid params={{}} />
        </>
      )}
    </Container>
  );
};

export default Collection;
