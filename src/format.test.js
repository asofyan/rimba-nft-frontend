import { formatWei, parseEth, shortAddress } from './format';

test.each([
  ['0', '0'],
  ['1', '0.000000000000000001'],
  ['1000000000000000000', '1'],
  ['1500000000000000000', '1.5'],
  ['1000000000123456789012345678', '1000000000.123456789012345678'],
])('formatWei %s menjadi %s ETH', (wei, eth) => {
  expect(formatWei(wei)).toBe(eth);
});

test.each([
  ['1', 10n ** 18n],
  [' 0.5 ', 5n * 10n ** 17n],
  ['.5', 5n * 10n ** 17n],
  ['0', 0n],
  ['0.000000000000000001', 1n],
  ['1000000000.123456789012345678', 1000000000123456789012345678n],
])('parseEth %s tanpa kehilangan presisi', (text, wei) => {
  expect(parseEth(text)).toBe(wei);
});

test.each(['', ' ', '.', '-1', '+1', '1,5', '1e3', '0x10', 'abc', '1.2.3', '0.0000000000000000001'])(
  'parseEth menolak "%s"',
  (text) => {
    expect(parseEth(text)).toBeNull();
  }
);

test('shortAddress menyisakan awal dan akhir alamat', () => {
  expect(shortAddress('0xFFcf8FDEE72ac11b5c542428B35EEF5769C409f0')).toBe('0xFFcf…09f0');
});
