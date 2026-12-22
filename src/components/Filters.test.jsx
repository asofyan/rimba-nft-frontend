import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import api from '../api';
import Filters, { readFilters } from './Filters';

vi.mock('../api', () => ({ default: { get: vi.fn() } }));

const traits = [
  { trait_type: 'Species', values: [{ value: 'Meranti', count: 3 }, { value: 'Ulin', count: 1 }] },
  { trait_type: 'Umur', values: [{ value: 10, count: 2 }] },
];

let router;
const renderFilters = async (url = '/') => {
  router = createMemoryRouter([{ path: '/', element: <Filters /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  await act(async () => {}); // GET /api/traits
};
const params = () => new URLSearchParams(router.state.location.search);
const search = () => screen.getByLabelText('Search');
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const tick = (ms) => act(async () => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  api.get.mockResolvedValue({ data: { items: traits } });
});
afterEach(() => vi.useRealTimers());

test('kotak cari menunggu 300 ms sejak ketikan terakhir dan kembali ke halaman 1', async () => {
  await renderFilters('/?sort=oldest&page=3');
  type('Search', 'mer');
  await tick(200);
  type('Search', ' meranti ');
  await tick(299);
  expect(router.state.location.search).toBe('?sort=oldest&page=3');
  await tick(1);
  expect(router.state.location.search).toBe('?sort=oldest&q=meranti');
  expect(search()).toHaveValue(' meranti '); // jangan mengubah teks yang sedang diketik
});

test('Enter mencari langsung, sekali saja', async () => {
  await renderFilters();
  type('Search', 'ulin');
  fireEvent.submit(screen.getByRole('search'));
  await tick(0);
  expect(params().get('q')).toBe('ulin');
  const { key } = router.state.location;
  await tick(1000);
  expect(router.state.location.key).toBe(key);
});

test('ketikan yang tertunda tidak menimpa filter yang dipilih sesudahnya', async () => {
  await renderFilters();
  type('Search', 'ulin');
  fireEvent.click(screen.getByLabelText('For sale only'));
  await tick(300);
  expect(router.state.location.search).toBe('?listed=true&q=ulin');
});

test('trait bisa dipilih lebih dari satu dan dilepas lagi', async () => {
  await renderFilters('/?page=2');
  fireEvent.click(screen.getByLabelText('Meranti (3)'));
  await tick(0);
  fireEvent.click(screen.getByLabelText('Ulin (1)'));
  await tick(0);
  fireEvent.click(screen.getByLabelText('10 (2)'));
  await tick(0);
  expect(params().getAll('trait')).toEqual(['Species:Meranti', 'Species:Ulin', 'Umur:10']);
  expect(params().has('page')).toBe(false);
  fireEvent.click(screen.getByLabelText('Ulin (1)'));
  await tick(0);
  expect(params().getAll('trait')).toEqual(['Species:Meranti', 'Umur:10']);
});

test('setelah 10 trait, hanya yang terpilih yang bisa diubah', async () => {
  const chosen = ['Species:Meranti', ...Array.from({ length: 9 }, (_, i) => `X:${i}`)];
  await renderFilters(`/?${new URLSearchParams(chosen.map((t) => ['trait', t]))}`);
  expect(screen.getByLabelText('Meranti (3)')).toBeEnabled();
  expect(screen.getByLabelText('Ulin (1)')).toBeDisabled();
});

test('harga disimpan ke URL saat Apply', async () => {
  await renderFilters('/?page=2');
  type('Min price (ETH)', ' 0.5 ');
  type('Max price (ETH)', '2');
  await tick(1000);
  expect(router.state.location.search).toBe('?page=2');
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  await tick(0);
  expect(router.state.location.search).toBe('?minPrice=0.5&maxPrice=2');
});

test.each([
  ['abc', '', /valid ETH amount/],
  ['-1', '', /valid ETH amount/],
  ['1,5', '', /valid ETH amount/],
  ['1e3', '', /valid ETH amount/],
  ['', '0.0000000000000000001', /valid ETH amount/],
  ['', '1000000001', /valid ETH amount/],
  ['2', '1.5', /must not be higher/],
])('harga tidak valid min=%s max=%s tidak mengubah URL', async (min, max, message) => {
  await renderFilters();
  const { key } = router.state.location;
  type('Min price (ETH)', min);
  type('Max price (ETH)', max);
  expect(screen.getByText(message)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  await tick(1000);
  expect(router.state.location.key).toBe(key);
});

test('isian mengikuti URL, juga saat tombol Back', async () => {
  await renderFilters('/?q=ulin&trait=Species:Ulin&listed=true&minPrice=1&maxPrice=2');
  await act(async () => router.navigate('/?q=meranti'));
  expect(search()).toHaveValue('meranti');
  expect(screen.getByLabelText('Ulin (1)')).not.toBeChecked();
  expect(screen.getByLabelText('For sale only')).not.toBeChecked();
  expect(screen.getByLabelText('Min price (ETH)')).toHaveValue('');
  type('Search', 'meranti merah');
  await act(async () => router.navigate(-1));
  expect(search()).toHaveValue('ulin');
  expect(screen.getByLabelText('Ulin (1)')).toBeChecked();
  expect(screen.getByLabelText('For sale only')).toBeChecked();
  expect(screen.getByLabelText('Min price (ETH)')).toHaveValue('1');
  expect(screen.getByLabelText('Max price (ETH)')).toHaveValue('2');
  await tick(1000);
  expect(params().get('q')).toBe('ulin'); // ketikan tertunda ikut dibatalkan
});

test('hapus filter mengosongkan semua isian dan mempertahankan urutan', async () => {
  await renderFilters('/?sort=oldest&q=ulin&trait=Species:Ulin&trait=Umur:10&listed=true&minPrice=1&page=2');
  type('Max price (ETH)', 'abc');
  type('Search', 'ulin b');
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  await tick(1000);
  expect(router.state.location.search).toBe('?sort=oldest');
  expect(search()).toHaveValue('');
  expect(screen.getByLabelText('Min price (ETH)')).toHaveValue('');
  expect(screen.getByLabelText('Max price (ETH)')).toHaveValue('');
});

test('gagal memuat trait tidak mematikan filter lain', async () => {
  api.get.mockRejectedValue(new Error('x'));
  await renderFilters();
  expect(screen.getByText('Traits could not be loaded.')).toBeInTheDocument();
  expect(search()).toBeEnabled();
});

test('readFilters mengubah URL menjadi parameter API', () => {
  const read = (query) => readFilters(new URLSearchParams(query));
  expect(read('')).toEqual({});
  expect(read('q=%20ulin%20&trait=A:1&trait=A:2&listed=true&minPrice=.5&maxPrice=1000000000&page=2')).toEqual({
    q: 'ulin',
    trait: ['A:1', 'A:2'],
    listed: 'true',
    minPriceWei: '500000000000000000',
    maxPriceWei: '1000000000000000000000000000',
  });
  expect(read('listed=no&q=%20&minPrice=')).toEqual({});
  expect(read('minPrice=abc')).toBeNull();
  expect(read('minPrice=2&maxPrice=1')).toBeNull();
});
