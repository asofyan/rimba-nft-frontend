import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Form } from 'react-bootstrap';
import api from '../api';
import { canManage, canMint, getWalletAddress } from '../auth';
import { pollUntil } from '../poll';
import { walletErrorMessage } from '../wallet/errors';
import WalletPicker from './WalletPicker';

// Persen ke basis poin: '2.5' → 250. null bila bukan angka 0-10 atau lebih dari dua desimal.
const parseRoyalty = (text) => {
  const match = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const bps = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return bps <= 1000 ? bps : null;
};

// Mint yang sudah terkirim diingat sampai selesai, supaya muat ulang tidak menawarkan mint kedua.
const pendingMint = {
  key: (nftId) => `mint:${nftId}`,
  get: (nftId) => sessionStorage.getItem(pendingMint.key(nftId)),
  set: (nftId, hash) => sessionStorage.setItem(pendingMint.key(nftId), hash),
  clear: (nftId) => sessionStorage.removeItem(pendingMint.key(nftId)),
};

const LABELS = { wallet: 'Confirm in your wallet…', syncing: 'Finishing mint…' };

// Mint hanya untuk uploader, dari wallet-nya sendiri; Edit untuk uploader atau SuperAdmin.
const NFTActions = ({ nft, onMinted, onError }) => {
  const [open, setOpen] = useState(false);
  const [royalty, setRoyalty] = useState('0');
  const [phase, setPhase] = useState(null); // null | 'wallet' | 'syncing' | 'late'
  const [txHash, setTxHash] = useState('');
  const unmounted = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    unmounted.current = controller.signal;
    const hash = pendingMint.get(nft._id);
    if (hash && !nft.minted && canMint(nft)) {
      setOpen(true);
      waitForServer(hash);
    }
    return () => controller.abort();
    // Hanya saat komponen muncul; tiap NFT memakai komponennya sendiri
  }, []);

  useEffect(() => {
    if (nft.minted) pendingMint.clear(nft._id);
  }, [nft._id, nft.minted]);

  const walletAddress = getWalletAddress();
  const royaltyBps = parseRoyalty(royalty);
  const pendingMessage = (hash) => `Your mint is still being processed. Do not mint again. Transaction: ${hash}`;

  const startOver = () => {
    pendingMint.clear(nft._id);
    setPhase(null);
  };

  // Deklarasi `function` supaya bisa dipanggil dari effect di atas
  async function waitForServer(hash) {
    const signal = unmounted.current;
    pendingMint.set(nft._id, hash); // bisa berbeda dari yang tersimpan bila dipercepat di wallet
    setTxHash(hash);
    setPhase('syncing');
    const result = await pollUntil(
      async () => {
        const { data } = await api.get(`/api/nfts/${nft._id}`);
        if (data.minted) {
          // Indexer menulis pemilik, lalu riwayat; tunggu keduanya supaya riwayat tidak tampil kosong
          const params = { nftId: nft._id, type: 'mint', limit: 1 };
          const recorded = data.owner && (await api.get('/api/activities', { params })).data.items.length > 0;
          return recorded ? { minted: data } : null;
        }
        const { transactionFailed } = await import('../wallet/wallet');
        return (await transactionFailed(hash)) ? { failed: true } : null;
      },
      { signal }
    );
    if (signal.aborted) return;
    if (result?.failed) {
      startOver();
      onError(`Transaction failed. You can mint again. Transaction: ${hash}`);
    } else if (result) {
      setPhase(null);
      setOpen(false);
      onMinted(result.minted);
    } else {
      setPhase('late');
      onError(pendingMessage(hash));
    }
  }

  const handleMint = async (e) => {
    e.preventDefault();
    if (phase || royaltyBps === null) return;
    const signal = unmounted.current;
    setPhase('wallet');
    let hash;
    try {
      const { mintNft } = await import('../wallet/trade');
      hash = await mintNft({
        nftId: nft._id,
        royaltyBps,
        walletAddress,
        onSent: (sent) => pendingMint.set(nft._id, sent),
      });
    } catch (err) {
      if (err.code !== 'TX_PENDING') pendingMint.clear(nft._id);
      if (signal.aborted) return;
      if (err.code !== 'TX_PENDING') {
        setPhase(null);
        onError(walletErrorMessage(err, 'Minting failed'));
        return;
      }
      hash = err.hash;
      onError(pendingMessage(hash));
    }
    if (!signal.aborted) await waitForServer(hash);
  };

  if (nft.minted || !canManage(nft)) return null; // metadata tetap setelah mint

  return (
    <div className="mt-auto">
      {open && (
        <Form onSubmit={handleMint} className="mb-2" noValidate>
          <fieldset disabled={phase !== null}>
            <WalletPicker />
            <Form.Group controlId={`royalty-${nft._id}`} className="mb-2">
              <Form.Label>Creator royalty (%)</Form.Label>
              <Form.Control
                inputMode="decimal"
                value={royalty}
                onChange={(e) => setRoyalty(e.target.value)}
                isInvalid={royaltyBps === null}
              />
              <Form.Control.Feedback type="invalid">
                Enter a number from 0 to 10, with up to 2 decimals.
              </Form.Control.Feedback>
              <Form.Text muted>Paid to you on every resale. It cannot change after minting.</Form.Text>
            </Form.Group>
          </fieldset>
          {phase === 'late' ? (
            <div className="d-flex flex-wrap gap-2">
              <Button size="sm" onClick={() => waitForServer(txHash)}>
                Check again
              </Button>
              {/* Transaksi yang dibatalkan atau hilang tidak pernah punya receipt */}
              <Button
                variant="outline-secondary"
                size="sm"
                onClick={() => {
                  startOver();
                  onError('');
                }}
              >
                It failed in my wallet, start over
              </Button>
            </div>
          ) : (
            <div className="d-flex gap-2">
              <Button type="submit" size="sm" disabled={phase !== null || royaltyBps === null}>
                {LABELS[phase] ?? 'Confirm mint'}
              </Button>
              <Button variant="outline-secondary" size="sm" disabled={phase !== null} onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          )}
        </Form>
      )}
      <div className="d-flex gap-2">
        {!open &&
          canMint(nft) &&
          (walletAddress ? (
            <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
              Mint
            </Button>
          ) : (
            <Button as={Link} to="/dashboard" variant="primary" size="sm">
              Link a wallet to mint
            </Button>
          ))}
        <Button as={Link} to={`/nfts/${nft._id}/edit`} variant="outline-secondary" size="sm">
          Edit
        </Button>
      </div>
    </div>
  );
};

export default NFTActions;
