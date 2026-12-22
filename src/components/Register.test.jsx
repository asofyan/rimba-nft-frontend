import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Register from './Register';

test('pengguna wallet diberi tahu tidak perlu mendaftar dan diarahkan ke login', () => {
  render(
    <MemoryRouter>
      <Register />
    </MemoryRouter>
  );
  expect(screen.getByText(/do not need to register/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Sign in with your wallet' })).toHaveAttribute('href', '/login');
});
