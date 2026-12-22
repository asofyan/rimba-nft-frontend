import { act, fireEvent, render, screen } from '@testing-library/react';
import { getSelectedWallet } from '../wallet/providers';
import WalletPicker from './WalletPicker';

const announce = (name) =>
  act(() => {
    window.dispatchEvent(
      new CustomEvent('eip6963:announceProvider', {
        detail: { info: { uuid: name, name, rdns: `test.${name}` }, provider: {} },
      })
    );
  });

test('hanya tampil bila ada lebih dari satu wallet, dan menyimpan pilihan', () => {
  render(<WalletPicker />);
  announce('Satu');
  expect(screen.queryByLabelText('Wallet')).not.toBeInTheDocument();
  announce('Dua');
  expect(screen.getByLabelText('Wallet')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('Wallet'), { target: { value: 'Dua' } });
  expect(screen.getByLabelText('Wallet')).toHaveValue('Dua');
  expect(getSelectedWallet().name).toBe('Dua');
});
