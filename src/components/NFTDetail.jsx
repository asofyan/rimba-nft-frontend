import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Container, Alert, Badge, Table } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import ActivityList from './ActivityList';
import NFTActions from './NFTActions';
import NFTImage from './NFTImage';
import TradePanel from './TradePanel';

const NFTDetail = () => {
  const { id } = useParams();
  const [nft, setNft] = useState(null);
  const [error, setError] = useState('');
  const [mintError, setMintError] = useState('');
  const [changes, setChanges] = useState(0); // memuat ulang riwayat setelah transaksi

  useEffect(() => {
    let ignore = false;
    setNft(null);
    setError('');
    api
      .get(`/api/nfts/${id}`)
      .then((res) => !ignore && setNft(res.data))
      .catch((err) => !ignore && setError(getErrorMessage(err, 'Failed to load NFT')));
    return () => {
      ignore = true;
    };
  }, [id]);

  if (error) {
    return (
      <Container className="mt-4">
        <Alert variant="danger">{error}</Alert>
        <Link to="/nfts">Back to gallery</Link>
      </Container>
    );
  }

  if (!nft) {
    return (
      <Container className="mt-4">
        <div className="item" role="status">
          <span className="visually-hidden">Loading…</span>
          <div className="media-frame skeleton" />
          <div>
            <span className="skeleton mb-3" style={{ width: '60%', height: '2.5rem' }} />
            <span className="skeleton mb-3" style={{ width: '90%', height: '1.25rem' }} />
            <span className="skeleton" style={{ height: '16rem' }} />
          </div>
        </div>
      </Container>
    );
  }

  const chainRows = [
    ['Token ID', nft.tokenId],
    ['Contract', nft.contractAddress && <Link to={`/collections/${nft.contractAddress}`}>{nft.contractAddress}</Link>],
    ['Owner', nft.owner && <Link to={`/profile/${nft.owner}`}>{nft.owner}</Link>],
    ['Creator royalty', nft.royaltyBps != null && `${nft.royaltyBps / 100}%`],
    ['Mint transaction', nft.mintTxHash],
  ].filter(([, value]) => value);

  return (
    <Container className="mt-4">
      <div className="item">
        <NFTImage src={nft.image} alt={nft.name} seed={nft._id} />
        <div className="item-main">
          <h2>{nft.name}</h2>
          <Badge bg={nft.minted ? 'success' : 'secondary'}>{nft.minted ? 'Minted' : 'Not minted'}</Badge>
          <p className="text-muted mt-3">{nft.description}</p>
          {mintError && <Alert variant="danger">{mintError}</Alert>}
          <NFTActions
            nft={nft}
            onMinted={(minted) => {
              setMintError('');
              setNft(minted);
            }}
            onError={setMintError}
          />
          <TradePanel
            nft={nft}
            onNftChange={(changed) => {
              setNft(changed);
              setChanges((n) => n + 1);
            }}
          />
        </div>
        <div className="item-details">
          {Array.isArray(nft.attributes) && nft.attributes.length > 0 && (
            <div className="mb-3">
              {nft.attributes.map((attr, i) => (
                <Badge bg="light" text="dark" className="me-1 mb-1 border" key={i}>
                  {attr.trait_type}: {attr.value}
                </Badge>
              ))}
            </div>
          )}
          {chainRows.length > 0 && (
            <Table size="sm">
              <tbody>
                {chainRows.map(([label, value]) => (
                  <tr key={label}>
                    <th className="text-nowrap">{label}</th>
                    <td className="text-break">{value}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p>
            <a href={nft.metadataURL} target="_blank" rel="noreferrer">
              View metadata
            </a>
          </p>
        </div>
      </div>
      {nft.minted && (
        <section className="mt-5">
          <h3>Activity</h3>
          <ActivityList key={changes} nftId={nft._id} />
        </section>
      )}
    </Container>
  );
};

export default NFTDetail;
