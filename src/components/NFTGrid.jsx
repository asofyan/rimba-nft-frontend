import React, { useState } from 'react';
import { Alert, Row, Col } from 'react-bootstrap';
import NFTActions from './NFTActions';
import NFTCard from './NFTCard';
import PagedList from './PagedList';

const PAGE_SIZE = 12;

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
      <PagedList url="/api/nfts" params={params} limit={PAGE_SIZE} errorText="Failed to load NFTs" empty={empty}>
        {(items, setItems) => (
          <Row xs={1} md={2} lg={3} className="g-4">
            {items.map((nft) => (
              <Col key={nft._id}>
                <NFTCard nft={nft}>
                  {actions && (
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
              </Col>
            ))}
          </Row>
        )}
      </PagedList>
    </>
  );
};

export default NFTGrid;
