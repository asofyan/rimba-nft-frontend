import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Container, Row, Col, Card, Button, Alert, Spinner } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import { getUser, getWalletAddress, canSell } from '../auth';
import WalletLink from './WalletLink';

const Dashboard = () => {
  const user = getUser();
  const walletAddress = getWalletAddress();
  const navigate = useNavigate();
  const [balance, setBalance] = useState(null);
  const [error, setError] = useState('');

  // Dimuat ulang setelah wallet ditautkan, karena alamat saldo ikut berubah
  useEffect(() => {
    setError('');
    api
      .get('/api/wallet/balance')
      .then((res) => setBalance(res.data))
      .catch((err) => setError(getErrorMessage(err, 'Failed to load wallet balance')));
  }, [walletAddress]);

  // Navigasi ulang membuat navbar dan halaman ini membaca token baru
  const handleLinked = () => navigate('/dashboard', { replace: true });

  return (
    <Container className="mt-4">
      <h2>Welcome, {user?.username || 'user'}</h2>
      <p className="text-muted">
        Role: <strong>{user?.role}</strong>
      </p>

      {error && <Alert variant="warning">{error}</Alert>}

      <Row className="mt-1 g-3">
        <Col md={6} lg={4}>
          <Card className="h-100">
            <Card.Body>
              <Card.Title>Wallet</Card.Title>
              {balance ? (
                <>
                  <Card.Text className="text-truncate mb-1" title={balance.address}>
                    <small className="text-muted address">{balance.address}</small>
                  </Card.Text>
                  <Card.Text className="price fs-3 mb-0">
                    {Number(balance.balance).toFixed(4)} ETH
                  </Card.Text>
                </>
              ) : (
                !error && (
                  <Spinner animation="border" size="sm" role="status">
                    <span className="visually-hidden">Loading…</span>
                  </Spinner>
                )
              )}
            </Card.Body>
          </Card>
        </Col>

        {!walletAddress && (
          <Col md={6} lg={4}>
            <WalletLink onLinked={handleLinked} />
          </Col>
        )}

        <Col md={6} lg={4}>
          <Card className="h-100">
            <Card.Body>
              <Card.Title>NFT collection</Card.Title>
              <Card.Text>Browse all uploaded Rimba NFTs and their mint status.</Card.Text>
              <Button as={Link} to="/nfts" variant="primary">
                Open Gallery
              </Button>
            </Card.Body>
          </Card>
        </Col>

        {canSell() && (
          <Col md={6} lg={4}>
            <Card className="h-100">
              <Card.Body>
                <Card.Title>Upload</Card.Title>
                <Card.Text>Add a new NFT asset and mint it on-chain.</Card.Text>
                <Button as={Link} to="/nfts/new" variant="primary">
                  Upload NFT
                </Button>
              </Card.Body>
            </Card>
          </Col>
        )}
      </Row>
    </Container>
  );
};

export default Dashboard;
