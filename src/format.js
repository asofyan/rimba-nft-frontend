// Format nilai chain. Selalu BigInt, tidak pernah Number, supaya wei tidak dibulatkan.
const WEI_PER_ETH = 10n ** 18n;

/** Wei (string desimal) ke ETH: '1500000000000000000' → '1.5'. */
export const formatWei = (wei) => {
  const value = BigInt(wei);
  const fraction = (value % WEI_PER_ETH).toString().padStart(18, '0').replace(/0+$/, '');
  return `${value / WEI_PER_ETH}${fraction && `.${fraction}`}`;
};

/** Teks ETH dari form ke wei (BigInt), atau null bila bukan angka biasa atau lebih dari 18 desimal. */
export const parseEth = (text) => {
  const match = /^(?=\.?\d)(\d*)(?:\.(\d{0,18}))?$/.exec(text.trim());
  if (!match) return null;
  const [, whole, fraction = ''] = match;
  return BigInt(whole || 0) * WEI_PER_ETH + BigInt(fraction.padEnd(18, '0'));
};

/** 0x1234…abcd */
export const shortAddress = (address) => `${address.slice(0, 6)}…${address.slice(-4)}`;
