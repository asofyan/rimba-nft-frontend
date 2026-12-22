import React from 'react';
import { Row, Col } from 'react-bootstrap';
import NFTCard from './NFTCard';
import PagedList from './PagedList';

const PAGE_SIZE = 12;

// NFT dari GET /api/nfts sesuai `params` (owner, uploadedBy, sort, …), berhalaman.
const NFTGrid = ({ params }) => (
  <PagedList url="/api/nfts" params={params} limit={PAGE_SIZE} errorText="Failed to load NFTs" empty="No NFTs here.">
    {(items) => (
      <Row xs={1} md={2} lg={3} className="g-4">
        {items.map((nft) => (
          <Col key={nft._id}>
            <NFTCard nft={nft} />
          </Col>
        ))}
      </Row>
    )}
  </PagedList>
);

export default NFTGrid;
