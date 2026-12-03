import * as THREE from 'three';
import { mulberry32, Noise } from '../core/noise.js';
import { TAU, smoothstep } from '../core/math.js';
import { OVERLOOK, STREAM, streamDist, cliffDepth } from '../world/terrain.js';
import { buildFrondTree, buildPalm, buildRosette, buildBulb, buildFern, buildCoral, buildFluted, buildGrass, buildGrassNear, buildReed, buildRock } from './floraModels.js';
import { plantMaterial, rockMaterial } from './materials.js';

/** Circle colliders in a spatial hash (tree trunks, boulders). */
export class Colliders {
  constructor(cell = 6) {
    this.cell = cell;
    this.map = new Map();
    this.list = [];
  }

  key(cx, cz) {
    return (cx + 512) * 2048 + (cz + 512);
  }

  add(x, z, r, top) {
    const c = { x, z, r, top };
    this.list.push(c);
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    let a = this.map.get(k);
    if (!a) this.map.set(k, (a = []));
    a.push(c);
  }

  near(x, z, cb) {
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const a = this.map.get(this.key(cx + dx, cz + dz));
        if (a) for (const c of a) cb(c);
      }
    }
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();
const _col = new THREE.Color();

/** One InstancedMesh from a list of { x, y, z, yaw, scale, sy, tiltX, tiltZ, c }. */
function instanced(geo, mat, items, { cast = false, receive = true, colors = false } = {}) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(items.length, 1));
  mesh.count = items.length;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    _e.set(it.tiltX || 0, it.yaw || 0, it.tiltZ || 0, 'YXZ');
    _q.setFromEuler(_e);
    _s.set(it.scale, it.scale * (it.sy || 1), it.scale);
    _p.set(it.x, it.y, it.z);
    mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    if (colors) mesh.setColorAt(i, _col.setRGB(it.c[0], it.c[1], it.c[2]));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (colors && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  mesh.computeBoundingSphere();
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** Instances grouped into square cells so small plants can be distance-culled. */
class CellSet {
  constructor(group, cellSize, viewDist) {
    this.group = group;
    this.size = cellSize;
    this.view = viewDist;
    this.cells = new Map();
  }

  add(item, x, z) {
    const cx = Math.floor(x / this.size);
    const cz = Math.floor(z / this.size);
    const k = (cx + 512) * 2048 + (cz + 512);
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = { cx, cz, items: [] }));
    c.items.push(item);
  }

  build(makeMesh) {
    for (const c of this.cells.values()) {
      c.mesh = makeMesh(c.items);
      c.mesh.visible = false;
      this.group.add(c.mesh);
    }
  }

  update(px, pz) {
    const reach = this.view + this.size * 0.71;
    for (const c of this.cells.values()) {
      const dx = (c.cx + 0.5) * this.size - px;
      const dz = (c.cz + 0.5) * this.size - pz;
      c.mesh.visible = Math.hypot(dx, dz) < reach;
    }
  }
}

/** The meadow streams in around the player: cells are built on demand and retired when far. */
class GrassField {
  constructor(group, terrain, geo, mat, density, cellSize, viewDist) {
    this.group = group;
    this.terrain = terrain;
    this.geo = geo;
    this.mat = mat;
    this.density = density;
    this.S = cellSize;
    this.view = viewDist;
    this.max = Math.ceil(cellSize * cellSize * density) + 8;
    this.cells = new Map();
  }

  key(cx, cz) {
    return (cx + 512) * 2048 + (cz + 512);
  }

  update(px, pz, budget) {
    const S = this.S;
    const R = Math.ceil(this.view / S) + 1;
    const ccx = Math.floor(px / S);
    const ccz = Math.floor(pz / S);
    for (const [k, c] of this.cells) {
      if (Math.abs(c.cx - ccx) > R || Math.abs(c.cz - ccz) > R) {
        this.group.remove(c.mesh);
        c.mesh.dispose();
        this.cells.delete(k);
      }
    }
    const cand = [];
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const cx = ccx + dx;
        const cz = ccz + dz;
        if (this.cells.has(this.key(cx, cz))) continue;
        const d = Math.hypot((cx + 0.5) * S - px, (cz + 0.5) * S - pz);
        if (d < this.view + S * 0.71) cand.push([d, cx, cz]);
      }
    }
    cand.sort((a, b) => a[0] - b[0]);
    let built = 0;
    for (const [, cx, cz] of cand) {
      if (built >= budget) break;
      this.buildCell(cx, cz);
      built++;
    }
    return built;
  }

  buildCell(cx, cz) {
    const S = this.S;
    const t = this.terrain;
    const x0 = cx * S;
    const z0 = cz * S;
    // Skip cells with no meadow at all (lake, cliffs, far hills).
    let any = false;
    for (let j = 0; j < 3 && !any; j++) {
      for (let i = 0; i < 3; i++) {
        if (t.meadowAt(x0 + (i + 0.5) * (S / 3), z0 + (j + 0.5) * (S / 3)) > 0.02) {
          any = true;
          break;
        }
      }
    }
    const mesh = new THREE.InstancedMesh(this.geo, this.mat, this.max);
    mesh.count = 0;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    if (any) {
      const rnd = mulberry32(((cx + 512) * 73856093) ^ ((cz + 512) * 19349663));
      const step = 1 / Math.sqrt(this.density);
      const m = mesh.instanceMatrix.array;
      const c = new Float32Array(this.max * 3);
      let n = 0;
      for (let gz = 0; gz < S; gz += step) {
        for (let gx = 0; gx < S; gx += step) {
          const x = x0 + gx + rnd() * step;
          const z = z0 + gz + rnd() * step;
          const w = t.meadowAt(x, z);
          if (w < 0.05 || rnd() > w) continue;
          const yaw = rnd() * TAU;
          const s = 0.8 + rnd() * 0.55;
          const sy = 0.75 + rnd() * 0.6;
          const cs = Math.cos(yaw) * s;
          const sn = Math.sin(yaw) * s;
          const k = n * 16;
          m[k] = cs;
          m[k + 1] = 0;
          m[k + 2] = -sn;
          m[k + 3] = 0;
          m[k + 4] = 0;
          m[k + 5] = s * sy;
          m[k + 6] = 0;
          m[k + 7] = 0;
          m[k + 8] = sn;
          m[k + 9] = 0;
          m[k + 10] = cs;
          m[k + 11] = 0;
          m[k + 12] = x;
          m[k + 13] = t.heightAt(x, z) - 0.02;
          m[k + 14] = z;
          m[k + 15] = 1;
          const hue = rnd();
          const lum = 0.8 + rnd() * 0.4;
          c[n * 3] = lum * (hue < 0.3 ? 1.25 : 0.95);
          c[n * 3 + 1] = lum * (hue > 0.7 ? 1.1 : 0.9);
          c[n * 3 + 2] = lum * (hue < 0.3 ? 1.05 : 1.2);
          n++;
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(c, 3);
      mesh.computeBoundingSphere();
    }
    mesh.visible = true;
    this.group.add(mesh);
    this.cells.set(this.key(cx, cz), { cx, cz, mesh });
  }
}

/**
 * Places every plant, rock and scan target in the valley and returns the scene group plus the
 * gameplay data (colliders, specimens) the rest of the game needs.
 */
export function populate({ terrain, tex, env, quality }) {
  const rnd = mulberry32(20261203);
  const noise = new Noise(31337);
  const group = new THREE.Group();
  group.name = 'flora';
  const colliders = new Colliders();
  const materials = [];
  const H = (x, z) => terrain.heightAt(x, z);
  const _n = new THREE.Vector3();
  const slopeY = (x, z) => terrain.normalAt(x, z, _n).y;
  const meadow = (x, z) => terrain.meadowAt(x, z);
  const farFrom = (list, x, z, d) => {
    for (const [px, pz] of list) if (Math.hypot(x - px, z - pz) < d) return false;
    return true;
  };
  const pick = (b) => ({ x: b.x0 + rnd() * (b.x1 - b.x0), z: b.z0 + rnd() * (b.z1 - b.z0) });

  const grassDensity = 4 * quality.density;
  const grassView = 38 + 18 * Math.min(1.3, quality.density);
  const mk = (o) => {
    const m = plantMaterial(env, o);
    materials.push(m);
    return m;
  };
  const mats = {
    bark: mk({ key: 'bark', map: tex.bark, roughness: 0.92, side: THREE.FrontSide, wind: 1 }),
    leaf: mk({ key: 'leaf', map: tex.leaf, normalMap: tex.leafN, normalScale: 0.9, roughness: 0.55, wind: 1, translucency: 1 }),
    palm: mk({ key: 'palm', roughness: 0.7, wind: 1, translucency: 0.5 }),
    fern: mk({ key: 'fern', roughness: 0.75, wind: 1, translucency: 0.6 }),
    bulb: mk({ key: 'bulb', roughness: 0.5, wind: 1, glow: 1.35 }),
    coral: mk({ key: 'coral', roughness: 0.8, wind: 1, glow: 1.3 }),
    fluted: mk({ key: 'fluted', roughness: 0.6, wind: 1, glow: 1.5 }),
    reed: mk({ key: 'reed', roughness: 0.7, wind: 1.3, glow: 1.5 }),
    grass: mk({ key: 'grass', roughness: 0.85, wind: 1.5, glow: 0.9, translucency: 0.35, fade: grassView, near: 19 }),
    grassNear: mk({ key: 'grass', roughness: 0.85, wind: 1.5, glow: 0.9, translucency: 0.35, fade: 30 })
  };
  const rockMat = rockMaterial(tex);
  const specimens = [];
  const addSpec = (species, x, z, r, range, yOff = 0.3) => specimens.push({ species, x, y: H(x, z) + yOff, z, r, range });
  const nearest = (items, x, z) => {
    let best = null;
    let bd = 1e9;
    for (const it of items) {
      const d = Math.hypot((it.x ?? it[0]) - x, (it.z ?? it[1]) - z);
      if (d < bd) {
        bd = d;
        best = it;
      }
    }
    return best;
  };

  // ---------- Frond trees ----------
  const treeSpots = [];
  const treeItems = [[], [], []];
  const addTree = (x, z, scale, variant) => {
    const y = H(x, z) - 0.15;
    treeItems[variant].push({ x, y, z, yaw: rnd() * TAU, scale, tiltX: (rnd() - 0.5) * 0.06, tiltZ: (rnd() - 0.5) * 0.06 });
    treeSpots.push([x, z]);
    colliders.add(x, z, 0.62 * scale, y + 6);
  };
  addTree(33, 135, 1.25, 0);
  addTree(31, 116, 0.8, 1);
  const treeBounds = { x0: -105, x1: 75, z0: -40, z1: 255 };
  for (let n = 0, tries = 0; n < 40 && tries < 6000; tries++) {
    const { x, z } = pick(treeBounds);
    if (H(x, z) < 0.5 || slopeY(x, z) < 0.9) continue;
    if (streamDist(x, z) < 14) continue;
    if (Math.hypot(x - OVERLOOK.x, z - OVERLOOK.z) < 22) continue;
    if (!farFrom(treeSpots, x, z, 15)) continue;
    const grove = noise.fbm(x * 0.012 + 3, z * 0.012 - 8, 3);
    const p = smoothstep(70, -10, x) * smoothstep(-0.25, 0.35, grove) * 0.9 + 0.04;
    if (rnd() > p) continue;
    addTree(x, z, 0.75 + rnd() * 0.55, n % 3);
    n++;
  }
  const treeModels = [buildFrondTree(11), buildFrondTree(22), buildFrondTree(33)];
  const allTrees = [];
  for (let v = 0; v < 3; v++) {
    if (!treeItems[v].length) continue;
    group.add(instanced(treeModels[v].trunk, mats.bark, treeItems[v], { cast: true }));
    group.add(instanced(treeModels[v].leaves, mats.leaf, treeItems[v], { cast: true }));
    allTrees.push(...treeItems[v]);
  }

  // ---------- Fan palms ----------
  const palmNear = [];
  const palmSpots = [];
  const addPalm = (x, z, scale) => {
    const y = H(x, z) - 0.1;
    palmNear.push({ x, y, z, yaw: rnd() * TAU, scale, tiltX: (rnd() - 0.5) * 0.08, tiltZ: (rnd() - 0.5) * 0.08 });
    palmSpots.push([x, z]);
    colliders.add(x, z, 0.3 * scale, y + 3);
  };
  addPalm(176.5, 20.5, 1.1);
  addPalm(181, 25.5, 0.95);
  const hillBounds = { x0: 215, x1: 430, z0: -130, z1: 130 };
  for (let n = 0, tries = 0; n < 42 && tries < 4000; tries++) {
    const { x, z } = pick(hillBounds);
    if (H(x, z) < 5 || slopeY(x, z) < 0.86 || !farFrom(palmSpots, x, z, 9)) continue;
    addPalm(x, z, 0.8 + rnd() * 0.5);
    n++;
  }
  const ridgeBounds = { x0: -72, x1: -15, z0: 75, z1: 215 };
  for (let n = 0, tries = 0; n < 9 && tries < 2000; tries++) {
    const { x, z } = pick(ridgeBounds);
    if (H(x, z) < 5.5 || slopeY(x, z) < 0.88 || !farFrom(palmSpots, x, z, 10)) continue;
    addPalm(x, z, 0.8 + rnd() * 0.4);
    n++;
  }
  const palmModels = [buildPalm(5, 1), buildPalm(6, 1), buildPalm(7, 1)];
  for (let v = 0; v < 3; v++) {
    const items = palmNear.filter((_, i) => i % 3 === v);
    if (items.length) group.add(instanced(palmModels[v].geo, mats.palm, items, { cast: true }));
  }

  const palmFar = [];
  const farSpots = [];
  const cliffBounds = { x0: -430, x1: -70, z0: -340, z1: 230 };
  for (let n = 0, tries = 0; n < 120 && tries < 9000; tries++) {
    const { x, z } = pick(cliffBounds);
    const c = cliffDepth(x, z);
    if (!((c > 12 && c < 38) || c > 56) || H(x, z) < 6 || !farFrom(farSpots, x, z, 7)) continue;
    farSpots.push([x, z]);
    palmFar.push({ x, y: H(x, z) - 0.1, z, yaw: rnd() * TAU, scale: 0.8 + rnd() * 0.6 });
    n++;
  }
  const shoreBounds = { x0: -200, x1: 420, z0: -430, z1: -182 };
  for (let n = 0, tries = 0; n < 70 && tries < 6000; tries++) {
    const { x, z } = pick(shoreBounds);
    if (H(x, z) < 4 || slopeY(x, z) < 0.85 || !farFrom(farSpots, x, z, 8)) continue;
    farSpots.push([x, z]);
    palmFar.push({ x, y: H(x, z) - 0.1, z, yaw: rnd() * TAU, scale: 0.8 + rnd() * 0.6 });
    n++;
  }
  const palmFarModels = [buildPalm(15, 0), buildPalm(16, 0), buildPalm(17, 0)];
  for (let v = 0; v < 3; v++) {
    const items = palmFar.filter((_, i) => i % 3 === v);
    if (items.length) group.add(instanced(palmFarModels[v].geo, mats.palm, items, { cast: false }));
  }

  // ---------- Small plants (distance-culled cells) ----------
  const bulbs = new CellSet(group, 64, 120);
  const ferns = new CellSet(group, 64, 85);
  const corals = new CellSet(group, 64, 90);
  const fluteds = new CellSet(group, 64, 90);
  const reeds = new CellSet(group, 64, 120);
  const rosettes = new CellSet(group, 64, 100);
  const tint = () => {
    const l = 0.85 + rnd() * 0.3;
    return [l, l, l];
  };
  const plant = (set, x, z, s0, s1, tilt = 0.12) => {
    const y = H(x, z);
    const it = { x, y: y - 0.03, z, yaw: rnd() * TAU, scale: s0 + rnd() * (s1 - s0), tiltX: (rnd() - 0.5) * tilt, tiltZ: (rnd() - 0.5) * tilt, c: tint() };
    set.add(it, x, z);
    return it;
  };

  // Lantern bulbs: clusters along the stream and in the meadow.
  const bulbClusters = [];
  const cluster = (cx, cz, n, spread) => {
    bulbClusters.push([cx, cz]);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * spread;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (H(x, z) < 0.15) continue;
      plant(bulbs, x, z, 0.85, 1.35, 0.25);
    }
  };
  cluster(44, 140, 7, 0.55);
  for (let n = 0, tries = 0; n < 95 && tries < 4000; tries++) {
    let x;
    let z;
    if (rnd() < 0.6) {
      const i = Math.floor(rnd() * 44);
      const a = STREAM[i];
      const b = STREAM[i + 1];
      const t = rnd();
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz);
      const off = (rnd() < 0.5 ? -1 : 1) * (8 + rnd() * 12);
      x = a[0] + dx * t + (-dz / l) * off;
      z = a[1] + dz * t + (dx / l) * off;
    } else {
      const p = pick({ x0: -100, x1: 220, z0: 10, z1: 240 });
      x = p.x;
      z = p.z;
      if (meadow(x, z) < 0.5) continue;
    }
    if (H(x, z) < 0.3 || !farFrom(bulbClusters, x, z, 5)) continue;
    cluster(x, z, 2 + Math.floor(rnd() * 4), 0.35 + rnd() * 0.35);
    n++;
  }

  // Gilt ferns: under trees, on the rocky rise, and a hero group by the overlook.
  const fernSpots = [];
  const fernAt = (x, z) => {
    if (H(x, z) < 0.3) return;
    fernSpots.push([x, z]);
    plant(ferns, x, z, 0.8, 1.3);
  };
  fernAt(36, 141);
  fernAt(33, 138.5);
  fernAt(38, 137);
  for (let n = 0, tries = 0; n < 320 && tries < 9000; tries++) {
    let x;
    let z;
    const k = rnd();
    if (k < 0.45 && allTrees.length) {
      const tr = allTrees[Math.floor(rnd() * allTrees.length)];
      const a = rnd() * TAU;
      const r = 1.6 + rnd() * 4.5;
      x = tr.x + Math.cos(a) * r;
      z = tr.z + Math.sin(a) * r;
    } else if (k < 0.72) {
      const p = pick({ x0: -62, x1: 62, z0: 98, z1: 202 });
      x = p.x;
      z = p.z;
      if (H(x, z) < 3.2) continue;
    } else if (k < 0.86) {
      const p = pick({ x0: 150, x1: 330, z0: -60, z1: 110 });
      x = p.x;
      z = p.z;
      if (H(x, z) < 3.5 || slopeY(x, z) < 0.8) continue;
    } else {
      const p = pick({ x0: -100, x1: 220, z0: 5, z1: 245 });
      x = p.x;
      z = p.z;
    }
    if (!farFrom(fernSpots, x, z, 1.2)) continue;
    fernAt(x, z);
    n++;
  }

  // Ember coral: on rock and the stony rise.
  const coralSpots = [];
  const coralAt = (x, z) => {
    coralSpots.push([x, z]);
    plant(corals, x, z, 0.8, 1.5, 0.2);
  };
  coralAt(30, 144);
  coralAt(27, 141);
  for (let n = 0, tries = 0; n < 200 && tries < 8000; tries++) {
    const p = pick({ x0: -78, x1: 195, z0: 5, z1: 215 });
    if (H(p.x, p.z) < 3.2 || slopeY(p.x, p.z) < 0.7 || !farFrom(coralSpots, p.x, p.z, 1.5)) continue;
    coralAt(p.x, p.z);
    n++;
  }

  // Fluted bulbs: open meadow.
  const flutedSpots = [];
  const flutedAt = (x, z) => {
    flutedSpots.push([x, z]);
    plant(fluteds, x, z, 0.8, 1.4, 0.1);
  };
  flutedAt(43, 127);
  for (let n = 0, tries = 0; n < 140 && tries < 6000; tries++) {
    const p = pick({ x0: -100, x1: 230, z0: 5, z1: 245 });
    if (meadow(p.x, p.z) < 0.6 || streamDist(p.x, p.z) < 6 || !farFrom(flutedSpots, p.x, p.z, 4)) continue;
    flutedAt(p.x, p.z);
    n++;
  }

  // Stillwater reeds: the shallow margin of the lake and the stream.
  const reedSpots = [];
  for (let n = 0, tries = 0; n < 520 && tries < 30000; tries++) {
    const p = pick({ x0: -140, x1: 300, z0: -70, z1: 235 });
    const h = H(p.x, p.z);
    if (h < -0.4 || h > 0.1 || !farFrom(reedSpots, p.x, p.z, 0.9)) continue;
    reedSpots.push([p.x, p.z]);
    plant(reeds, p.x, p.z, 0.8, 1.25, 0.1);
    n++;
  }

  // Juvenile fan palms in the meadow.
  const rosetteSpots = [];
  for (let n = 0, tries = 0; n < 130 && tries < 5000; tries++) {
    const p = pick({ x0: -100, x1: 230, z0: 5, z1: 245 });
    if (meadow(p.x, p.z) < 0.5 || !farFrom(rosetteSpots, p.x, p.z, 7)) continue;
    rosetteSpots.push([p.x, p.z]);
    plant(rosettes, p.x, p.z, 0.8, 1.3, 0.1);
    n++;
  }
  for (let n = 0, tries = 0; n < 45 && tries < 3000; tries++) {
    const p = pick({ x0: 150, x1: 340, z0: -70, z1: 120 });
    if (H(p.x, p.z) < 3.5 || slopeY(p.x, p.z) < 0.8 || !farFrom(rosetteSpots, p.x, p.z, 6)) continue;
    rosetteSpots.push([p.x, p.z]);
    plant(rosettes, p.x, p.z, 0.8, 1.3, 0.1);
    n++;
  }

  const cellMesh = (geo, mat) => (items) => instanced(geo, mat, items, { colors: true });
  const geo = {
    bulb: buildBulb(3),
    fern: buildFern(4),
    coral: buildCoral(5),
    fluted: buildFluted(6),
    reed: buildReed(7),
    rosette: buildRosette(8),
    grass: buildGrass(9, 3),
    grassNear: buildGrassNear(10)
  };
  bulbs.build(cellMesh(geo.bulb, mats.bulb));
  ferns.build(cellMesh(geo.fern, mats.fern));
  corals.build(cellMesh(geo.coral, mats.coral));
  fluteds.build(cellMesh(geo.fluted, mats.fluted));
  reeds.build(cellMesh(geo.reed, mats.reed));
  rosettes.build(cellMesh(geo.rosette, mats.palm));

  // ---------- Rocks ----------
  const bigRocks = [];
  const smallRocks = [];
  const addRock = (list, x, z, scale, sink = 0.3, hi = false) => {
    const sy = 0.8 + rnd() * 0.5;
    const y = H(x, z) - sink * scale * sy;
    const it = { x, y, z, yaw: rnd() * TAU, scale, sy, tiltX: (rnd() - 0.5) * 0.3, tiltZ: (rnd() - 0.5) * 0.3, hi };
    list.push(it);
    if (list === bigRocks) colliders.add(x, z, 0.8 * scale, y + 0.7 * scale * sy);
    return it;
  };
  const O = OVERLOOK;
  for (const [az, r, s] of [[-52, 6.5, 1.5], [-34, 8, 1.1], [-70, 4.5, 1.7], [30, 7.5, 1.3], [48, 6, 1.8], [75, 5, 1.4], [150, 5, 1.6], [-120, 6, 1.3]]) {
    const a = (az * Math.PI) / 180;
    addRock(bigRocks, O.x + Math.sin(a) * r, O.z - Math.cos(a) * r, s, 0.35, true);
  }
  for (let n = 0, tries = 0; n < 9 && tries < 2000; tries++) {
    const p = pick({ x0: -70, x1: 20, z0: 70, z1: 210 });
    if (H(p.x, p.z) < 3.5 || !farFrom(bigRocks.map((r) => [r.x, r.z]), p.x, p.z, 7)) continue;
    addRock(bigRocks, p.x, p.z, 1.0 + rnd() * 1.4, 0.4);
    n++;
  }
  for (let n = 0, tries = 0; n < 7 && tries < 2000; tries++) {
    const i = 3 + Math.floor(rnd() * 40);
    const a = STREAM[i];
    const b = STREAM[i + 1];
    const t = rnd();
    const x = a[0] + (b[0] - a[0]) * t + (rnd() - 0.5) * 5;
    const z = a[1] + (b[1] - a[1]) * t + (rnd() - 0.5) * 5;
    const it = addRock(bigRocks, x, z, 0.6 + rnd() * 0.7, 0);
    it.y = -0.12;
    n++;
  }
  for (let n = 0, tries = 0; n < 5 && tries < 2000; tries++) {
    const a = rnd() * TAU;
    const r = 6 + rnd() * 9;
    const x = 178 + Math.cos(a) * r;
    const z = 22 + Math.sin(a) * r;
    if (slopeY(x, z) < 0.8) continue;
    addRock(bigRocks, x, z, 0.9 + rnd() * 1.0, 0.45, true);
    n++;
  }
  for (let n = 0, tries = 0; n < 7 && tries < 3000; tries++) {
    const p = pick({ x0: -175, x1: -95, z0: -120, z1: 120 });
    if (H(p.x, p.z) > 3 || slopeY(p.x, p.z) < 0.75) continue;
    addRock(bigRocks, p.x, p.z, 1.4 + rnd() * 1.6, 0.4);
    n++;
  }
  for (let n = 0, tries = 0; n < 240 && tries < 9000; tries++) {
    const p = pick({ x0: -120, x1: 260, z0: -20, z1: 255 });
    const k = rnd();
    const h = H(p.x, p.z);
    if (h < -0.45) continue;
    if (k < 0.4 && h < 3) continue;
    if (k >= 0.4 && h > 2.5) continue;
    addRock(smallRocks, p.x, p.z, 0.16 + rnd() * 0.42, 0.35);
    n++;
  }
  // Hero boulders near the player get the dense mesh; the rest use lighter variants.
  const heroModels = [buildRock(101, 3), buildRock(102, 3), buildRock(103, 3)];
  const midModels = [buildRock(111, 2), buildRock(112, 2), buildRock(113, 2)];
  const smallModels = [buildRock(201, 1), buildRock(202, 1), buildRock(203, 1)];
  const hero = bigRocks.filter((r) => r.hi);
  const mid = bigRocks.filter((r) => !r.hi);
  for (let v = 0; v < 3; v++) {
    const a = hero.filter((_, i) => i % 3 === v);
    if (a.length) group.add(instanced(heroModels[v], rockMat, a, { cast: true }));
    const b = mid.filter((_, i) => i % 3 === v);
    if (b.length) group.add(instanced(midModels[v], rockMat, b, { cast: true }));
    const small = smallRocks.filter((_, i) => i % 3 === v);
    if (small.length) group.add(instanced(smallModels[v], rockMat, small, { cast: false }));
  }

  // ---------- Meadow ----------
  // Two layers: fine blades around the player, broader clumps out to the meadow's far edge.
  const grass = new GrassField(group, terrain, geo.grass, mats.grass, grassDensity, 32, grassView);
  const grassNear = new GrassField(group, terrain, geo.grassNear, mats.grassNear, grassDensity * 1.25, 16, 30);

  // One model per species for the codex portraits.
  const models = {
    frond: [
      { geo: treeModels[0].trunk, mat: mats.bark },
      { geo: treeModels[0].leaves, mat: mats.leaf }
    ],
    palm: [{ geo: palmModels[0].geo, mat: mats.palm }],
    bulb: [{ geo: geo.bulb, mat: mats.bulb }],
    fern: [{ geo: geo.fern, mat: mats.fern }],
    coral: [{ geo: geo.coral, mat: mats.coral }],
    fluted: [{ geo: geo.fluted, mat: mats.fluted }],
    grass: [{ geo: geo.grass, mat: mk({ key: 'grass', roughness: 0.85, wind: 0, glow: 0.9, translucency: 0.35 }) }],
    reed: [{ geo: geo.reed, mat: mats.reed }]
  };

  // ---------- Scan targets ----------
  addSpec('frond', 33, 135, 4.2, 26, 7);
  addSpec('frond', 31, 116, 3.6, 24, 5.5);
  const westTree = allTrees.reduce((a, b) => (b.x < a.x ? b : a));
  const southTree = allTrees.reduce((a, b) => (b.z > a.z ? b : a));
  addSpec('frond', westTree.x, westTree.z, 4, 26, 6);
  addSpec('frond', southTree.x, southTree.z, 4, 26, 6);

  addSpec('palm', 176.5, 20.5, 3, 24, 4.5);
  const hillA = nearest(palmNear, 300, -10);
  const hillB = nearest(palmNear, 285, 70);
  addSpec('palm', hillA.x, hillA.z, 3, 24, 4.5);
  addSpec('palm', hillB.x, hillB.z, 3, 24, 4.5);
  const ros = nearest(rosetteSpots, 62, 62);
  addSpec('palm', ros[0], ros[1], 1.2, 10, 0.6);

  const bulbNear = bulbClusters.reduce((a, b) => (b[1] < a[1] ? b : a));
  const bulbFar = bulbClusters.reduce((a, b) => (b[1] > a[1] ? b : a));
  addSpec('bulb', 44, 140, 1.0, 9);
  addSpec('bulb', bulbNear[0], bulbNear[1], 1.0, 9);
  addSpec('bulb', bulbFar[0], bulbFar[1], 1.0, 9);

  addSpec('fern', 36, 141, 0.9, 8);
  const fernB = nearest(fernSpots, 20, 100);
  const fernC = nearest(fernSpots, -40, 150);
  addSpec('fern', fernB[0], fernB[1], 0.9, 8);
  addSpec('fern', fernC[0], fernC[1], 0.9, 8);

  addSpec('coral', 30, 144, 0.9, 8);
  const coralB = nearest(coralSpots, -20, 130);
  const coralC = nearest(coralSpots, 165, 30);
  addSpec('coral', coralB[0], coralB[1], 0.9, 8);
  addSpec('coral', coralC[0], coralC[1], 0.9, 8);

  addSpec('fluted', 43, 127, 0.9, 8);
  const flutedB = nearest(flutedSpots, 0, 40);
  const flutedC = nearest(flutedSpots, 120, 80);
  addSpec('fluted', flutedB[0], flutedB[1], 0.9, 8);
  addSpec('fluted', flutedC[0], flutedC[1], 0.9, 8);

  addSpec('grass', 38, 129, 1.1, 8, 0.2);
  addSpec('grass', 15, 30, 1.1, 8, 0.2);
  addSpec('grass', 190, 95, 1.1, 8, 0.2);

  const reedA = nearest(reedSpots, 40, 12);
  const reedB = nearest(reedSpots, -70, 6);
  const reedC = nearest(reedSpots, 58, 95);
  addSpec('reed', reedA[0], reedA[1], 1.1, 10, 0.8);
  addSpec('reed', reedB[0], reedB[1], 1.1, 10, 0.8);
  addSpec('reed', reedC[0], reedC[1], 1.1, 10, 0.8);

  const sets = [bulbs, ferns, corals, fluteds, reeds, rosettes];
  let timer = 0;
  let frozen = false;

  return {
    group,
    colliders,
    specimens,
    models,
    grass,
    counts: {
      trees: allTrees.length,
      palmsNear: palmNear.length,
      palmsFar: palmFar.length,
      bulbs: bulbClusters.length,
      ferns: fernSpots.length,
      corals: coralSpots.length,
      fluteds: flutedSpots.length,
      reeds: reedSpots.length,
      rosettes: rosetteSpots.length,
      bigRocks: bigRocks.length,
      smallRocks: smallRocks.length
    },
    /** Fill every grass cell in range (used once at load). */
    warm(pos) {
      grass.update(pos.x, pos.z, 9999);
      grassNear.update(pos.x, pos.z, 9999);
    },
    /** Film mode: build every grass cell along a camera path once, then stop streaming. */
    warmPath(points) {
      for (const [x, z] of points) {
        grass.update(x, z, 9999);
        grassNear.update(x, z, 9999);
      }
      frozen = true;
    },
    update(pos, dt) {
      timer -= dt;
      if (timer <= 0) {
        timer = 0.2;
        for (const s of sets) s.update(pos.x, pos.z);
      }
      if (!frozen) {
        grass.update(pos.x, pos.z, 1);
        grassNear.update(pos.x, pos.z, 1);
      }
      for (const m of materials) m.userData.uniforms.uGlow.value = m.userData.baseGlow * env.glow;
    }
  };
}
