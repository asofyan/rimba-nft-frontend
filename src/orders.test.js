import { canStillExecute } from './orders';

const order = (extra) => ({ status: 'cancelled', reason: null, endTime: '2999-01-01T00:00:00.000Z', ...extra });

test.each([
  ['active', { status: 'active' }, true],
  ['inactive', { status: 'inactive', reason: 'NOT_OWNER' }, true],
  ['dibatalkan', {}, false],
  ['terisi', { status: 'filled' }, false],
  ['nomor token dipakai ulang', { reason: 'TOKEN_REUSED' }, true],
  ['server lebih tahu: masih bisa', { stillExecutable: true }, true],
  ['server lebih tahu: tidak bisa', { reason: 'TOKEN_REUSED', stillExecutable: false }, false],
  ['kedaluwarsa', { reason: 'TOKEN_REUSED', endTime: '2020-01-01T00:00:00.000Z' }, false],
])('%s', (_, extra, expected) => {
  expect(canStillExecute(order(extra))).toBe(expected);
});
