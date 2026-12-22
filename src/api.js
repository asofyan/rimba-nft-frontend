import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
});

// Auto-attach token ke setiap request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// 401 dari endpoint SIWE berarti tanda tangan ditolak, bukan sesi berakhir
const isSiweRequest = (config) => Boolean(config?.url?.startsWith('/api/auth/siwe/'));

// Backend menjawab 401 tanpa token dan 403 "Invalid token" bila token rusak atau kedaluwarsa
const isSessionOver = ({ status, data } = {}) => status === 401 || (status === 403 && data?.error === 'Invalid token');

// Token invalid/kedaluwarsa → bersihkan & paksa login
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (isSessionOver(err.response) && !isSiweRequest(err.config) && window.location.pathname !== '/login') {
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// Ambil pesan error yang ramah dari response backend
export const getErrorMessage = (err, fallback = 'Something went wrong') => {
  const data = err.response?.data;
  if (data?.details?.length) return data.details.join(', ');
  return data?.error || fallback;
};

export default api;
