import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Container, Row, Col, Alert, Spinner, Badge, Table } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import NFTActions from './NFTActions';

const NFTDetail = () => {
  const { id } = useParams();
  const [nft, setNft] = useState(null);
  const [error, setError] = useState('');
  const [mintError, setMintError] = useState('');

  useEffect(() => {
    let ignore = false;
    setNft(null);
    setError('');
    api
      .get(`/api/nfts/${id}`)
      .then((res) => !ignore && setNft(res.data))
      .catch((err) => !ignore && setError(getErrorMessage(err, 'Failed to load NFT')));
    return () => {
      ignore = true;
    };
  }, [id]);

  if (error) {
    return (
      <Container className="mt-4">
        <Alert variant="danger">{error}</Alert>
        <Link to="/nfts">Back to gallery</Link>
      </Container>
    );
  }

  if (!nft) {
    return (
      <Container className="mt-4 text-center">
        <Spinner animation="border" role="status">
          <span className="visually-hidden">Loading…</span>
        </Spinner>
      </Container>
    );
  }

  const chainRows = [
    ['Token ID', nft.tokenId],
    ['Contract', nft.contractAddress],
    ['Owner', nft.owner],
    ['Mint transaction', nft.mintTxHash],
  ].filter(([, value]) => value);

  return (
    <Container className="mt-4">
      <Row className="g-4">
        <Col md={6}>
          {nft.image && <img src={nft.image} alt={nft.name} className="img-fluid rounded" />}
        </Col>
        <Col md={6}>
          <h2>{nft.name}</h2>
          <Badge bg={nft.minted ? 'success' : 'secondary'}>{nft.minted ? 'Minted' : 'Not minted'}</Badge>
          <p className="text-muted mt-3">{nft.description}</p>
          {nft.bidPrice != null && (
            <p>
              <strong>Bid price:</strong> {nft.bidPrice} ETH
            </p>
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
          {chainRows.length > 0 && (
            <Table size="sm">
              <tbody>
                {chainRows.map(([label, value]) => (
                  <tr key={label}>
                    <th className="text-nowrap">{label}</th>
                    <td className="text-break">{value}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p>
            <a href={nft.metadataURL} target="_blank" rel="noreferrer">
              View metadata
            </a>
          </p>
          {mintError && <Alert variant="danger">{mintError}</Alert>}
          <NFTActions
            nft={nft}
            onMinted={(minted) => {
              setMintError('');
              setNft(minted);
            }}
            onError={setMintError}
          />
        </Col>
      </Row>
    </Container>
  );
};

export default NFTDetail;
