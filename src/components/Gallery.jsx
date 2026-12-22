import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Container, Row, Col, Card, Button, Alert, Spinner, Badge, Form, Pagination } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import { canSell, getUser } from '../auth';
import NFTActions from './NFTActions';

const PAGE_SIZE = 12;

// Galeri publik. Dengan prop `mine`, hanya NFT yang di-upload user yang login.
// Halaman dan urutan disimpan di URL supaya tombol Back dan tautan tetap benar.
const Gallery = ({ mine = false }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const pageParam = Number(searchParams.get('page'));
  const page = Number.isSafeInteger(pageParam) && pageParam > 0 ? pageParam : 1;
  const sort = searchParams.get('sort') || 'newest';
  const uploadedBy = mine ? getUser()?.id : undefined;

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [mintResult, setMintResult] = useState(null);

  useEffect(() => {
    let ignore = false; // abaikan jawaban lama bila halaman sudah berganti
    setData(null); // jangan tampilkan item lama di bawah nomor halaman baru
    setError('');
    api
      .get('/api/nfts', { params: { page, limit: PAGE_SIZE, sort, uploadedBy } })
      .then((res) => {
        if (ignore) return;
        const lastPage = Math.max(res.data.totalPages, 1);
        if (page > lastPage) setSearchParams({ sort, page: lastPage }, { replace: true });
        else setData(res.data);
      })
      .catch((err) => !ignore && setError(getErrorMessage(err, 'Failed to load NFTs')));
    return () => {
      ignore = true;
    };
    // setSearchParams berganti setiap URL berubah; sengaja tidak dijadikan dependency
  }, [page, sort, uploadedBy]);

  const handleMinted = (nft) => {
    // prev null bila halaman lain sedang dimuat saat mint selesai
    setData((prev) => prev && { ...prev, items: prev.items.map((n) => (n._id === nft._id ? nft : n)) });
    setMintResult({ type: 'success', text: `NFT minted! Tx: ${nft.mintTxHash.slice(0, 18)}…` });
  };

  if (error) {
    return (
      <Container className="mt-4">
        <Alert variant="danger">{error}</Alert>
      </Container>
    );
  }

  if (!data) {
    return (
      <Container className="mt-4 text-center">
        <Spinner animation="border" role="status">
          <span className="visually-hidden">Loading…</span>
        </Spinner>
      </Container>
    );
  }

  return (
    <Container className="mt-4">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h2>{mine ? 'My NFTs' : 'NFT Gallery'}</h2>
        <div className="d-flex gap-2">
          <Form.Select
            aria-label="Sort"
            value={sort}
            onChange={(e) => setSearchParams({ sort: e.target.value })}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </Form.Select>
          {canSell() && (
            <Button as={Link} to="/nfts/new" variant="success" className="text-nowrap">
              + Upload NFT
            </Button>
          )}
        </div>
      </div>

      {mintResult && (
        <Alert variant={mintResult.type} dismissible onClose={() => setMintResult(null)}>
          {mintResult.text}
        </Alert>
      )}

      {data.items.length === 0 ? (
        <Alert variant="info">
          No NFTs here.{canSell() && ' Upload your first asset to get started!'}
        </Alert>
      ) : (
        <Row xs={1} md={2} lg={3} className="g-4">
          {data.items.map((nft) => (
            <Col key={nft._id}>
              <Card className="h-100">
                {nft.image && (
                  <Card.Img
                    variant="top"
                    src={nft.image}
                    alt={nft.name}
                    style={{ height: 200, objectFit: 'cover' }}
                  />
                )}
                <Card.Body className="d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-start">
                    <Card.Title>
                      <Link to={`/nfts/${nft._id}`}>{nft.name}</Link>
                    </Card.Title>
                    <Badge bg={nft.minted ? 'success' : 'secondary'}>
                      {nft.minted ? 'Minted' : 'Not minted'}
                    </Badge>
                  </div>
                  <Card.Text className="text-muted flex-grow-1">{nft.description}</Card.Text>
                  {nft.bidPrice != null && (
                    <Card.Text className="mb-2">
                      <strong>Bid price:</strong> {nft.bidPrice} ETH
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

                  <NFTActions
                    nft={nft}
                    onMinted={handleMinted}
                    onError={(text) => setMintResult({ type: 'danger', text })}
                  />
                </Card.Body>
              </Card>
            </Col>
          ))}
        </Row>
      )}

      {data.totalPages > 1 && (
        <Pagination className="mt-4 justify-content-center">
          <Pagination.Prev
            disabled={page <= 1}
            onClick={() => setSearchParams({ sort, page: page - 1 })}
          />
          <Pagination.Item active>
            {page} / {data.totalPages}
          </Pagination.Item>
          <Pagination.Next
            disabled={page >= data.totalPages}
            onClick={() => setSearchParams({ sort, page: page + 1 })}
          />
        </Pagination>
      )}
    </Container>
  );
};

export default Gallery;
