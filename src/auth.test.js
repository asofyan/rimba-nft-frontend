import { canMint, getWalletAddress } from './auth';

const loginAs = (payload) =>
  localStorage.setItem('token', `x.${btoa(JSON.stringify({ exp: 9999999999, ...payload }))}.x`);

beforeEach(() => localStorage.clear());

test('getWalletAddress membaca wallet tertaut dari token', () => {
  expect(getWalletAddress()).toBeNull();
  loginAs({ id: 'u1' });
  expect(getWalletAddress()).toBeNull();
  loginAs({ id: 'u1', walletAddress: '0xA1' });
  expect(getWalletAddress()).toBe('0xA1');
});

test('canMint hanya untuk uploader, termasuk bagi SuperAdmin', () => {
  expect(canMint({ uploadedBy: 'u1' })).toBe(false);
  loginAs({ id: 'u1', role: 'SuperAdmin' });
  expect(canMint({ uploadedBy: 'u1' })).toBe(true);
  expect(canMint({ uploadedBy: 'u2' })).toBe(false);
  expect(canMint({ uploadedBy: null })).toBe(false);
  loginAs({ id: 'u1', role: 'Client' });
  expect(canMint({ uploadedBy: 'u1' })).toBe(false);
});
