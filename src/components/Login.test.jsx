import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../api';
import { WalletError } from '../wallet/errors';
import { signIn } from '../wallet/wallet';
import Login from './Login';

vi.mock('../wallet/wallet', () => ({ signIn: vi.fn() }));

const walletButton = () => screen.getByRole('button', { name: 'Sign in with wallet' });

const submitPassword = () => {
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'budi' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'rahasia' } });
  fireEvent.click(screen.getByRole('button', { name: 'Login' }));
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.spyOn(api, 'post');
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<p>halaman dashboard</p>} />
      </Routes>
    </MemoryRouter>
  );
});

test('login wallet menyimpan token dan membuka dashboard', async () => {
  signIn.mockImplementation(async () => localStorage.setItem('token', 'jwt-wallet'));
  fireEvent.click(walletButton());
  expect(await screen.findByText('halaman dashboard')).toBeInTheDocument();
  expect(localStorage.getItem('token')).toBe('jwt-wallet');
  expect(signIn.mock.calls[0][0]?.link).toBeFalsy();
});

test.each([
  ['wallet tidak ada', new WalletError('NO_WALLET', 'No Ethereum wallet found.'), 'No Ethereum wallet found.'],
  ['user menolak', Object.assign(new Error('x'), { code: 4001 }), 'You rejected the request in your wallet.'],
  [
    'tanda tangan ditolak server',
    Object.assign(new Error('x'), { response: { status: 401, data: { error: 'Invalid or expired signature' } } }),
    'Invalid or expired signature',
  ],
])('login wallet gagal karena %s: pesan jelas dan bisa dicoba lagi', async (_, err, message) => {
  signIn.mockRejectedValue(err);
  fireEvent.click(walletButton());
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(walletButton()).toBeEnabled();
  expect(screen.queryByText('halaman dashboard')).not.toBeInTheDocument();
});

test('kedua tombol mati selama login wallet', async () => {
  let finish;
  signIn.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  fireEvent.click(walletButton());
  expect(screen.getByRole('button', { name: 'Check your wallet…' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Login' })).toBeDisabled();
  await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1));
  finish();
  expect(await screen.findByText('halaman dashboard')).toBeInTheDocument();
});

test('login password tetap jalan, dan tombol wallet mati selama proses', async () => {
  api.post.mockResolvedValue({ data: { token: 'jwt-password' } });
  submitPassword();
  expect(walletButton()).toBeDisabled();
  expect(await screen.findByText('halaman dashboard')).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/login', { username: 'budi', password: 'rahasia' });
  expect(localStorage.getItem('token')).toBe('jwt-password');
  expect(signIn).not.toHaveBeenCalled();
});

test('login password yang gagal menampilkan pesan server', async () => {
  api.post.mockRejectedValue({ response: { data: { error: 'Invalid credentials' } } });
  submitPassword();
  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid credentials');
  expect(screen.getByRole('button', { name: 'Login' })).toBeEnabled();
});

test('menjelaskan bahwa wallet tidak perlu registrasi', () => {
  expect(screen.getByText(/no registration needed/i)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Register' })).toHaveAttribute('href', '/register');
});
