import * as THREE from 'three';
import { TAU } from '../core/math.js';

const _c = new THREE.Color();

/** sRGB hex -> linear [r, g, b] (vertex colours are stored linear). */
export function lin(hex) {
  _c.set(hex);
  return [_c.r, _c.g, _c.b];
}
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scalec = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

/**
 * Indexed mesh builder for authored flora. Every vertex carries colour, uv, a wind-sway weight
 * (object-space metres at the tip) and a glow weight used by the plant shader.
 */
export class Geo {
  constructor() {
    this.p = [];
    this.c = [];
    this.uv = [];
    this.sw = [];
    this.gl = [];
    this.i = [];
    this.n = 0;
    this.seams = [];
  }

  v(x, y, z, col, u = 0, v = 0, sway = 0, glow = 0) {
    this.p.push(x, y, z);
    this.c.push(col[0], col[1], col[2]);
    this.uv.push(u, v);
    this.sw.push(sway);
    this.gl.push(glow);
    return this.n++;
  }

  tri(a, b, c) {
    this.i.push(a, b, c);
  }

  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }

  get triangles() {
    return this.i.length / 3;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sw, 1));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.gl, 1));
    g.setIndex(this.i);
    g.computeVertexNormals();
    // Average normals across duplicated seam vertices so tubes shade continuously.
    const n = g.attributes.normal;
    for (const [a, b] of this.seams) {
      const x = n.getX(a) + n.getX(b);
      const y = n.getY(a) + n.getY(b);
      const z = n.getZ(a) + n.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l);
      n.setXYZ(b, x / l, y / l, z / l);
    }
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const _T = new THREE.Vector3();
const _N = new THREE.Vector3();
const _B = new THREE.Vector3();
const _ref = new THREE.Vector3();
const _h = new THREE.Vector3();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const _P = new THREE.Vector3();

/** Swept tube along a polyline. radius and colour are functions of t (0..1 along the path). */
export function tube(geo, pts, radius, segs, colorAt, o = {}) {
  const n = pts.length;
  const rings = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = pts[Math.max(i - 1, 0)];
    const b = pts[Math.min(i + 1, n - 1)];
    _T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    if (Math.abs(_T.y) > 0.92) _ref.set(1, 0, 0);
    else _ref.set(0, 1, 0);
    _N.crossVectors(_T, _ref).normalize();
    _B.crossVectors(_T, _N).normalize();
    const r = typeof radius === 'function' ? radius(t) : radius;
    const ring = [];
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * TAU;
      const rr = o.shape ? r * o.shape(ang, t) : r;
      const cx = Math.cos(ang) * rr;
      const sy = Math.sin(ang) * rr;
      const p = pts[i];
      ring.push(
        geo.v(
          p[0] + _N.x * cx + _B.x * sy,
          p[1] + _N.y * cx + _B.y * sy,
          p[2] + _N.z * cx + _B.z * sy,
          colorAt(t, ang),
          s / segs,
          t * (o.vScale || 1),
          o.sway ? o.sway(t) : 0,
          o.glow ? o.glow(t) : 0
        )
      );
    }
    geo.seams.push([ring[0], ring[segs]]);
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < segs; s++) geo.quad(rings[i][s], rings[i][s + 1], rings[i + 1][s + 1], rings[i + 1][s]);
  }
  if (o.cap) {
    const last = pts[n - 1];
    const c = geo.v(last[0], last[1], last[2], colorAt(1, 0), 0.5, o.vScale || 1, o.sway ? o.sway(1) : 0, o.glow ? o.glow(1) : 0);
    for (let s = 0; s < segs; s++) geo.tri(rings[n - 1][s], rings[n - 1][s + 1], c);
  }
}

/** Tube with one flat colour band per segment (crisp stripes). */
export function bandedTube(geo, pts, radius, segs, colorBand, o = {}) {
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const pair = [];
    for (let e = 0; e < 2; e++) {
      const k = i + e;
      const t = k / (n - 1);
      const a = pts[Math.max(k - 1, 0)];
      const b = pts[Math.min(k + 1, n - 1)];
      _T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (Math.abs(_T.y) > 0.92) _ref.set(1, 0, 0);
      else _ref.set(0, 1, 0);
      _N.crossVectors(_T, _ref).normalize();
      _B.crossVectors(_T, _N).normalize();
      const r = radius(t);
      const col = colorBand(i);
      const ring = [];
      for (let s = 0; s <= segs; s++) {
        const ang = (s / segs) * TAU;
        const cx = Math.cos(ang) * r;
        const sy = Math.sin(ang) * r;
        const p = pts[k];
        ring.push(
          geo.v(
            p[0] + _N.x * cx + _B.x * sy,
            p[1] + _N.y * cx + _B.y * sy,
            p[2] + _N.z * cx + _B.z * sy,
            col,
            s / segs,
            t,
            o.sway ? o.sway(t) : 0,
            o.glow ? o.glow(i) : 0
          )
        );
      }
      geo.seams.push([ring[0], ring[segs]]);
      pair.push(ring);
    }
    for (let s = 0; s < segs; s++) geo.quad(pair[0][s], pair[0][s + 1], pair[1][s + 1], pair[1][s]);
  }
}

/** Ellipsoid. colorAt(ny) receives the normalised height (-1..1). */
export function sphere(geo, cx, cy, cz, r, segW, segH, colorAt, o = {}) {
  const sy = o.scaleY || 1;
  const rows = [];
  for (let j = 0; j <= segH; j++) {
    const ph = (j / segH) * Math.PI;
    const row = [];
    for (let i = 0; i <= segW; i++) {
      const th = (i / segW) * TAU;
      const nx = Math.sin(ph) * Math.cos(th);
      const ny = Math.cos(ph);
      const nz = Math.sin(ph) * Math.sin(th);
      row.push(geo.v(cx + nx * r, cy + ny * r * sy, cz + nz * r, colorAt(ny), i / segW, j / segH, o.sway || 0, o.glow || 0));
    }
    geo.seams.push([row[0], row[segW]]);
    rows.push(row);
  }
  for (let j = 0; j < segH; j++) {
    for (let i = 0; i < segW; i++) geo.quad(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]);
  }
}

/**
 * Broad leaf blade: a folded, arching strip. az is the heading, pitch0 the launch elevation,
 * droop how far it bends down along its length, fold the V cross-section.
 */
export function leaf(geo, origin, az, pitch0, len, width, droop, fold, colorAt, o = {}) {
  const nL = o.segsL || 8;
  const nW = o.segsW || 2;
  const sway = o.sway ?? 0.3;
  const wave = o.wave ?? 0.06;
  _h.set(Math.cos(az), 0, Math.sin(az));
  _s.set(-Math.sin(az), 0, Math.cos(az));
  _P.set(origin[0], origin[1], origin[2]);
  const step = len / nL;
  const rows = [];
  for (let j = 0; j <= nL; j++) {
    const t = j / nL;
    const pitch = pitch0 - droop * Math.pow(t, 1.4);
    _d.copy(_h).multiplyScalar(Math.cos(pitch));
    _d.y = Math.sin(pitch);
    _n.crossVectors(_s, _d).normalize();
    const w = width * 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.8);
    const row = [];
    for (let k = 0; k <= nW; k++) {
      const u = -1 + (2 * k) / nW;
      const lift = fold * Math.abs(u) * w + wave * Math.sin(t * 13 + u * 2.2) * Math.abs(u) * w;
      row.push(
        geo.v(
          _P.x + _s.x * u * w + _n.x * lift,
          _P.y + _s.y * u * w + _n.y * lift,
          _P.z + _s.z * u * w + _n.z * lift,
          colorAt(t, u),
          u * 0.5 + 0.5,
          t,
          sway * Math.pow(t, 1.6),
          o.glow ? o.glow(t, u) : 0
        )
      );
    }
    rows.push(row);
    _P.addScaledVector(_d, step);
  }
  for (let j = 0; j < nL; j++) {
    for (let k = 0; k < nW; k++) geo.quad(rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]);
  }
}

/** Feathery frond: a thin rachis with a pair of leaflet triangles at each station. */
export function frond(geo, origin, az, pitch0, len, droop, leafletLen, nPairs, colorAt, o = {}) {
  const sway = o.sway ?? 0.25;
  _h.set(Math.cos(az), 0, Math.sin(az));
  _s.set(-Math.sin(az), 0, Math.cos(az));
  _P.set(origin[0], origin[1], origin[2]);
  const step = len / nPairs;
  const spine = [];
  for (let j = 0; j <= nPairs; j++) {
    const t = j / nPairs;
    const pitch = pitch0 - droop * Math.pow(t, 1.3);
    _d.copy(_h).multiplyScalar(Math.cos(pitch));
    _d.y = Math.sin(pitch);
    spine.push([_P.x, _P.y, _P.z, _d.x, _d.y, _d.z, t, sway * Math.pow(t, 1.5)]);
    _P.addScaledVector(_d, step);
  }
  const gl = o.glow ? o.glow : () => 0;
  for (let j = 1; j < nPairs; j++) {
    const a = spine[j];
    const b = spine[j - 1];
    const t = a[6];
    const L = leafletLen * Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * t)), 0.55);
    for (const side of [-1, 1]) {
      const A = geo.v(a[0], a[1], a[2], colorAt(t, 0), 0.5, t, a[7], gl(t));
      const B = geo.v(b[0], b[1], b[2], colorAt(b[6], 0), 0.5, b[6], b[7], gl(b[6]));
      const T = geo.v(
        a[0] + _s.x * side * L + a[3] * L * 0.45,
        a[1] - L * 0.3 + a[4] * L * 0.45,
        a[2] + _s.z * side * L + a[5] * L * 0.45,
        colorAt(t, side),
        0.5 + side * 0.5,
        t,
        a[7],
        gl(t)
      );
      if (side > 0) geo.tri(A, B, T);
      else geo.tri(A, T, B);
    }
  }
  // Rachis: a narrow ribbon along the spine.
  const rw = o.rachis || 0.03;
  let prev = null;
  for (let j = 0; j <= nPairs; j++) {
    const p = spine[j];
    const w = rw * (1 - 0.6 * p[6]);
    const col = colorAt(p[6], 0);
    const cur = [geo.v(p[0] - _s.x * w, p[1], p[2] - _s.z * w, col, 0, p[6], p[7], gl(p[6])), geo.v(p[0] + _s.x * w, p[1], p[2] + _s.z * w, col, 1, p[6], p[7], gl(p[6]))];
    if (prev) geo.quad(prev[0], prev[1], cur[1], cur[0]);
    prev = cur;
  }
}
