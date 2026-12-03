export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GX = [1, -1, 1, -1, 1, -1, 0, 0];
const GY = [1, 1, -1, -1, 0, 0, 1, -1];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Seeded 2D gradient noise with tileable variants. */
export class Noise {
  constructor(seed = 1) {
    const rnd = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  /** Perlin noise, roughly in [-1, 1]. */
  n2(x, y) {
    const P = this.perm;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;
    const u = fade(xf);
    const v = fade(yf);
    const a = P[P[X] + Y] & 7;
    const b = P[P[X + 1] + Y] & 7;
    const c = P[P[X] + Y + 1] & 7;
    const d = P[P[X + 1] + Y + 1] & 7;
    const n00 = GX[a] * xf + GY[a] * yf;
    const n10 = GX[b] * (xf - 1) + GY[b] * yf;
    const n01 = GX[c] * xf + GY[c] * (yf - 1);
    const n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
    const top = n00 + (n10 - n00) * u;
    const bot = n01 + (n11 - n01) * u;
    return (top + (bot - top) * v) * 0.9;
  }

  /** Tileable Perlin noise: the lattice repeats every perX / perY cells (each <= 256). */
  t2(x, y, perX, perY = perX) {
    const P = this.perm;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = ((xi % perX) + perX) % perX;
    const Y = ((yi % perY) + perY) % perY;
    const X1 = (X + 1) % perX;
    const Y1 = (Y + 1) % perY;
    const u = fade(xf);
    const v = fade(yf);
    const a = P[P[X] + Y] & 7;
    const b = P[P[X1] + Y] & 7;
    const c = P[P[X] + Y1] & 7;
    const d = P[P[X1] + Y1] & 7;
    const n00 = GX[a] * xf + GY[a] * yf;
    const n10 = GX[b] * (xf - 1) + GY[b] * yf;
    const n01 = GX[c] * xf + GY[c] * (yf - 1);
    const n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
    const top = n00 + (n10 - n00) * u;
    const bot = n01 + (n11 - n01) * u;
    return (top + (bot - top) * v) * 0.9;
  }

  /** Fractal noise, roughly in [-1, 1]. */
  fbm(x, y, oct = 4, lac = 2.0, gain = 0.5) {
    let amp = 1;
    let f = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * this.n2(x * f + i * 17.31, y * f - i * 9.17);
      norm += amp;
      amp *= gain;
      f *= lac;
    }
    return (sum / norm) * 1.7;
  }

  /** Ridged fractal noise in [0, 1]. */
  ridged(x, y, oct = 4) {
    let amp = 1;
    let f = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < oct; i++) {
      const n = 1 - Math.abs(this.n2(x * f + i * 31.7, y * f + i * 12.9));
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      f *= 2.05;
    }
    return sum / norm;
  }

  /** Tileable fractal noise in [0, 1]. u, v in [0, 1); per = base lattice period. */
  tfbm(u, v, per, oct = 4, perY = per) {
    let amp = 1;
    let f = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * this.t2(u * per * f + i * 3.0, v * perY * f + i * 7.0, per * f, perY * f);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return saturate01(0.5 + (sum / norm) * 0.85);
  }
}

function saturate01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
