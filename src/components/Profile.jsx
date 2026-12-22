import React from 'react';
import { useParams } from 'react-router-dom';
import { Container } from 'react-bootstrap';

const Profile = () => {
  const { address } = useParams();

  return (
    <Container className="mt-4">
      <h2>Profile</h2>
      <p className="text-muted text-break">{address}</p>
    </Container>
  );
};

export default Profile;
