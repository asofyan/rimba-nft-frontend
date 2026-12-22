import api from './api';

const failWith = (status) => async (config) => {
  throw Object.assign(new Error(`status ${status}`), { config, response: { status } });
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

test('error selain 401 tidak mengakhiri sesi', async () => {
  await expect(api.get('/api/me', { adapter: failWith(500) })).rejects.toThrow('status 500');
  expect(localStorage.getItem('token')).toBe('jwt');
  expect(window.location.href).toBe('/dashboard');
});
