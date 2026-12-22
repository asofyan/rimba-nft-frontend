import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import api from '../api';
import { signIn } from '../wallet/wallet';
import Dashboard from './Dashboard';
import WalletLink from './WalletLink';

vi.mock('../wallet/wallet', () => ({ signIn: vi.fn() }));

const loginAs = (claims) =>
  localStorage.setItem(
    'token',
    `x.${btoa(JSON.stringify({ id: 'u1', role: 'Client', username: 'budi', exp: 9999999999, ...claims }))}.x`
  );
const linkButton = () => screen.getByRole('button', { name: 'Link wallet' });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  loginAs();
});

test('hanya tampil bila akun belum punya wallet', () => {
  const { unmount } = render(<WalletLink onLinked={vi.fn()} />);
  expect(linkButton()).toBeInTheDocument();
  unmount();
  loginAs({ walletAddress: '0xA1' });
  const { container } = render(<WalletLink onLinked={vi.fn()} />);
  expect(container).toBeEmptyDOMElement();
});

test('menautkan wallet; tombol mati selama proses', async () => {
  let finish;
  signIn.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  const onLinked = vi.fn();
  render(<WalletLink onLinked={onLinked} />);
  fireEvent.click(linkButton());
  expect(screen.getByRole('button', { name: 'Check your wallet…' })).toBeDisabled();
  await waitFor(() => expect(signIn).toHaveBeenCalledWith({ link: true }));
  expect(onLinked).not.toHaveBeenCalled();
  finish('0xA1');
  await waitFor(() => expect(onLinked).toHaveBeenCalledTimes(1));
});

test.each([
  [
    '409',
    { response: { status: 409, data: { error: 'Wallet is already linked to an account' } } },
    'Wallet is already linked to an account',
  ],
  ['penolakan user', { code: 4001 }, 'You rejected the request in your wallet.'],
])('%s menampilkan pesan dan bisa dicoba lagi', async (_, err, message) => {
  signIn.mockRejectedValue(err);
  const onLinked = vi.fn();
  render(<WalletLink onLinked={onLinked} />);
  fireEvent.click(linkButton());
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(linkButton()).toBeEnabled();
  expect(onLinked).not.toHaveBeenCalled();
});

test('Dashboard memuat ulang saldo dan menyembunyikan WalletLink setelah tertaut', async () => {
  vi.spyOn(api, 'get')
    .mockResolvedValueOnce({ data: { address: '0xLama', balance: '1' } })
    .mockResolvedValueOnce({ data: { address: '0xA1', balance: '2' } });
  signIn.mockImplementation(async () => loginAs({ walletAddress: '0xA1' }));
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Dashboard />
    </MemoryRouter>
  );
  expect(await screen.findByText('0xLama')).toBeInTheDocument();
  fireEvent.click(linkButton());
  expect(await screen.findByText('0xA1')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Link wallet' })).not.toBeInTheDocument();
});
