// Pure-JS deterministic 2D Simplex Noise, FBM, ridged noise, and seeded PRNG utilities.

const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;

const GRAD2 = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 0.5],
  [-1, 0.5],
  [0.5, 1],
  [-0.5, -1],
];

/**
 * Deterministic 32-bit PRNG (Mulberry32) returning values in [0, 1).
 */
export function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic integer avalanche hash for chunk coordinates.
 */
export function hashCoords(cx, cz, salt = 0, worldSeed = 0) {
  let h = (worldSeed ^ Math.imul(cx | 0, 0x27d4eb2d)) | 0;
  h = Math.imul(h ^ (cz | 0), 0x165667b1);
  h = Math.imul(h ^ (salt | 0), 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

export class Noise2D {
  constructor(seed = 1337) {
    this.seed = seed >>> 0;
    this.perm = new Uint8Array(512);
    this.permMod12 = new Uint8Array(512);

    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      p[i] = i;
    }

    const rand = createSeededRandom(this.seed);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }

    for (let i = 0; i < 512; i++) {
      const v = p[i & 255];
      this.perm[i] = v;
      this.permMod12[i] = v % 12;
    }
  }

  /**
   * 2D Simplex Noise returning approximately [-1, 1].
   */
  noise2D(xin, yin) {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;

    const x0 = xin - (i - t);
    const y0 = yin - (j - t);

    let i1 = 0;
    let j1 = 1;
    if (x0 > y0) {
      i1 = 1;
      j1 = 0;
    }

    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1.0 + 2.0 * G2;
    const y2 = y0 - 1.0 + 2.0 * G2;

    const ii = i & 255;
    const jj = j & 255;

    let n0 = 0.0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0.0) {
      const g0 = GRAD2[this.permMod12[ii + this.perm[jj]]];
      t0 *= t0;
      n0 = t0 * t0 * (g0[0] * x0 + g0[1] * y0);
    }

    let n1 = 0.0;
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0.0) {
      const g1 = GRAD2[this.permMod12[ii + i1 + this.perm[jj + j1]]];
      t1 *= t1;
      n1 = t1 * t1 * (g1[0] * x1 + g1[1] * y1);
    }

    let n2 = 0.0;
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0.0) {
      const g2 = GRAD2[this.permMod12[ii + 1 + this.perm[jj + 1]]];
      t2 *= t2;
      n2 = t2 * t2 * (g2[0] * x2 + g2[1] * y2);
    }

    const val = 70.0 * (n0 + n1 + n2);
    if (val > 1.0) return 1.0;
    if (val < -1.0) return -1.0;
    return val;
  }

  /**
   * Normalized multi-octave Fractal Brownian Motion in [-1, 1].
   */
  fbm(x, y, octaves = 4, lacunarity = 2.0, gain = 0.5) {
    let sum = 0.0;
    let amplitude = 1.0;
    let frequency = 1.0;
    let maxAmplitude = 0.0;

    for (let i = 0; i < octaves; i++) {
      sum += this.noise2D(x * frequency, y * frequency) * amplitude;
      maxAmplitude += amplitude;
      frequency *= lacunarity;
      amplitude *= gain;
    }

    return maxAmplitude > 0.0 ? sum / maxAmplitude : 0.0;
  }

  /**
   * Normalized FBM remapped to [0, 1].
   */
  fbm01(x, y, octaves = 4, lacunarity = 2.0, gain = 0.5) {
    return this.fbm(x, y, octaves, lacunarity, gain) * 0.5 + 0.5;
  }

  /**
   * Normalized ridged multifractal noise in [0, 1] for ridges and peaks.
   */
  ridged(x, y, octaves = 3, lacunarity = 2.0, gain = 0.5) {
    let sum = 0.0;
    let amplitude = 1.0;
    let frequency = 1.0;
    let maxAmplitude = 0.0;

    for (let i = 0; i < octaves; i++) {
      const n = 1.0 - Math.abs(this.noise2D(x * frequency, y * frequency));
      sum += n * n * amplitude;
      maxAmplitude += amplitude;
      frequency *= lacunarity;
      amplitude *= gain;
    }

    return maxAmplitude > 0.0 ? sum / maxAmplitude : 0.0;
  }
}
