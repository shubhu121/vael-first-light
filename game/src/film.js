import * as THREE from 'three';
import { createWorld } from './world/world.js';
import { QUALITY } from './systems/render.js';
import { createFx } from './systems/fx.js';
import { createHud } from './ui/hud.js';
import { Scanner } from './game/scanner.js';
import { SPECIES, SPECIES_BY_ID } from './game/species.js';
import { makeThumbnails } from './assets/thumbs.js';
import { updateEnv, timeLabel } from './world/environment.js';
import { clamp, smoothstep, DEG } from './core/math.js';
import { START, DURATION, T, buildFilmPath } from './filmPath.js';

export { START, DURATION };

/** Seconds the survey pulse leaves its beacons up; they are gone before the closing frame. */
const BEACON_LIFE = 16.5;

/**
 * Builds the real game world and exposes renderAt(t): every frame is a pure function of film
 * time, so HyperFrames can seek it in any order.
 */
export function create(canvas) {
  const world = createWorld(canvas, QUALITY.high);
  const { env, terrain, camera, flora, lighting, pipeline, renderer, scene } = world;
  const fx = createFx({ scene, terrain, env });
  const hud = createHud();
  const tapeLabels = hud.el.tape.querySelectorAll('.dir');
  const scanner = new Scanner({ camera, terrain, player: world.player, specimens: flora.specimens });
  const thumbs = makeThumbnails(renderer, flora.models);
  const bulb = flora.specimens.find((s) => s.species === 'bulb' && Math.hypot(s.x - 44, s.z - 140) < 1);
  const { path } = buildFilmPath({ terrain, bulb, planetDir: env.planetDir });

  // Grass for the whole route is built once, so frames never depend on the previous frame.
  const samples = [];
  for (let t = START; t <= START + DURATION + 0.01; t += 0.5) {
    const v = path(t);
    samples.push([v[0], v[2]]);
  }
  flora.warmPath(samples);

  const pulseAt = path(T.pulse);
  const pulsePos = new THREE.Vector3(pulseAt[0], terrain.heightAt(pulseAt[0], pulseAt[2]), pulseAt[2]);
  fx.pulse(pulsePos);
  // Beacons mark species that are away from the camera's own route, so no pillar passes through the lens.
  const route = [];
  for (let t = T.pulse; t <= START + DURATION; t += 0.25) {
    const v = path(t);
    route.push([v[0], v[2]]);
  }
  const routeGap = (s) => Math.min(...route.map(([x, z]) => Math.hypot(s.x - x, s.z - z)));
  const pulseList = scanner.specimens
    .filter((s) => s.species !== 'bulb' && Math.hypot(s.x - pulsePos.x, s.z - pulsePos.z) < 260 && routeGap(s) > 14)
    .sort((a, b) => Math.hypot(a.x - pulsePos.x, a.z - pulsePos.z) - Math.hypot(b.x - pulsePos.x, b.z - pulsePos.z));
  hud.fillDiscovery(SPECIES_BY_ID.bulb, thumbs.bulb);

  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const NONE = new Set();
  const ONE = new Set(['bulb']);
  const HINTS = [
    [6.4, 8.4, 'Hold E or click on a plant to scan it'],
    [9.9, 12.6, 'Press Q to send a survey pulse'],
    [16.6, 19.6, 'Hold T to let time pass']
  ];

  function updateHud(t) {
    const on = smoothstep(T.hudIn, T.hudIn + 0.4, t) * (1 - smoothstep(T.hudOut, T.hudOut + 0.7, t));
    hud.el.hud.style.opacity = on.toFixed(3);
    const found = t >= T.scan1;
    hud.setFound(found ? ONE : NONE);
    const target = scanner.pick(camera.position, dir);
    if (target && target.species === 'bulb' && t >= T.lock && t < T.card1) {
      if (found) hud.setTarget(SPECIES_BY_ID.bulb.name, 'Catalogued', false);
      else hud.setTarget('Unknown flora', 'Hold E to scan', true);
    } else {
      hud.setTarget(null);
    }
    const age = t - T.pulse;
    const marks = age >= 0 && age < BEACON_LIFE ? pulseList.map((s) => ({ bearing: Math.atan2(s.x - pos.x, -(s.z - pos.z)) / DEG })) : [];
    const hint = HINTS.find((h) => t >= h[0] && t < h[1]);
    hud.el.hint.textContent = hint ? hint[2] : '';
    hud.el.hint.classList.toggle('on', !!hint);
    hud.setDiscoveryVisible(t >= T.scan1 && t < T.card1);
    const heading = ((Math.atan2(dir.x, -dir.z) / DEG) % 360 + 360) % 360;
    hud.update({
      heading,
      marks,
      motes: 0,
      moteTotal: fx.motes.length,
      todLabel: timeLabel(env),
      sunEl: env.sunEl,
      progress: found ? 0 : clamp((t - T.scan0) / (T.scan1 - T.scan0), 0, 1),
      objective: 'Species catalogued: ' + (found ? 1 : 0) + ' / ' + SPECIES.length
    });
    // The compass mask hides tape labels outside its window (57.5 degrees either side); hide them
    // outright, so nothing invisible is laid out across the rest of the HUD.
    for (const lab of tapeLabels) {
      lab.style.visibility = Math.abs(parseFloat(lab.style.left) / 4 - heading) > 60 ? 'hidden' : '';
    }
  }

  function renderAt(t) {
    const tt = clamp(t, START, START + DURATION);
    const v = path(tt);
    pos.set(v[0], v[1], v[2]);
    dir.set(v[3], v[4], v[5]).normalize();
    env.time = tt;
    env.tod = 0.2 + 0.27 * smoothstep(T.time0, T.time1, tt);
    updateEnv(env);
    scene.fog.color.copy(env.fogColor);
    scene.fog.density = env.fogDensity;
    renderer.toneMappingExposure = env.exposure;

    camera.position.copy(pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(pos.x + dir.x, pos.y + dir.y, pos.z + dir.z);
    if (Math.abs(camera.fov - v[6]) > 1e-4) {
      camera.fov = v[6];
      camera.updateProjectionMatrix();
    }

    flora.update(pos, 0);
    const age = tt - T.pulse;
    // reveal first: it sets each beacon's remaining life, and update then hides or fades from it.
    fx.reveal(age >= 0 ? pulseList : [], BEACON_LIFE, Math.max(0, age));
    fx.update(0, age >= 0 ? age / 2.4 : -1);
    world.sky.update(camera, env);
    world.water.update(env);
    lighting.update(pos, env, true);
    if (pipeline.bloom) pipeline.bloom.strength = env.bloom;
    pipeline.render(tt);
    updateHud(tt);
    return tt;
  }

  // `debug` exposes the live world for inspection (Studio console, tools/film-probe.mjs).
  return { renderAt, start: START, duration: DURATION, debug: { world, fx, hud, scanner, path, T } };
}

// The film project loads this bundle as a classic script and drives it from its scene.
if (typeof window !== 'undefined') window.VaelFilm = { create, START, DURATION };
