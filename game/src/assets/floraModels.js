import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Noise, mulberry32 } from '../core/noise.js';
import { TAU, mix } from '../core/math.js';
import { Geo, tube, bandedTube, sphere, leaf, frond, lin, mixc } from './geo.js';

/** Braided-trunk frond tree: the signature plant of the art piece. */
export function buildFrondTree(seed) {
  const rnd = mulberry32(seed);
  const trunk = new Geo();
  const leaves = new Geo();
  const H = 9.5 + rnd() * 4.5;
  const stems = seed % 3 === 0 ? 3 : 2;
  const baseR = 0.26 + rnd() * 0.06;
  const leanX = (rnd() - 0.5) * 1.8;
  const leanZ = (rnd() - 0.5) * 1.8;
  // The bark texture carries the colour; vertex colour is only a moss tint.
  const tintA = [0.5, 0.5, 0.44];
  const tintB = [1.0, 1.0, 0.86];
  const center = (t) => [leanX * t * t, t * H, leanZ * t * t];

  for (let k = 0; k < stems; k++) {
    const phase = (k / stems) * TAU + rnd() * 0.6;
    const turns = 1.1 + rnd() * 0.7;
    const off = 0.34 * (0.8 + rnd() * 0.4);
    const pts = [];
    const segs = 10;
    for (let j = 0; j <= segs; j++) {
      const t = j / segs;
      const c = center(t);
      const sp = off * (1 - 0.72 * t);
      const a = phase + t * turns * TAU;
      pts.push([c[0] + Math.cos(a) * sp, c[1], c[2] + Math.sin(a) * sp]);
    }
    tube(
      trunk,
      pts,
      (t) => baseR * (1.5 - 0.85 * t) * (t < 0.1 ? 1 + (0.1 - t) * 5 : 1),
      6,
      (t, ang) => mixc(tintA, tintB, 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(ang * 3 + t * 17 + k * 2))),
      { shape: (ang, t) => 1 + 0.16 * Math.sin(3 * ang + t * 11 + k), vScale: H / 2.4, sway: (t) => 0.1 * t * t, cap: true }
    );
  }

  const count = 22 + Math.floor(rnd() * 6);
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1);
    const t = 0.42 + 0.58 * Math.pow(f, 0.85);
    const c = center(t);
    const az = i * 2.39996 + rnd() * 0.5;
    const pitch0 = mix(0.05, 1.2, f) + (rnd() - 0.5) * 0.3;
    const len = (3.0 + rnd() * 1.5) * (1 - 0.22 * f);
    const k = 0.85 + rnd() * 0.3;
    leaf(leaves, [c[0] + Math.cos(az) * 0.25, c[1], c[2] + Math.sin(az) * 0.25], az, pitch0, len, len * 0.4, 0.9 + rnd() * 0.7, 0.2, () => [k, k, k], {
      segsL: 7,
      segsW: 2,
      sway: 0.34,
      wave: 0.07
    });
  }
  return { trunk: trunk.build(), leaves: leaves.build(), height: H, radius: baseR * 2.3 };
}

/** Fan palm. detail 1 for the playable area, 0 for the distant ridges. */
export function buildPalm(seed, detail = 1) {
  const rnd = mulberry32(seed);
  const g = new Geo();
  const H = 5 + rnd() * 4;
  const bendX = (rnd() - 0.5) * 2.2;
  const bendZ = (rnd() - 0.5) * 2.2;
  const hs = detail ? 6 : 3;
  const pts = [];
  for (let j = 0; j <= hs; j++) {
    const t = j / hs;
    pts.push([bendX * t * t, H * t, bendZ * t * t]);
  }
  const barkA = lin(0x4a3f33);
  const barkB = lin(0x6e6252);
  tube(g, pts, (t) => 0.24 - 0.1 * t + (t < 0.12 ? (0.12 - t) * 1.2 : 0), detail ? 5 : 3, (t) => mixc(barkA, barkB, 0.5 + 0.5 * Math.sin(t * 40)), {
    vScale: H / 1.5,
    sway: (t) => 0.16 * t * t
  });
  const top = pts[hs];
  const nf = detail ? 12 : 7;
  const cA = lin(0x123a2e);
  const cB = lin(0x2f6a4a);
  const cTip = lin(0x7a9a52);
  for (let i = 0; i < nf; i++) {
    const f = i / (nf - 1);
    const az = i * 2.39996 + rnd() * 0.4;
    const pitch0 = mix(1.25, -0.1, f) + (rnd() - 0.5) * 0.2;
    const len = 2.7 + rnd() * 0.9;
    frond(g, top, az, pitch0, len, 1.2 + rnd() * 0.6, 0.85, detail ? 10 : 4, (t) => mixc(mixc(cA, cB, t), cTip, Math.pow(t, 3) * 0.6), { sway: 0.3 });
  }
  return { geo: g.build(), height: H };
}

/** Juvenile fan palm: a ground rosette of fronds. */
export function buildRosette(seed) {
  const rnd = mulberry32(seed);
  const g = new Geo();
  const cA = lin(0x16402f);
  const cB = lin(0x3a7a50);
  const cTip = lin(0x86a05a);
  for (let i = 0; i < 6; i++) {
    const az = i * 2.39996 + rnd() * 0.5;
    const len = 1.0 + rnd() * 0.5;
    frond(g, [Math.cos(az) * 0.03, 0.02, Math.sin(az) * 0.03], az, 0.95 + rnd() * 0.3, len, 1.4 + rnd() * 0.5, 0.42, 7, (t) => mixc(mixc(cA, cB, t), cTip, t * t * 0.6), {
      sway: 0.12
    });
  }
  return g.build();
}

/** Lantern bulb: thin stem, calyx and one glowing sphere. */
export function buildBulb(seed) {
  const rnd = mulberry32(seed);
  const g = new Geo();
  const h = 0.4 + rnd() * 0.32;
  const lx = (rnd() - 0.5) * 0.22;
  const lz = (rnd() - 0.5) * 0.22;
  const pts = [];
  for (let j = 0; j <= 3; j++) {
    const t = j / 3;
    pts.push([lx * t * t, h * t, lz * t * t]);
  }
  const stem = lin(0x5a2a22);
  const stem2 = lin(0x8a4a2a);
  tube(g, pts, (t) => 0.016 - 0.005 * t, 3, (t) => mixc(stem, stem2, t), { sway: (t) => 0.05 * t * t });
  const top = pts[3];
  tube(
    g,
    [
      [top[0], top[1] - 0.01, top[2]],
      [top[0], top[1] + 0.035, top[2]]
    ],
    (t) => 0.014 + 0.04 * t,
    3,
    () => lin(0x7a3a1e),
    { sway: () => 0.05 }
  );
  const r = 0.07 + rnd() * 0.03;
  const warm = [1.0, 0.78, 0.3];
  const hot = [1.0, 0.92, 0.62];
  sphere(g, top[0], top[1] + 0.035 + r * 0.85, top[2], r, 5, 3, (ny) => mixc(warm, hot, Math.max(0, ny) * 0.7), { sway: 0.05, glow: 1, scaleY: 1.05 });
  return g.build();
}

/** Gilt fern. */
export function buildFern(seed) {
  const rnd = mulberry32(seed);
  const g = new Geo();
  const nf = 7;
  const cA = lin(0x5c5a14);
  const cB = lin(0x9a8a1e);
  const cTip = lin(0xd0a83a);
  for (let i = 0; i < nf; i++) {
    const az = i * 2.39996 + rnd() * 0.5;
    const len = 0.85 + rnd() * 0.5;
    frond(g, [Math.cos(az) * 0.03, 0.02, Math.sin(az) * 0.03], az, 0.85 + rnd() * 0.4, len, 1.5 + rnd() * 0.5, 0.28, 8, (t) => mixc(mixc(cA, cB, t), cTip, t * t * 0.7), {
      sway: 0.1
    });
  }
  return g.build();
}

/** Ember coral: a branching colony of slender tubes with pale, faintly glowing tips. */
export function buildCoral(seed) {
  const rnd = mulberry32(seed);
  const g = new Geo();
  const cBase = lin(0x8a2c14);
  const cMid = lin(0xd8582a);
  const cTip = lin(0xf6d2a0);

  const branch = (start, dir, len, radius, depth) => {
    const pts = [];
    let p = start.slice();
    let d = dir.slice();
    const segs = 2;
    for (let j = 0; j <= segs; j++) {
      pts.push(p.slice());
      d[0] += (rnd() - 0.5) * 0.35;
      d[1] += 0.1;
      d[2] += (rnd() - 0.5) * 0.35;
      const l = Math.hypot(d[0], d[1], d[2]);
      d = [d[0] / l, d[1] / l, d[2] / l];
      p = [p[0] + (d[0] * len) / segs, p[1] + (d[1] * len) / segs, p[2] + (d[2] * len) / segs];
    }
    const tipness = 1 - depth / 2;
    tube(
      g,
      pts,
      (t) => radius * (1 - 0.4 * t),
      3,
      (t) => mixc(mixc(cBase, cMid, Math.min(1, tipness + t * 0.5)), cTip, t * t * tipness),
      { sway: (t) => 0.015 * (tipness + t), glow: (t) => 0.22 * t * tipness, cap: true }
    );
    if (depth > 0) {
      for (let k = 0; k < 2; k++) {
        const a = rnd() * TAU;
        const nd = [d[0] + Math.cos(a) * 0.75, d[1] + 0.25, d[2] + Math.sin(a) * 0.75];
        const l = Math.hypot(nd[0], nd[1], nd[2]);
        branch(p, [nd[0] / l, nd[1] / l, nd[2] / l], len * 0.72, radius * 0.64, depth - 1);
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + rnd();
    branch([Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], 0.45 + rnd() * 0.3, 0.024, 2);
  }
  return g.build();
}

/** Fluted bulb: a rosette of striped horns. */
export function buildFluted(seed) {
  const rnd = mulberry32(seed);
  const g = new Geo();
  const dark = lin(0x1c1230);
  const light = lin(0xa58ad0);
  const horns = 5;
  for (let k = 0; k < horns; k++) {
    const az = (k / horns) * TAU + rnd() * 0.4;
    const h = 0.34 + rnd() * 0.28;
    const out = 0.1 + rnd() * 0.12;
    const pts = [];
    const segs = 8;
    for (let j = 0; j <= segs; j++) {
      const t = j / segs;
      const r = out * t * t;
      pts.push([Math.cos(az) * (0.03 + r), h * t, Math.sin(az) * (0.03 + r)]);
    }
    bandedTube(
      g,
      pts,
      (t) => 0.085 * Math.pow(1 - t, 0.75) * (0.75 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.6))) + 0.012,
      4,
      (band) => (band % 2 === 0 ? dark : light),
      { sway: (t) => 0.03 * t, glow: (band) => (band % 2 === 0 ? 0 : 0.3) }
    );
  }
  return g.build();
}

/** Violet sward clump. Normals are bent upward so the meadow shades like its ground. */
export function buildGrass(seed, blades = 3) {
  const rnd = mulberry32(seed);
  const g = new Geo();
  const base = lin(0x3a2450);
  const mid = lin(0x6a3f88);
  const tip = lin(0xb478c0);
  for (let b = 0; b < blades; b++) {
    const a = rnd() * TAU;
    const r = Math.sqrt(rnd()) * 0.2;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const h = 0.24 + rnd() * 0.18;
    const w = 0.03 + rnd() * 0.015;
    const face = rnd() * TAU;
    const sx = Math.cos(face);
    const sz = Math.sin(face);
    const lean = (rnd() - 0.5) * 0.22;
    const lz = (rnd() - 0.5) * 0.22;
    const rows = [];
    for (let j = 0; j < 3; j++) {
      const t = j / 2;
      const ww = j === 2 ? 0 : w * (1 - t * 0.55);
      const x = bx + lean * t * t;
      const y = h * t;
      const z = bz + lz * t * t;
      const col = j === 0 ? base : j === 1 ? mid : tip;
      const sw = 0.11 * t * t;
      const gl = j === 2 ? 0.12 : 0;
      rows.push([g.v(x - sx * ww, y, z - sz * ww, col, 0, t, sw, gl), g.v(x + sx * ww, y, z + sz * ww, col, 1, t, sw, gl)]);
    }
    g.quad(rows[0][0], rows[0][1], rows[1][1], rows[1][0]);
    g.tri(rows[1][0], rows[1][1], rows[2][0]);
  }
  const geo = g.build();
  const n = geo.attributes.normal;
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i) * 0.35;
    const y = Math.abs(n.getY(i)) * 0.35 + 0.8;
    const z = n.getZ(i) * 0.35;
    const l = Math.hypot(x, y, z);
    n.setXYZ(i, x / l, y / l, z / l);
  }
  return geo;
}

/** Near-field sward: more, finer blades that only exist close to the player. */
export function buildGrassNear(seed) {
  const rnd = mulberry32(seed);
  const g = new Geo();
  const base = lin(0x3a2450);
  const tip = lin(0xb478c0);
  for (let b = 0; b < 6; b++) {
    const a = rnd() * TAU;
    const r = Math.sqrt(rnd()) * 0.24;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const h = 0.16 + rnd() * 0.18;
    const w = 0.016 + rnd() * 0.01;
    const face = rnd() * TAU;
    const sx = Math.cos(face);
    const sz = Math.sin(face);
    const lx = (rnd() - 0.5) * 0.16;
    const lz = (rnd() - 0.5) * 0.16;
    const wt = w * 0.3;
    const a0 = g.v(bx - sx * w, 0, bz - sz * w, base, 0, 0, 0, 0);
    const a1 = g.v(bx + sx * w, 0, bz + sz * w, base, 1, 0, 0, 0);
    const t0 = g.v(bx + lx - sx * wt, h, bz + lz - sz * wt, tip, 0, 1, 0.07, 0.12);
    const t1 = g.v(bx + lx + sx * wt, h, bz + lz + sz * wt, tip, 1, 1, 0.07, 0.12);
    g.quad(a0, a1, t1, t0);
  }
  const geo = g.build();
  const n = geo.attributes.normal;
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i) * 0.35;
    const y = Math.abs(n.getY(i)) * 0.35 + 0.8;
    const z = n.getZ(i) * 0.35;
    const l = Math.hypot(x, y, z);
    n.setXYZ(i, x / l, y / l, z / l);
  }
  return geo;
}

/** Stillwater reed: tall blades with two luminous seed heads. */
export function buildReed(seed) {
  const rnd = mulberry32(seed);
  const g = new Geo();
  const base = lin(0x123a34);
  const tipc = lin(0x4a8a6a);
  const head = lin(0xe060a0);
  for (let b = 0; b < 4; b++) {
    const a = rnd() * TAU;
    const r = rnd() * 0.12;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const h = 1.1 + rnd() * 0.8;
    const w = 0.024;
    const face = rnd() * TAU;
    const sx = Math.cos(face);
    const sz = Math.sin(face);
    const lx = (rnd() - 0.5) * 0.4;
    const lz = (rnd() - 0.5) * 0.4;
    const rows = [];
    for (let j = 0; j < 4; j++) {
      const t = j / 3;
      const ww = j === 3 ? 0 : w * (1 - t * 0.5);
      const x = bx + lx * t * t;
      const y = h * t;
      const z = bz + lz * t * t;
      const col = mixc(base, tipc, t);
      const sw = 0.22 * t * t;
      rows.push([g.v(x - sx * ww, y, z - sz * ww, col, 0, t, sw, 0), g.v(x + sx * ww, y, z + sz * ww, col, 1, t, sw, 0)]);
    }
    g.quad(rows[0][0], rows[0][1], rows[1][1], rows[1][0]);
    g.quad(rows[1][0], rows[1][1], rows[2][1], rows[2][0]);
    g.tri(rows[2][0], rows[2][1], rows[3][0]);
    if (b < 2) sphere(g, bx + lx, h + 0.09, bz + lz, 0.035, 4, 3, () => head, { scaleY: 3.2, sway: 0.22, glow: 0.7 });
  }
  return g.build();
}

const rockNoise = new Noise(777);

/** Boulder: a displaced icosphere, smooth-shaded, tinted with moss on its upward faces. */
export function buildRock(seed, detail) {
  const rnd = mulberry32(seed);
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const pos = g.attributes.position;
  const ox = rnd() * 50;
  const oy = rnd() * 50;
  const sx = 0.8 + rnd() * 0.5;
  const sy = 0.55 + rnd() * 0.35;
  const sz = 0.8 + rnd() * 0.5;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const a = rockNoise.fbm(x * 1.3 + ox + z * 0.7, y * 1.3 + oy - z * 0.9, 3);
    const b = rockNoise.ridged(x * 2.6 + oy, z * 2.6 + ox + y * 1.7, 3);
    const k = 1 + 0.3 * a + 0.22 * (b - 0.5);
    x *= k * sx;
    y *= k * sy;
    z *= k * sz;
    if (y < -0.25 * sy) y = -0.25 * sy + (y + 0.25 * sy) * 0.25;
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const nor = g.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const rock = [1.0, 0.96, 0.92];
  const moss = [0.46, 0.56, 0.22];
  const dark = [0.42, 0.4, 0.38];
  for (let i = 0; i < pos.count; i++) {
    const ny = nor.getY(i);
    const m = Math.min(1, Math.max(0, (ny - 0.45) / 0.4));
    const d = Math.min(1, Math.max(0, (-ny + 0.1) / 0.7));
    const c = mixc(mixc(rock, moss, m * 0.85), dark, d * 0.8);
    col[i * 3] = c[0];
    col[i * 3 + 1] = c[1];
    col[i * 3 + 2] = c[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
