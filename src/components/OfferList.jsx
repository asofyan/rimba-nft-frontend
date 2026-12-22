import React from 'react';
import { Link } from 'react-router-dom';
import { Button, Table } from 'react-bootstrap';
import { formatWei, shortAddress } from '../format';

// Offer aktif untuk satu NFT, tertinggi dulu. Tombol terima hanya untuk pemilik NFT.
const OfferList = ({ offers, walletAddress, isOwner, disabled, onAccept }) => {
  if (offers.length === 0) return <p className="text-muted">No offers yet.</p>;

  return (
    <Table size="sm" responsive>
      <thead>
        <tr>
          <th>Offer</th>
          <th>Marketplace fee</th>
          <th>Creator royalty</th>
          <th>{isOwner ? 'You receive' : 'Seller receives'}</th>
          <th>From</th>
          <th>Expires</th>
          {isOwner && <th>Action</th>}
        </tr>
      </thead>
      <tbody>
        {offers.map((offer) => {
          const { orderHash, offerer, priceWei, feeWei, royaltyWei, currency, endTime } = offer;
          const sellerWei = BigInt(priceWei) - BigInt(feeWei) - BigInt(royaltyWei);
          const mine = offerer === walletAddress;
          return (
            <tr key={orderHash}>
              {[priceWei, feeWei, royaltyWei, sellerWei].map((wei, i) => (
                <td key={i}>
                  {formatWei(wei)} {currency}
                </td>
              ))}
              <td>
                {mine ? (
                  'You'
                ) : (
                  <Link to={`/profile/${offerer}`} title={offerer}>
                    {shortAddress(offerer)}
                  </Link>
                )}
              </td>
              <td>{new Date(endTime).toLocaleString()}</td>
              {isOwner && (
                <td>
                  {!mine && (
                    <Button size="sm" disabled={disabled} onClick={() => onAccept(offer)}>
                      Accept
                    </Button>
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
};

export default OfferList;
