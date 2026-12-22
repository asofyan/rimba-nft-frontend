import React from 'react';
import { useParams } from 'react-router-dom';
import { Container } from 'react-bootstrap';

const Collection = () => {
  const { address } = useParams();

  return (
    <Container className="mt-4">
      <h2>Collection</h2>
      <p className="text-muted text-break">{address}</p>
    </Container>
  );
};

export default Collection;
