import React, { useEffect, useReducer } from 'react';
import { Form } from 'react-bootstrap';
import { getSelectedWallet, listWallets, onWalletsChange, selectWallet } from '../wallet/providers';

// Pilihan wallet; tidak menampilkan apa pun bila wallet yang terpasang kurang dari dua.
const WalletPicker = () => {
  const [, refresh] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    const stop = onWalletsChange(refresh);
    refresh(); // wallet yang muncul sebelum listener terpasang
    return stop;
  }, []);

  const wallets = listWallets();
  if (wallets.length < 2) return null;

  return (
    <Form.Select
      aria-label="Wallet"
      className="mb-2"
      value={getSelectedWallet()?.id ?? ''}
      onChange={(e) => selectWallet(e.target.value)}
    >
      <option value="" disabled>
        Choose a wallet
      </option>
      {wallets.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </Form.Select>
  );
};

export default WalletPicker;
