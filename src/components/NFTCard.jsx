import React from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card } from 'react-bootstrap';
import { formatWei } from '../format';

// Satu NFT di dalam grid. `children` untuk tombol aksi.
const NFTCard = ({ nft, children }) => {
  // Listing kedaluwarsa bisa masih tercatat sampai indexer memeriksanya
  const forSale = nft.listing && new Date(nft.listing.endTime) > new Date();

  return (
    <Card className="h-100">
      {nft.image && (
        <Card.Img variant="top" src={nft.image} alt={nft.name} style={{ height: 200, objectFit: 'cover' }} />
      )}
      <Card.Body className="d-flex flex-column">
        <div className="d-flex justify-content-between align-items-start">
          <Card.Title>
            <Link to={`/nfts/${nft._id}`}>{nft.name}</Link>
          </Card.Title>
          <Badge bg={nft.minted ? 'success' : 'secondary'}>{nft.minted ? 'Minted' : 'Not minted'}</Badge>
        </div>
        <Card.Text className="text-muted flex-grow-1">{nft.description}</Card.Text>
        {forSale && (
          <Card.Text className="mb-2">
            <strong>Price:</strong> <span>{formatWei(nft.listing.priceWei)} ETH</span>
          </Card.Text>
        )}
        {Array.isArray(nft.attributes) && nft.attributes.length > 0 && (
          <div className="mb-3">
            {nft.attributes.map((attr, i) => (
              <Badge bg="light" text="dark" className="me-1 mb-1 border" key={i}>
                {attr.trait_type}: {attr.value}
              </Badge>
            ))}
          </div>
        )}
        {children}
      </Card.Body>
    </Card>
  );
};

export default NFTCard;
