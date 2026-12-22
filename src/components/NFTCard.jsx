import React from 'react';
import { Link } from 'react-router-dom';
import { Card } from 'react-bootstrap';
import { formatWei } from '../format';
import NFTImage from './NFTImage';

const MAX_TRAITS = 2; // sisanya ada di halaman item

// Satu NFT di dalam grid. `children` untuk tombol aksi.
const NFTCard = ({ nft, children }) => {
  // Listing kedaluwarsa bisa masih tercatat sampai indexer memeriksanya
  const forSale = nft.listing && new Date(nft.listing.endTime) > new Date();
  const attributes = Array.isArray(nft.attributes) ? nft.attributes.slice(0, MAX_TRAITS) : [];

  return (
    <Card className="nft-card">
      <NFTImage src={nft.image} alt={nft.name} seed={nft._id} />
      <Card.Body>
        <Card.Title as="h3">
          <Link to={`/nfts/${nft._id}`}>{nft.name}</Link>
        </Card.Title>
        <p className="nft-meta">
          <span className={nft.minted ? undefined : 'not-minted'}>{nft.minted ? 'Minted' : 'Not minted'}</span>
          {attributes.map((attr, i) => (
            <span key={i}>
              {attr.trait_type}: {attr.value}
            </span>
          ))}
        </p>
        <div className="nft-price">
          {forSale ? (
            <>
              <span className="visually-hidden">Price:</span>
              <span className="price">{formatWei(nft.listing.priceWei)} ETH</span>
              <span className="view" aria-hidden="true">
                View listing
              </span>
            </>
          ) : (
            <span className="unlisted">Not for sale</span>
          )}
        </div>
        {children && <div className="nft-card-actions">{children}</div>}
      </Card.Body>
    </Card>
  );
};

export default NFTCard;
