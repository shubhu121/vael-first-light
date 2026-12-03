import * as THREE from 'three';
import { WATER_LEVEL } from './world/terrain.js';
import { clamp, DEG } from './core/math.js';

/** The live world's slot on the film timeline (seconds from the start of the film). */
export const START = 3.2;
export const DURATION = 31.6;

/** Beats, in film seconds. */
export const T = { hudIn: 5.6, lock: 7.5, scan0: 7.8, scan1: 9.3, card1: 12.5, pulse: 12.8, time0: 17.5, time1: 23.5, hudOut: 29.4 };

/** Anchors measured in the art piece (fractions of the frame): the lantern cluster and the planet. */
export const ART_BULB = { x: 0.65, y: 0.846 };
export const ART_PLANET = { x: 0.698, y: 0.198 };
/** Field of view at which the live planet (8.7 deg radius) has the size it has in the art piece. */
export const MATCH_FOV = 45.5;
/** How far the opening camera is lifted above the position that puts planet and bulbs exactly in place. */
const OPEN_RAISE = 0.91;
const ASPECT = 16 / 9;

const UP = new THREE.Vector3(0, 1, 0);
const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();

export function dirFromAngles(yawDeg, pitchDeg, out = new THREE.Vector3()) {
  const a = yawDeg * DEG;
  const e = pitchDeg * DEG;
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** Yaw and pitch (degrees) that put world point p at screen fraction (sx, sy) for a camera at pos. */
export function aimAt(pos, p, sx, sy, fov) {
  const ty = Math.tan((fov * DEG) / 2);
  const tx = ty * ASPECT;
  let yaw = 0;
  let pitch = 0;
  for (let i = 0; i < 16; i++) {
    dirFromAngles(yaw, pitch, _f);
    _r.crossVectors(_f, UP).normalize();
    _u.crossVectors(_r, _f);
    _v.copy(p).sub(pos);
    const z = _v.dot(_f);
    yaw += (Math.atan2(_v.dot(_r), z) - Math.atan((sx * 2 - 1) * tx)) / DEG;
    pitch += (Math.atan2(_v.dot(_u), z) - Math.atan((1 - sy * 2) * ty)) / DEG;
  }
  return { yaw, pitch };
}

/** Unit view direction that puts world point p at screen fraction (sx, sy) for a camera at pos. */
export function aimDir(pos, p, sx, sy, fov) {
  const a = aimAt(pos, p, sx, sy, fov);
  return dirFromAngles(a.yaw, a.pitch);
}

/** Screen fraction (x, y) at which a camera at pos with view direction dir sees world point p. */
export function project(pos, dir, p, fov) {
  const f = dir.clone().normalize();
  const r = new THREE.Vector3().crossVectors(f, UP).normalize();
  const u = new THREE.Vector3().crossVectors(r, f);
  const v = new THREE.Vector3().copy(p).sub(pos);
  const ty = Math.tan((fov * DEG) / 2);
  const tx = ty * ASPECT;
  return { x: 0.5 + v.dot(r) / v.dot(f) / (2 * tx), y: 0.5 - v.dot(u) / v.dot(f) / (2 * ty) };
}

/**
 * A camera that sees the world the way the art piece does: the planet at its painted place and
 * size, and the lantern cluster at its painted place, `distance` metres away.
 */
export function matchCamera(bulbPoint, planetDir, distance, fov = MATCH_FOV) {
  const look = aimAt(new THREE.Vector3(), planetDir, ART_PLANET.x, ART_PLANET.y, fov);
  const f = dirFromAngles(look.yaw, look.pitch, new THREE.Vector3());
  const r = new THREE.Vector3().crossVectors(f, UP).normalize();
  const u = new THREE.Vector3().crossVectors(r, f);
  const ty = Math.tan((fov * DEG) / 2);
  const tx = ty * ASPECT;
  // The world direction along which the art piece shows the lantern cluster.
  const dir = new THREE.Vector3()
    .addScaledVector(r, (ART_BULB.x * 2 - 1) * tx)
    .addScaledVector(u, (1 - ART_BULB.y * 2) * ty)
    .add(f)
    .normalize();
  return { pos: bulbPoint.clone().addScaledVector(dir, -distance), yaw: look.yaw, pitch: look.pitch, dir };
}

/** Cubic Hermite through keys with finite-difference tangents; equal neighbours give a true hold. */
export function buildPath(keys) {
  // A non-finite key would leave the camera with a NaN aim and draw nothing, so refuse it loudly.
  for (const k of keys) {
    if (!k.v.every(Number.isFinite)) throw new Error('film: camera key at ' + k.t + ' s is not finite');
  }
  const n = keys.length;
  const tang = keys.map((k, i) => {
    const m = new Array(7).fill(0);
    if (i === 0 || i === n - 1) return m;
    const a = keys[i - 1];
    const b = keys[i + 1];
    for (let j = 0; j < 7; j++) {
      if (Math.abs(b.v[j] - k.v[j]) < 1e-6 || Math.abs(k.v[j] - a.v[j]) < 1e-6) continue;
      m[j] = (b.v[j] - a.v[j]) / (b.t - a.t);
    }
    return m;
  });
  return (t) => {
    let i = 0;
    while (i < n - 2 && t > keys[i + 1].t) i++;
    const k0 = keys[i];
    const k1 = keys[i + 1];
    const h = k1.t - k0.t;
    const u = clamp((t - k0.t) / h, 0, 1);
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const v = new Array(7);
    for (let j = 0; j < 7; j++) v[j] = h00 * k0.v[j] + h10 * h * tang[i][j] + h01 * k1.v[j] + h11 * h * tang[i + 1][j];
    if (!(Math.hypot(v[3], v[4], v[5]) > 0.5)) throw new Error('film: camera aim vanishes at ' + t.toFixed(2) + ' s');
    return v;
  };
}

/**
 * The camera move: one continuous take from the overlook to the lantern bulbs, up over the valley,
 * down the stream to the lake, and back to the overlook. The first and last frames are the same
 * view, composed like the art piece.
 * @param terrain   world terrain (ground height)
 * @param bulb      the hero lantern cluster { x, y, z }
 * @param planetDir unit vector towards the planet
 */
export function buildFilmPath({ terrain, bulb, planetDir }) {
  const P = (x, z, h) => new THREE.Vector3(x, Math.max(terrain.heightAt(x, z), WATER_LEVEL) + h, z);
  const at = (x, y, z) => new THREE.Vector3(x, y, z);
  const toward = (pos, target) => new THREE.Vector3().copy(target).sub(pos).normalize();
  const bulbPoint = new THREE.Vector3(bulb.x, bulb.y, bulb.z);
  const heads = bulbPoint.clone();
  heads.y += 0.37; // the glowing heads sit above the scan target point
  const far = (pos) => pos.clone().addScaledVector(planetDir, 1000);

  // Opening and closing view: the art piece's composition. Planet and lanterns are both in their
  // painted places when the camera sits low; it is lifted a little so the lanterns clear the
  // boulder in front of them, which puts the planet a touch higher in the frame.
  const match = matchCamera(bulbPoint, planetDir, 9);
  const start = match.pos.clone();
  start.y += OPEN_RAISE;
  const openDir = aimDir(start, heads, ART_BULB.x, ART_BULB.y, MATCH_FOV);

  const step = P(45.2, 143.2, 2.0);
  const scanA = P(46.3, 141.6, 0.9);
  const scanB = P(46.15, 141.45, 0.88);
  const pulseSpot = P(46.0, 141.2, 1.5);
  const lift = P(45.2, 139.6, 3.6);
  const rise = P(48, 132, 5.0);
  const glideA = P(47, 104, 3.6);
  const glideB = P(42, 72, 3.0);
  const shore = P(32.5, 42, 8);
  const mid = P(35.5, 96, 22);

  const key = (t, pos, dir, fov) => ({ t, v: [pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, fov] });
  const keys = [
    key(3.2, start, openDir, MATCH_FOV),
    key(4.6, start, openDir, MATCH_FOV),
    key(6.1, step, aimDir(step, heads, 0.56, 0.62, 44), 44),
    key(7.4, scanA, aimDir(scanA, heads, 0.5, 0.42, 38), 38),
    key(9.6, scanB, aimDir(scanB, heads, 0.5, 0.42, 35), 35),
    key(11.6, scanB, aimDir(scanB, heads, 0.5, 0.42, 34), 34),
    key(12.8, pulseSpot, aimDir(pulseSpot, heads, 0.36, 0.52, 40), 40),
    key(13.7, lift, toward(lift, at(27, 5, 105)), 46),
    key(15.0, rise, toward(rise, at(52, 1.0, 70)), 52),
    key(19.0, glideA, toward(glideA, at(46, 1.0, 40)), 52),
    key(23.0, glideB, toward(glideB, at(40, 2.0, 10)), 50),
    key(26.0, shore, toward(shore, at(30, 6, -80)), 48),
    key(30.2, mid, aimDir(mid, far(mid), 0.62, 0.3, 42), 42),
    key(34.2, start, openDir, MATCH_FOV),
    key(34.8, start, openDir, MATCH_FOV)
  ];
  return { path: buildPath(keys), keys, points: { start, step, scanA, scanB, pulseSpot, lift, rise, glideA, glideB, shore, mid, heads } };
}
