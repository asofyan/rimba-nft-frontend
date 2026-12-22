import React, { useState } from 'react';
import Rings from './Rings';

// Gambar NFT dalam bingkai persegi. Tanpa gambar atau gagal dimuat: lingkar tumbuh dari `seed`.
const NFTImage = ({ src, alt, seed }) => {
  const [failedSrc, setFailedSrc] = useState(null);
  const failed = Boolean(src) && failedSrc === src;

  return (
    <div className="media-frame">
      {src && !failed ? (
        <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailedSrc(src)} />
      ) : (
        <>
          <Rings seed={seed} reach={80} tinted />
          {failed && <span className="media-note">Image unavailable</span>}
        </>
      )}
    </div>
  );
};

export default NFTImage;
