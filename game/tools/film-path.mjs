// Prints the film's camera path with ground, rock and plant clearance, and solves the opening camera.
//   node tools/film-path.mjs table [step]                 clearance along the path
//   node tools/film-path.mjs match [d0,d1,step]           camera positions that compose like the art piece
//   node tools/film-path.mjs map x0,x1,z0,z1,step          ground height and rock top around the overlook
//   node tools/film-path.mjs plants x0,x1,z0,z1,step       small plants per cell around the overlook
import * as THREE from 'three';
import { Terrain } from '../src/world/terrain.js';
import { createEnv } from '../src/world/environment.js';
import { populate } from '../src/assets/scatter.js';
import { START, DURATION, MATCH_FOV, buildFilmPath, matchCamera, project } from '../src/filmPath.js';

const terrain = new Terrain();
const tex = {};
for (const k of ['rock', 'moss', 'soil', 'sand', 'bark', 'detailN', 'waterN', 'leaf', 'leafN']) tex[k] = {};
const env = createEnv();
const flora = populate({ terrain, tex, env, quality: { density: 1 } });
const bulb = flora.specimens.find((s) => s.species === 'bulb' && Math.hypot(s.x - 44, s.z - 140) < 1);
const bulbPoint = new THREE.Vector3(bulb.x, bulb.y, bulb.z);
const f2 = (v) => +v.toFixed(2);
const m4 = new THREE.Matrix4();
const v3 = new THREE.Vector3();

// World-space triangles of every rock instance, for "how high is the rock here" queries.
const rocks = [];
// Every small plant and palm, with a rough top height and reach.
const plants = [];
const PLANT_SIZE = { bulb: [0.95, 0.5], fern: [1.2, 0.7], coral: [1.1, 0.6], fluted: [0.7, 0.5], reed: [2.1, 0.5], palm: [1.5, 1.3] };
for (const mesh of flora.group.children) {
  if (!mesh.isInstancedMesh) continue;
  const key = mesh.material.customProgramCacheKey ? mesh.material.customProgramCacheKey() : '';
  if (key === 'vael-rock') {
    const pos = mesh.geometry.attributes.position;
    const idx = mesh.geometry.index;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m4);
      const P = new Float32Array(pos.count * 3);
      let minx = 1e9;
      let maxx = -1e9;
      let minz = 1e9;
      let maxz = -1e9;
      for (let k = 0; k < pos.count; k++) {
        v3.fromBufferAttribute(pos, k).applyMatrix4(m4);
        P[k * 3] = v3.x;
        P[k * 3 + 1] = v3.y;
        P[k * 3 + 2] = v3.z;
        if (v3.x < minx) minx = v3.x;
        if (v3.x > maxx) maxx = v3.x;
        if (v3.z < minz) minz = v3.z;
        if (v3.z > maxz) maxz = v3.z;
      }
      const I = idx ? Array.from(idx.array) : Array.from({ length: pos.count }, (_, k) => k);
      rocks.push({ P, I, cx: (minx + maxx) / 2, cz: (minz + maxz) / 2, r2: ((maxx - minx) / 2) ** 2 + ((maxz - minz) / 2) ** 2 });
    }
    continue;
  }
  const kind = (key.match(/^vael-plant-(.+)$/) || [])[1];
  if (!kind || kind === 'bark' || kind === 'leaf' || kind === 'grass') continue;
  const tall = kind === 'palm' && !mesh.instanceColor;
  const size = tall ? [8, 3] : PLANT_SIZE[kind];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m4);
    const e = m4.elements;
    const s = Math.hypot(e[0], e[1], e[2]);
    plants.push({ kind: tall ? 'palm' : kind, x: e[12], y: e[13], z: e[14], top: e[13] + size[0] * s, r: size[1] * s });
  }
}
function rockTopAt(x, z) {
  let top = -1e9;
  for (const rock of rocks) {
    const dx = x - rock.cx;
    const dz = z - rock.cz;
    if (dx * dx + dz * dz > rock.r2) continue;
    const P = rock.P;
    const I = rock.I;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3;
      const b = I[t + 1] * 3;
      const c = I[t + 2] * 3;
      const d = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / d;
      const l2 = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      const y = l1 * P[a + 1] + l2 * P[b + 1] + l3 * P[c + 1];
      if (y > top) top = y;
    }
  }
  return top;
}
const groundAt = (x, z) => Math.max(terrain.heightAt(x, z), 0);
const surfaceAt = (x, z) => Math.max(groundAt(x, z), rockTopAt(x, z));
function nearestCollider(x, y, z) {
  let gap = 1e9;
  let kind = '';
  let top = -1e9;
  let at = null;
  for (const c of flora.colliders.list) {
    const g = Math.hypot(c.x - x, c.z - z) - c.r;
    if (g < gap) {
      gap = g;
      top = c.top;
      kind = c.r > 0.7 ? 'rock' : c.r > 0.2 ? 'trunk' : 'palm';
      at = [c.x, c.z];
    }
  }
  return { gap, top, kind, at };
}
/** The plant that comes closest to the camera: distance to its reach, and whether it reaches the lens. */
function nearestPlant(x, y, z) {
  let best = null;
  for (const p of plants) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d > 4) continue;
    const g = d - p.r;
    if (!best || g < best.g) best = { g, kind: p.kind, hit: g < 0.5 && p.top > y - 0.5, top: p.top };
  }
  return best;
}

const mode = process.argv[2] || 'table';
if (mode === 'match') {
  const [d0, d1, ds] = (process.argv[3] || '6,12,0.5').split(',').map(Number);
  console.log('opening camera: planet at its painted place, fov', MATCH_FOV, '; lantern cluster at its painted place, d metres away');
  for (let d = d0; d <= d1 + 1e-9; d += ds) {
    const m = matchCamera(bulbPoint, env.planetDir, d);
    const p = m.pos;
    const g = groundAt(p.x, p.z);
    let margin = 1e9;
    let at = 0;
    for (let s = 0.05; s < 0.94; s += 0.01) {
      const x = p.x + (bulbPoint.x - p.x) * s;
      const z = p.z + (bulbPoint.z - p.z) * s;
      const y = p.y + (bulbPoint.y - p.y) * s;
      const m2 = y - surfaceAt(x, z);
      if (m2 < margin) {
        margin = m2;
        at = s;
      }
    }
    console.log(['d', d.toFixed(1), 'pos', f2(p.x), f2(p.y), f2(p.z), 'ground', f2(g), 'h', f2(p.y - g), 'yaw', f2(m.yaw), 'pitch', f2(m.pitch), 'sight margin', f2(margin), 'at', f2(at * d) + ' m'].join('  '));
  }
} else if (mode === 'map') {
  const [x0, x1, z0, z1, step] = (process.argv[3] || '40,48,136,150,0.5').split(',').map(Number);
  console.log('columns: x from', x0, 'to', x1, 'step', step, '; left = ground height in dm, right = rock top above ground in dm');
  for (let z = z0; z <= z1 + 1e-6; z += step) {
    let ground = '';
    let rock = '';
    for (let x = x0; x <= x1 + 1e-6; x += step) {
      const g = terrain.heightAt(x, z);
      const r = rockTopAt(x, z);
      ground += String(Math.round(g * 10)).padStart(4);
      rock += (r > -1e8 ? String(Math.round((r - g) * 10)) : '.').padStart(4);
    }
    console.log('z ' + z.toFixed(1).padStart(6) + ' |' + ground + ' |' + rock);
  }
} else if (mode === 'plants') {
  const [x0, x1, z0, z1, step] = (process.argv[3] || '42,51,128,144,0.5').split(',').map(Number);
  const letter = { bulb: 'B', fern: 'F', coral: 'C', fluted: 'L', reed: 'R', palm: 'P' };
  console.log('small plants per cell: B bulb, F fern, C coral, L fluted, R reed, P rosette palm; columns: x from', x0, 'to', x1, 'step', step);
  for (let z = z0; z <= z1 + 1e-6; z += step) {
    let line = '';
    for (let x = x0; x <= x1 + 1e-6; x += step) {
      const set = new Set();
      for (const p of plants) {
        if (Math.abs(p.x - x) <= step / 2 && Math.abs(p.z - z) <= step / 2) set.add(letter[p.kind]);
      }
      line += (set.size ? [...set].join('') : '.').padStart(4);
    }
    console.log('z ' + z.toFixed(1).padStart(6) + ' |' + line);
  }
} else {
  const step = Number(process.argv[3] || 0.2);
  const { path, keys, points } = buildFilmPath({ terrain, bulb, planetDir: env.planetDir });
  const first = keys[0].v;
  const d0 = new THREE.Vector3(first[3], first[4], first[5]);
  const p0 = new THREE.Vector3(first[0], first[1], first[2]);
  const planet = project(p0, d0, p0.clone().addScaledVector(env.planetDir, 1000), first[6]);
  const headsAt = project(p0, d0, points.heads, first[6]);
  const baseAt = project(p0, d0, bulbPoint, first[6]);
  console.log('opening frame: planet at', f2(planet.x), f2(planet.y), '| lantern heads at', f2(headsAt.x), f2(headsAt.y), '| cluster base at', f2(baseAt.x), f2(baseAt.y));
  console.log('keys');
  for (const k of keys) {
    const g = groundAt(k.v[0], k.v[2]);
    console.log('  t', k.t.toFixed(1).padStart(5), 'pos', f2(k.v[0]), f2(k.v[1]), f2(k.v[2]), 'h', f2(k.v[1] - g), 'yaw', f2((Math.atan2(k.v[3], -k.v[5]) * 180) / Math.PI), 'pitch', f2((Math.asin(k.v[4]) * 180) / Math.PI), 'fov', f2(k.v[6]));
  }
  console.log('    t       x       y       z      h   rock  clear    gap  kind    plant       yaw  pitch   fov  speed');
  let prev = null;
  for (let t = START; t <= START + DURATION + 1e-6; t += step) {
    const v = path(t);
    const g = groundAt(v[0], v[2]);
    const r = rockTopAt(v[0], v[2]);
    const near = nearestCollider(v[0], v[1], v[2]);
    const plant = nearestPlant(v[0], v[1], v[2]);
    const clear = v[1] - Math.max(g, r);
    const speed = prev ? Math.hypot(v[0] - prev[0], v[1] - prev[1], v[2] - prev[2]) / step : 0;
    prev = v;
    const flags = [];
    if (clear < 0.5) flags.push('LOW');
    if (near.gap < 0 && v[1] < near.top) flags.push('IN-' + near.kind.toUpperCase());
    if (near.kind === 'trunk' && near.gap < 6 && v[1] - g > 3 && v[1] - g < 15) flags.push('CANOPY');
    if (plant && plant.hit) flags.push('PLANT');
    if (speed > 22) flags.push('FAST');
    console.log([t.toFixed(1).padStart(5), v[0].toFixed(2).padStart(7), v[1].toFixed(2).padStart(7), v[2].toFixed(2).padStart(7), (v[1] - g).toFixed(2).padStart(6), (r > -1e8 ? (r - g).toFixed(2) : '-').padStart(6), clear.toFixed(2).padStart(6), near.gap.toFixed(2).padStart(7), near.kind.padEnd(6), (plant ? plant.kind + ' ' + plant.g.toFixed(2) : '-').padEnd(10), ((Math.atan2(v[3], -v[5]) * 180) / Math.PI).toFixed(1).padStart(6), ((Math.asin(v[4] / Math.hypot(v[3], v[4], v[5])) * 180) / Math.PI).toFixed(1).padStart(6), v[6].toFixed(1).padStart(6), speed.toFixed(1).padStart(6)].join(' ') + (flags.length ? '  <-- ' + flags.join(',') : ''));
  }
}
