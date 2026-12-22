import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Form, Button, Container, Alert } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import { walletErrorMessage } from '../wallet/errors';
import Rings from './Rings';
import WalletPicker from './WalletPicker';

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null); // 'password' | 'wallet' | null
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setPending('password');
    try {
      const response = await api.post('/login', { username, password });
      localStorage.setItem('token', response.data.token);
      navigate('/dashboard');
    } catch (err) {
      setError(getErrorMessage(err, 'Login failed'));
    } finally {
      setPending(null);
    }
  };

  const handleWalletLogin = async () => {
    setError('');
    setPending('wallet');
    try {
      const { signIn } = await import('../wallet/wallet');
      await signIn();
      navigate('/dashboard');
    } catch (err) {
      setError(walletErrorMessage(err, 'Wallet sign-in failed'));
    } finally {
      setPending(null);
    }
  };

  return (
    <Container className="auth">
      <div className="auth-art" aria-hidden="true">
        <Rings seed="rimba" reach={48} />
      </div>
      <div>
        <h2>Login</h2>
        {error && <Alert variant="danger">{error}</Alert>}
        <WalletPicker />
        <Button variant="primary" size="lg" className="w-100" onClick={handleWalletLogin} disabled={pending !== null}>
          {pending === 'wallet' ? 'Check your wallet…' : 'Sign in with wallet'}
        </Button>
        <Form.Text muted as="p" className="mt-2">
          No registration needed: your account is created the first time you sign in. Already have a password account?
          Log in below first, then link your wallet from the dashboard.
        </Form.Text>
        <p className="auth-divider">or use a password</p>
        <Form onSubmit={handleLogin}>
          <Form.Group controlId="formUsername" className="mb-3">
            <Form.Label>Username</Form.Label>
            <Form.Control
              type="text"
              placeholder="Enter username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </Form.Group>

          <Form.Group controlId="formPassword" className="mb-3">
            <Form.Label>Password</Form.Label>
            <Form.Control
              type="password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Form.Group>

          <Button variant="outline-primary" type="submit" disabled={pending !== null} className="w-100">
            {pending === 'password' ? 'Logging in…' : 'Login'}
          </Button>
        </Form>
        <p className="mt-3 text-center">
          No wallet and no account yet? <Link to="/register">Register</Link>
        </p>
      </div>
    </Container>
  );
};

export default Login;
