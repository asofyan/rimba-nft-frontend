import api from './api';

const failWith = (status, data) => async (config) => {
  throw Object.assign(new Error(`status ${status}`), { config, response: { status, data } });
};

beforeEach(() => {
  localStorage.setItem('token', 'jwt');
  vi.stubGlobal('location', { pathname: '/dashboard', href: '/dashboard' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

test.each(['/api/wallet/balance', '/api/me', '/api/orders?next=/api/auth/siwe/link'])(
  '401 dari %s menghapus token dan membuka login',
  async (url) => {
    await expect(api.get(url, { adapter: failWith(401) })).rejects.toThrow('status 401');
    expect(localStorage.getItem('token')).toBeNull();
    expect(window.location.href).toBe('/login');
  }
);

test.each([
  '/api/auth/siwe/challenge',
  '/api/auth/siwe/verify',
  '/api/auth/siwe/link/challenge',
  '/api/auth/siwe/link',
])('401 dari %s tidak mengakhiri sesi', async (url) => {
  await expect(api.post(url, {}, { adapter: failWith(401) })).rejects.toThrow('status 401');
  expect(localStorage.getItem('token')).toBe('jwt');
  expect(window.location.href).toBe('/dashboard');
});

test('403 Invalid token (mis. JWT_SECRET diganti) mengakhiri sesi', async () => {
  await expect(api.get('/api/me', { adapter: failWith(403, { error: 'Invalid token' }) })).rejects.toThrow();
  expect(localStorage.getItem('token')).toBeNull();
  expect(window.location.href).toBe('/login');
});

test('403 karena hak akses tidak mengakhiri sesi', async () => {
  const data = { error: 'Forbidden: insufficient permissions' };
  await expect(api.get('/api/users', { adapter: failWith(403, data) })).rejects.toThrow();
  expect(localStorage.getItem('token')).toBe('jwt');
});

test('error selain 401 tidak mengakhiri sesi', async () => {
  await expect(api.get('/api/me', { adapter: failWith(500) })).rejects.toThrow('status 500');
  expect(localStorage.getItem('token')).toBe('jwt');
  expect(window.location.href).toBe('/dashboard');
});
