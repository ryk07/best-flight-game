// A tiny deterministic random source (mulberry32) so a seed always builds
// the same island, the same clouds and the same screenshot scenes.

export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 2D value noise from integer lattice coordinates. */
export function noise2(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const hash = (a, b) => {
    let h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) % 10000) / 10000;
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  const u = smooth(xf);
  const v = smooth(zf);
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Two octaves of value noise, in roughly [-1, 1]. */
export function fbm(x, z) {
  return (noise2(x, z) - 0.5) * 2 * 0.7 + (noise2(x * 2.13 + 7.7, z * 2.13 + 3.1) - 0.5) * 2 * 0.3;
}
