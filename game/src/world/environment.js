import * as THREE from 'three';
import { DEG, TAU, smoothstep, mix, dirFromAzEl } from '../core/math.js';

/**
 * Shared time-of-day state. The cycle runs golden dusk -> blue hour -> night -> dawn -> dusk,
 * so every state stays close to the look of the source art piece.
 */
export function createEnv() {
  const env = {
    time: 0,
    uTime: { value: 0 },
    uNight: { value: 0 },
    tod: 0.2,
    night: 0,
    sunEl: 0,
    sunDir: new THREE.Vector3(),
    lightDir: new THREE.Vector3(),
    planetDir: dirFromAzEl(15.6, 14.2, new THREE.Vector3()),
    bodyLight: new THREE.Vector3(),
    planetCos: Math.cos(8.7 * DEG),
    moonDirs: [dirFromAzEl(1.6, 17, new THREE.Vector3()), dirFromAzEl(30, 15.7, new THREE.Vector3())],
    sunColor: new THREE.Color(),
    sunIntensity: 0,
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 0,
    planetIntensity: 0,
    fogColor: new THREE.Color(),
    fogDensity: 0.00105,
    glow: 1,
    bloom: 0.4,
    exposure: 1.0
  };
  // The art piece shows the giant nearly full: light it from the viewer's side, lower right.
  const right = new THREE.Vector3().crossVectors(env.planetDir, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, env.planetDir).normalize();
  env.bodyLight.copy(env.planetDir).multiplyScalar(-0.55).addScaledVector(right, 0.6).addScaledVector(up, -0.45).normalize();
  updateEnv(env);
  return env;
}

const cSunHigh = new THREE.Color(1.0, 0.66, 0.38);
const cSunLow = new THREE.Color(1.0, 0.42, 0.2);
const cHemiSkyDusk = new THREE.Color(0.2, 0.42, 0.5);
const cHemiSkyNight = new THREE.Color(0.075, 0.15, 0.27);
const cHemiGroundDusk = new THREE.Color(0.2, 0.13, 0.1);
const cHemiGroundNight = new THREE.Color(0.035, 0.05, 0.075);
const cFogDusk = new THREE.Color(0.235, 0.285, 0.262);
const cFogNight = new THREE.Color(0.022, 0.045, 0.07);

export function updateEnv(env) {
  const c = Math.cos(env.tod * TAU);
  const s = Math.sin(env.tod * TAU);
  const elDeg = 6 + 10 * c;
  const azDeg = 8 + 9 * s;
  env.sunEl = elDeg;
  dirFromAzEl(azDeg, elDeg, env.sunDir);
  // The key light sits a little above the visible sun so the valley floor still catches light.
  dirFromAzEl(azDeg, Math.max(elDeg, 12), env.lightDir);
  const n = smoothstep(4, -3, elDeg);
  env.night = n;
  env.uTime.value = env.time;
  env.uNight.value = n;
  env.sunColor.copy(cSunLow).lerp(cSunHigh, smoothstep(2, 14, elDeg));
  env.sunIntensity = 3.6 * smoothstep(-2.5, 5, elDeg);
  env.hemiSky.copy(cHemiSkyDusk).lerp(cHemiSkyNight, n);
  env.hemiGround.copy(cHemiGroundDusk).lerp(cHemiGroundNight, n);
  env.hemiIntensity = mix(1.45, 1.35, n);
  env.planetIntensity = mix(0.08, 0.95, n);
  env.fogColor.copy(cFogDusk).lerp(cFogNight, n);
  env.fogDensity = mix(0.00105, 0.00125, n);
  env.glow = mix(1.0, 2.4, n);
  env.bloom = mix(0.26, 0.5, n);
  env.exposure = mix(1.08, 1.4, n);
  return env;
}

export function timeLabel(env) {
  if (env.night > 0.85) return 'Night';
  if (env.night > 0.25) return env.tod < 0.5 ? 'Blue hour' : 'First light';
  return env.tod < 0.5 ? 'Dusk' : 'Dawn';
}
