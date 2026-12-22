import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Container, Button, Form } from 'react-bootstrap';
import { canSell, getUser } from '../auth';
import Filters, { readFilters } from './Filters';
import NFTGrid from './NFTGrid';

// Galeri publik. Dengan prop `mine`, hanya NFT yang di-upload user yang login.
// Halaman, urutan, dan filter disimpan di URL supaya tombol Back dan tautan tetap benar.
const Gallery = ({ mine = false }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const sort = searchParams.get('sort') || 'newest';
  const filters = readFilters(searchParams); // null bila harga di URL tidak valid; Filters menampilkan pesannya
  const filtered = filters && Object.keys(filters).length > 0;

  const handleSort = (e) => {
    const next = new URLSearchParams(searchParams);
    next.delete('page');
    next.set('sort', e.target.value);
    setSearchParams(next);
  };

  let empty = 'No NFTs here.';
  if (filtered || sort.startsWith('price_')) empty = 'No NFTs match these filters.';
  else if (canSell()) empty = 'No NFTs here. Upload your first asset to get started!';

  return (
    <Container className="mt-4">
      <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-3">
        <h2>{mine ? 'My NFTs' : 'NFT Gallery'}</h2>
        <div className="d-flex gap-2">
          <Form.Select aria-label="Sort" value={sort} onChange={handleSort}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            {/* API hanya menampilkan NFT yang sedang dijual untuk dua urutan ini */}
            <option value="price_asc">For sale: lowest price</option>
            <option value="price_desc">For sale: highest price</option>
          </Form.Select>
          {canSell() && (
            <Button as={Link} to="/nfts/new" variant="success" className="text-nowrap">
              + Upload NFT
            </Button>
          )}
        </div>
      </div>

      <Filters />
      {filters && (
        <NFTGrid params={{ ...filters, sort, uploadedBy: mine ? getUser()?.id : undefined }} actions empty={empty} />
      )}
    </Container>
  );
};

export default Gallery;
