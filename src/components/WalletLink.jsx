import React, { useState } from 'react';
import { Alert, Button, Card } from 'react-bootstrap';
import { getWalletAddress } from '../auth';
import { walletErrorMessage } from '../wallet/errors';
import WalletPicker from './WalletPicker';

// Tautkan wallet ke akun yang sedang login; tidak tampil bila akun sudah punya wallet.
// `onLinked` dipanggil setelah token baru (berisi walletAddress) tersimpan.
const WalletLink = ({ onLinked }) => {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (getWalletAddress()) return null;

  const handleLink = async () => {
    setError('');
    setLoading(true);
    try {
      const { signIn } = await import('../wallet/wallet');
      await signIn({ link: true });
      onLinked();
    } catch (err) {
      setError(walletErrorMessage(err, 'Failed to link wallet'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="mb-3">
      <Card.Body>
        <Card.Title>🔗 Link a wallet</Card.Title>
        <Card.Text>
          Link your wallet to mint and trade NFTs, and to sign in without a password. A linked wallet cannot be changed.
        </Card.Text>
        {error && <Alert variant="danger">{error}</Alert>}
        <WalletPicker />
        <Button variant="primary" onClick={handleLink} disabled={loading}>
          {loading ? 'Check your wallet…' : 'Link wallet'}
        </Button>
      </Card.Body>
    </Card>
  );
};

export default WalletLink;
