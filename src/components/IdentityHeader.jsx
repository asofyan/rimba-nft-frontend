import React from 'react';
import { Container } from 'react-bootstrap';
import Rings from './Rings';

// Kepala halaman koleksi dan profil. Pola lingkarnya tetap untuk alamat yang sama.
const IdentityHeader = ({ address, title, children }) => {
  const seed = address.toLowerCase(); // alamat bisa datang dengan atau tanpa checksum
  return (
    <header className="page-header" data-bs-theme="dark">
      <Rings seed={seed} reach={48} className="header-rings" />
      <Container>
        <div className="identity">
          <Rings seed={seed} tinted className="avatar" />
          <div>
            <h1>{title}</h1>
            <p className="address">{address}</p>
          </div>
        </div>
        {children}
      </Container>
    </header>
  );
};

export default IdentityHeader;
