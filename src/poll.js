const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Ulangi `check` sampai mengembalikan nilai; indexer menyusul chain tiap 2 detik.
 * Permintaan yang gagal dicoba lagi. null bila waktu habis atau `signal` dibatalkan.
 */
export async function pollUntil(check, { signal, interval = 2000, timeout = 60000 } = {}) {
  const deadline = Date.now() + timeout;
  while (!signal?.aborted) {
    const result = await check().catch(() => null);
    if (signal?.aborted) return null;
    if (result) return result;
    if (Date.now() + interval > deadline) return null;
    await wait(interval);
  }
  return null;
}
