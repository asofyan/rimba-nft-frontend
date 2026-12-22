import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Form, Button, Container, Alert } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';
import Rings from './Rings';

const Register = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [ethAddress, setEthAddress] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/register', { username, password, ethAddress });
      navigate('/login');
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Container className="auth">
      <div className="auth-art" aria-hidden="true">
        <Rings seed="rimba" reach={48} />
      </div>
      <div>
        <h2>Register</h2>
        <p>
          Have a wallet? You do not need to register. <Link to="/login">Sign in with your wallet</Link>
        </p>
        {error && <Alert variant="danger">{error}</Alert>}
        <Form onSubmit={handleRegister}>
          <Form.Group controlId="formUsername" className="mb-3">
            <Form.Label>Username</Form.Label>
            <Form.Control
              type="text"
              placeholder="Min. 3 characters"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </Form.Group>

          <Form.Group controlId="formPassword" className="mb-3">
            <Form.Label>Password</Form.Label>
            <Form.Control
              type="password"
              placeholder="Min. 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Form.Group>

          <Form.Group controlId="formEthAddress" className="mb-3">
            <Form.Label>Ethereum Address</Form.Label>
            <Form.Control
              type="text"
              placeholder="0x..."
              value={ethAddress}
              onChange={(e) => setEthAddress(e.target.value)}
              required
            />
            <Form.Text muted>
              Shown on your account. To mint or trade, link this wallet from the dashboard after you log in.
            </Form.Text>
          </Form.Group>

          <Button variant="primary" type="submit" disabled={loading} className="w-100">
            {loading ? 'Registering…' : 'Register'}
          </Button>
        </Form>
        <p className="mt-3 text-center">
          Already have an account? <Link to="/login">Login</Link>
        </p>
      </div>
    </Container>
  );
};

export default Register;
