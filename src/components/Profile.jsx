import React from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Container } from 'react-bootstrap';
import NFTGrid from './NFTGrid';

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const Profile = () => {
  const { address } = useParams();

  return (
    <Container className="mt-4">
      <h2>Profile</h2>
      <p className="text-muted text-break">{address}</p>
      {ADDRESS.test(address) ? (
        <NFTGrid params={{ owner: address }} />
      ) : (
        <Alert variant="danger">Invalid address</Alert>
      )}
    </Container>
  );
};

export default Profile;
