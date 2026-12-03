import * as THREE from 'three';
import { Noise } from '../core/noise.js';
import { clamp, mix, smoothstep } from '../core/math.js';

const N = new Noise(4242);

function finish(tex, { srgb = true, aniso = 8, repeat = true } = {}) {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/** Tileable colour texture from a function (u, v) -> sRGB triple in 0..1. */
function tileTex(size, fn, opts) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = fn(x / size, y / size);
      const k = (y * size + x) * 4;
      data[k] = clamp(c[0], 0, 1) * 255;
      data[k + 1] = clamp(c[1], 0, 1) * 255;
      data[k + 2] = clamp(c[2], 0, 1) * 255;
      data[k + 3] = 255;
    }
  }
  return finish(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), opts);
}

function normalFromHeight(w, hgt, h, strength, opts) {
  const data = new Uint8Array(w * hgt * 4);
  for (let y = 0; y < hgt; y++) {
    const ym = Math.max(y - 1, 0);
    const yp = Math.min(y + 1, hgt - 1);
    for (let x = 0; x < w; x++) {
      const xm = Math.max(x - 1, 0);
      const xp = Math.min(x + 1, w - 1);
      const dx = (h[y * w + xp] - h[y * w + xm]) * strength;
      const dy = (h[yp * w + x] - h[ym * w + x]) * strength;
      const l = Math.hypot(dx, dy, 1);
      const k = (y * w + x) * 4;
      data[k] = (-dx / l * 0.5 + 0.5) * 255;
      data[k + 1] = (-dy / l * 0.5 + 0.5) * 255;
      data[k + 2] = (1 / l * 0.5 + 0.5) * 255;
      data[k + 3] = 255;
    }
  }
  return finish(new THREE.DataTexture(data, w, hgt, THREE.RGBAFormat), { srgb: false, ...opts });
}

/** Tangent-space normal map from a tileable height function (wrapped at the edges). */
function normalTex(size, heightFn, strength, opts) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = heightFn(x / size, y / size);
  return normalFromHeight(size, size, h, strength, opts);
}

/** Broad-leaf blade: teal centre, magenta margin and veins, quilted between the veins. */
function leafTextures(aniso) {
  const W = 256;
  const H = 512;
  const col = new Uint8Array(W * H * 4);
  const hgt = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const v = y / (H - 1);
      const d = Math.abs(u - 0.5) * 2;
      const n = N.fbm(u * 6, v * 14, 4) * 0.5 + 0.5;
      const vv = v * 11 - Math.pow(d, 1.2) * 2.4 + (n - 0.5) * 0.5;
      const s = Math.abs(Math.sin(vv * Math.PI));
      const margin = smoothstep(0.55, 1.0, d + (n - 0.5) * 0.3);
      let r = mix(0.1, 0.24, n);
      let g = mix(0.36, 0.58, n);
      let b = mix(0.38, 0.52, n);
      r = mix(r, 0.72, margin * 0.9);
      g = mix(g, 0.24, margin * 0.9);
      b = mix(b, 0.4, margin * 0.9);
      const dark = 1 - 0.22 * smoothstep(0.3, 1.0, s);
      r *= dark;
      g *= dark;
      b *= dark;
      const vl = (1 - smoothstep(0.0, 0.09, s)) * (1 - 0.3 * margin);
      r = mix(r, 0.86, vl * 0.55);
      g = mix(g, 0.42, vl * 0.55);
      b = mix(b, 0.52, vl * 0.55);
      const mr = 1 - smoothstep(0.0, 0.045, d);
      r = mix(r, 0.96, mr);
      g = mix(g, 0.75, mr);
      b = mix(b, 0.7, mr);
      const k = (y * W + x) * 4;
      col[k] = clamp(r, 0, 1) * 255;
      col[k + 1] = clamp(g, 0, 1) * 255;
      col[k + 2] = clamp(b, 0, 1) * 255;
      col[k + 3] = 255;
      hgt[y * W + x] = smoothstep(0.0, 1.0, s) * 0.8 + mr * 0.6 - vl * 0.2;
    }
  }
  const map = finish(new THREE.DataTexture(col, W, H, THREE.RGBAFormat), { aniso, repeat: false });
  const normalMap = normalFromHeight(W, H, hgt, 5.0, { aniso, repeat: false });
  return { map, normalMap };
}

export function createTextures(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = {};

  tex.rock = tileTex(
    512,
    (u, v) => {
      const a = N.tfbm(u, v, 4, 5);
      const b = N.tfbm(u + 0.31, v + 0.77, 9, 4);
      const crack = Math.pow(1 - Math.abs(N.t2(u * 6 + b * 0.8, v * 6 - b * 0.6, 6)), 10);
      const l = clamp(0.5 + (a - 0.5) * 0.8 + (b - 0.5) * 0.35 - crack * 0.16, 0, 1);
      return [mix(0.27, 0.58, l) * 1.02, mix(0.25, 0.52, l), mix(0.23, 0.46, l)];
    },
    { aniso }
  );

  tex.moss = tileTex(
    256,
    (u, v) => {
      const a = N.tfbm(u, v, 5, 5);
      const b = N.tfbm(u + 0.5, v + 0.25, 16, 3);
      const l = clamp(0.5 + (a - 0.5) * 1.3 + (b - 0.5) * 0.6, 0, 1);
      return [mix(0.06, 0.26, l), mix(0.12, 0.34, l), mix(0.05, 0.12, l)];
    },
    { aniso }
  );

  tex.soil = tileTex(
    256,
    (u, v) => {
      const a = N.tfbm(u, v, 6, 4);
      const b = N.tfbm(u + 0.4, v + 0.1, 20, 3);
      const f = N.t2(u * 48, v * 96, 48, 96);
      const l = clamp(0.5 + (a - 0.5) * 1.0 + (b - 0.5) * 0.6 + f * 0.3, 0, 1);
      return [mix(0.13, 0.42, l), mix(0.06, 0.22, l), mix(0.18, 0.48, l)];
    },
    { aniso }
  );

  tex.sand = tileTex(
    256,
    (u, v) => {
      const a = N.tfbm(u, v, 6, 4);
      const peb = N.tfbm(u, v, 24, 2);
      const l = clamp(0.5 + (a - 0.5) * 0.8 + (peb - 0.5) * 0.7, 0, 1);
      return [mix(0.16, 0.5, l), mix(0.24, 0.55, l), mix(0.24, 0.5, l)];
    },
    { aniso }
  );

  tex.bark = tileTex(
    256,
    (u, v) => {
      const a = N.tfbm(u, v, 14, 4, 3);
      const b = N.tfbm(u + 0.3, v + 0.6, 32, 3, 6);
      const l = clamp(0.5 + (a - 0.5) * 1.3 + (b - 0.5) * 0.5, 0, 1);
      return [mix(0.16, 0.62, l), mix(0.17, 0.62, l), mix(0.09, 0.28, l)];
    },
    { aniso }
  );

  tex.detailN = normalTex(256, (u, v) => N.tfbm(u, v, 8, 5) + 0.5 * N.tfbm(u, v, 32, 3), 9, { aniso });
  tex.waterN = normalTex(256, (u, v) => N.tfbm(u, v, 6, 4), 5, { aniso });

  const leaf = leafTextures(aniso);
  tex.leaf = leaf.map;
  tex.leafN = leaf.normalMap;
  return tex;
}
