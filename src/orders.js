export const LIVE = ['active', 'inactive'];

/** Penjelasan untuk pemilik order `cancelled` yang masih lolos canStillExecute. */
export const STILL_EXECUTABLE_TEXT =
  'This order was closed on this site, but it can still be executed on chain until you cancel it. ' +
  'Its token number may now belong to a different NFT.';

/**
 * Apakah tanda tangan order masih bisa dipakai di Seaport, sekarang atau nanti? Untuk order yang
 * sudah ditutup, `stillExecutable` dari server menentukan; server lama hanya mengirim alasannya.
 */
export const canStillExecute = ({ status, reason, endTime, stillExecutable }) =>
  Date.parse(endTime) > Date.now() && (LIVE.includes(status) || (stillExecutable ?? reason === 'TOKEN_REUSED'));
