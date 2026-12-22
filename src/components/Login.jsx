import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Form, Button, Container, Row, Col, Alert } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import { walletErrorMessage } from '../wallet/errors';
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
    <Container>
      <Row>
        <Col md={{ span: 6, offset: 3 }} lg={{ span: 4, offset: 4 }}>
          <h2 className="mt-4">Login</h2>
          {error && <Alert variant="danger">{error}</Alert>}
          <WalletPicker />
          <Button variant="success" className="w-100" onClick={handleWalletLogin} disabled={pending !== null}>
            {pending === 'wallet' ? 'Check your wallet…' : 'Sign in with wallet'}
          </Button>
          <Form.Text muted as="p" className="mt-2">
            No registration needed: your account is created the first time you sign in. Already have a password account?
            Log in below first, then link your wallet from the dashboard.
          </Form.Text>
          <p className="text-center text-muted">or use a password</p>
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

            <Button variant="primary" type="submit" disabled={pending !== null} className="w-100">
              {pending === 'password' ? 'Logging in…' : 'Login'}
            </Button>
          </Form>
          <p className="mt-3 text-center">
            No wallet and no account yet? <Link to="/register">Register</Link>
          </p>
        </Col>
      </Row>
    </Container>
  );
};

export default Login;
