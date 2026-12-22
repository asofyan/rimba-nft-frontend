import React, { useState } from 'react';
import { Alert, Card } from 'react-bootstrap';
import { canManage } from '../auth';
import NFTActions from './NFTActions';
import NFTCard from './NFTCard';
import PagedList from './PagedList';

const PAGE_SIZE = 12;

// Kerangka seukuran NFTCard, supaya halaman tidak bergeser saat data datang
export const GridSkeleton = () => (
  <div role="status">
    <span className="visually-hidden">Loading…</span>
    <div className="nft-grid" aria-hidden="true">
      {Array.from({ length: PAGE_SIZE }, (_, i) => (
        <Card className="nft-card" key={i}>
          <div className="media-frame skeleton" />
          <Card.Body>
            <span className="skeleton mb-2" style={{ width: '70%', height: '1.25rem' }} />
            <span className="skeleton mb-3" style={{ width: '90%', height: '1rem' }} />
            <div className="nft-price">
              <span className="skeleton" style={{ width: '45%', height: '1.25rem' }} />
            </div>
          </Card.Body>
        </Card>
      ))}
    </div>
  </div>
);

// NFT dari GET /api/nfts sesuai `params` (owner, uploadedBy, sort, …), berhalaman.
// `actions` menambahkan tombol Mint dan Edit untuk yang berhak.
const NFTGrid = ({ params, actions = false, empty = 'No NFTs here.' }) => {
  const [mintResult, setMintResult] = useState(null);

  return (
    <>
      {mintResult && (
        <Alert variant={mintResult.type} dismissible onClose={() => setMintResult(null)}>
          {mintResult.text}
        </Alert>
      )}
      <PagedList
        url="/api/nfts"
        params={params}
        limit={PAGE_SIZE}
        errorText="Failed to load NFTs"
        empty={empty}
        loading={<GridSkeleton />}
      >
        {(items, setItems) => (
          <div className="nft-grid">
            {items.map((nft) => (
              <NFTCard nft={nft} key={nft._id}>
                {actions && canManage(nft) && (
                  <NFTActions
                    nft={nft}
                    onMinted={(minted) => {
                      setItems((prev) => prev.map((n) => (n._id === minted._id ? minted : n)));
                      setMintResult({ type: 'success', text: `NFT minted! Tx: ${minted.mintTxHash.slice(0, 18)}…` });
                    }}
                    onError={(text) => setMintResult({ type: 'danger', text })}
                  />
                )}
              </NFTCard>
            ))}
          </div>
        )}
      </PagedList>
    </>
  );
};

export default NFTGrid;
