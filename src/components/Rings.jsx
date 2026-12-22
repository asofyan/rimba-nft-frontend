import React, { useMemo } from 'react';

const HUES = 5; // jumlah kelas .rings-N di App.css
const POINTS = 24;

// Pengacak dengan awal tetap (FNV-1a + mulberry32): seed yang sama selalu memberi angka yang sama
const randomFrom = (seed) => {
  let h = 2166136261;
  for (const char of String(seed)) h = Math.imul(h ^ char.codePointAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Kurva tertutup lewat titik tengah tiap ruas, dengan titiknya sebagai kendali
const smoothLoop = (points) => {
  const text = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const middle = (i) => {
    const [[x1, y1], [x2, y2]] = [points[i], points[(i + 1) % points.length]];
    return text((x1 + x2) / 2, (y1 + y2) / 2);
  };
  return `M${middle(points.length - 1)}${points.map((p, i) => `Q${text(...p)} ${middle(i)}`).join('')}Z`;
};

const buildRings = (seed, reach) => {
  const random = randomFrom(seed);
  const hue = Math.floor(random() * HUES);
  const [cx, cy] = [44 + random() * 12, 44 + random() * 12];
  const [phase2, phase3, phase5] = [random() * 6.28, random() * 6.28, random() * 6.28];
  const rings = [];
  for (let r = 3 + random() * 2; r < reach; r += 2.6 + random() * 4.4) {
    const points = Array.from({ length: POINTS }, (_, i) => {
      const a = (i / POINTS) * 2 * Math.PI;
      const wobble = 1 + 0.06 * Math.sin(2 * a + phase2) + 0.035 * Math.sin(3 * a + phase3) + 0.012 * Math.sin(5 * a + phase5);
      return [cx + r * wobble * Math.cos(a), cy + r * wobble * Math.sin(a)];
    });
    rings.push({ d: smoothLoop(points), width: (0.5 + random() * 1.3).toFixed(2) });
  }
  return { hue, rings };
};

// Lingkar tumbuh pohon, dibentuk dari `seed` (alamat atau ID). Hanya hiasan.
// `tinted` memberi warna latar menurut seed; tanpa itu garis mengikuti warna teks.
const Rings = ({ seed, reach = 41, tinted = false, className = '' }) => {
  const { hue, rings } = useMemo(() => buildRings(seed, reach), [seed, reach]);
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      className={`${className} ${tinted ? `rings-${hue}` : ''}`.trim()}
    >
      {rings.map(({ d, width }) => (
        <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth={width} />
      ))}
    </svg>
  );
};

export default Rings;
