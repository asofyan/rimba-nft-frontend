import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import { canManage } from '../auth';

// Tombol Mint dan Edit; hanya tampil untuk uploader atau SuperAdmin.
const NFTActions = ({ nft, onMinted, onError }) => {
  const [minting, setMinting] = useState(false);
  if (!canManage(nft)) return null;

  const handleMint = async () => {
    setMinting(true);
    try {
      const res = await api.post(`/api/nfts/${nft._id}/mint`);
      onMinted(res.data.nftRecord);
    } catch (err) {
      onError(getErrorMessage(err, 'Minting failed'));
    } finally {
      setMinting(false);
    }
  };

  return (
    <div className="d-flex gap-2 mt-auto">
      {!nft.minted && (
        <Button variant="primary" size="sm" onClick={handleMint} disabled={minting}>
          {minting ? 'Minting…' : 'Mint'}
        </Button>
      )}
      <Button as={Link} to={`/nfts/${nft._id}/edit`} variant="outline-secondary" size="sm">
        Edit
      </Button>
    </div>
  );
};

export default NFTActions;
