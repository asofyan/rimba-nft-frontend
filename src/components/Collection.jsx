import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Container } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import { formatWei } from '../format';
import IdentityHeader from './IdentityHeader';
import NFTGrid, { GridSkeleton } from './NFTGrid';

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const MINTED = { minted: 'true' }; // yang belum di-mint belum masuk koleksi mana pun

// Tanpa `stats`, nilainya berupa kerangka supaya kepala halaman tidak berubah tinggi
const CollectionStats = ({ stats }) => (
  <dl className="stat-list" aria-hidden={!stats}>
    {[
      ['Items', stats?.items],
      ['Owners', stats?.owners],
      ['Floor price', stats && (stats.floorWei === null ? '-' : `${formatWei(stats.floorWei)} ETH`)],
      ['Volume', stats && `${formatWei(stats.volumeWei)} ETH`],
      ['Sales', stats?.sales],
    ].map(([label, value]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{stats ? value : <span className="skeleton" style={{ width: '4rem', height: '1.3em' }} />}</dd>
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
    <>
      <IdentityHeader address={address} title={(!problem && stats?.name) || 'Collection'}>
        {!problem && <CollectionStats stats={stats} />}
      </IdentityHeader>
      <Container className="mt-4">
        {problem && <Alert variant="danger">{problem}</Alert>}
        {!problem && (stats ? <NFTGrid params={MINTED} /> : <GridSkeleton />)}
      </Container>
    </>
  );
};

export default Collection;
