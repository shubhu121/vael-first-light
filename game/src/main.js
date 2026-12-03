import { createWorld } from './world/world.js';
import { QUALITY } from './systems/render.js';
import { createFx } from './systems/fx.js';
import { createAudio } from './systems/audio.js';
import { createHud } from './ui/hud.js';
import { Scanner } from './game/scanner.js';
import { SPECIES, SPECIES_BY_ID } from './game/species.js';
import { makeThumbnails } from './assets/thumbs.js';
import { OVERLOOK, streamDist } from './world/terrain.js';
import { timeLabel } from './world/environment.js';
import { smoothstep } from './core/math.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
const noLock = params.has('nolock') || params.has('autostart');

// ---------- Settings ----------
const settings = { sens: 1, fov: 50, vol: 0.7, quality: 'high' };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('vael-settings') || '{}'));
} catch {
  /* storage unavailable: defaults are fine */
}
const saveSettings = () => {
  try {
    localStorage.setItem('vael-settings', JSON.stringify(settings));
  } catch {
    /* ignore */
  }
};
const qualityName = QUALITY[params.get('quality')] ? params.get('quality') : QUALITY[settings.quality] ? settings.quality : 'high';

const hud = createHud();
const audio = createAudio();
audio.setVolume(settings.vol);

let world = null;
let fx = null;
let scanner = null;
let thumbs = null;

const game = {
  state: 'title',
  found: new Set(),
  motes: 0,
  time: 0,
  finished: false,
  revealed: [],
  revealT: 0,
  pulseCd: 0,
  pulsed: false,
  vista: null
};

let mouseHeld = false;
let dragging = false;
let lockError = '';
let expectUnlock = false;
let wantShot = false;
let titleFrames = 0;
let stillFrames = 0;
let last = performance.now();
let fps = 60;
let diagTimer = 0;
let diagOn = false;
let introTimer = -1;
let introStep = 0;

function boot() {
  try {
    world = createWorld(canvas, QUALITY[qualityName]);
  } catch (err) {
    hud.titleError('This game needs WebGL 2 — try a current Chrome or Edge.');
    throw err;
  }
  const { player, env, flora, camera } = world;
  fx = createFx({ scene: world.scene, terrain: world.terrain, env });
  fx.update(0);
  thumbs = makeThumbnails(world.renderer, flora.models);
  scanner = new Scanner({ camera, terrain: world.terrain, player, specimens: flora.specimens });
  camera.fov = settings.fov;
  camera.updateProjectionMatrix();
  player.sensitivity = settings.sens;
  player.onStep = (surface) => audio.step(surface);
  hud.setFound(game.found);
  hud.titleReady();
  if (params.has('autostart')) begin();
  requestAnimationFrame(frame);
}

// ---------- State ----------
function setState(s) {
  game.state = s;
  stillFrames = 0;
  titleFrames = 0;
  hud.showPause(s === 'paused');
  hud.showCodex(s === 'codex');
  if (s === 'paused') {
    audio.suspend();
    mouseHeld = false;
    world.player.keys.clear();
  } else {
    audio.resume();
  }
  world.player.enabled = s === 'playing';
  if (s === 'playing' && document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

function lock() {
  if (noLock || document.pointerLockElement === canvas) return;
  try {
    const p = canvas.requestPointerLock();
    // Some embedded browsers refuse pointer lock; drag-to-look covers that case.
    if (p && p.catch) p.catch((err) => (lockError = String(err && err.message ? err.message : err)));
  } catch (err) {
    lockError = String(err);
  }
}

function begin() {
  audio.start();
  hud.setHudVisible(true);
  hud.hideTitle();
  setState('playing');
  lock();
  if (introTimer < 0 && game.time === 0) {
    introTimer = 1.5;
    introStep = 0;
  }
}

function pause() {
  if (game.state === 'playing' || game.state === 'codex') setState('paused');
}

function resume() {
  setState('playing');
  lock();
}

function openCodex() {
  hud.renderCodex(game.found, thumbs);
  setState('codex');
}

function restart() {
  game.found.clear();
  game.motes = 0;
  game.time = 0;
  game.finished = false;
  game.vistaDone = false;
  game.revealed = [];
  game.revealT = 0;
  game.pulseCd = 0;
  game.pulsed = false;
  if (game.vista) {
    scanner.specimens.splice(scanner.specimens.indexOf(game.vista), 1);
    game.vista = null;
  }
  fx.resetMotes();
  fx.clearBeacons();
  fx.setHome(null);
  world.env.tod = 0.2;
  world.player.place(OVERLOOK.x, OVERLOOK.z, 0, -3);
  hud.setFound(game.found);
  hud.hideDiscovery();
  hud.el.title.classList.remove('ending');
  hud.el.keep.classList.add('hidden');
  game.vistaDone = false;
  hud.el.endStats.classList.add('hidden');
  hud.el.kicker.textContent = 'Xenobotany survey · moon of the gas giant Oru';
  hud.el.begin.textContent = 'Begin survey';
  introTimer = 1.5;
  introStep = 0;
  begin();
}

function catalogue(id) {
  game.found.add(id);
  audio.scanDone();
  hud.setFound(game.found);
  hud.showDiscovery(SPECIES_BY_ID[id], thumbs[id]);
  game.revealed = game.revealed.filter((s) => s.species !== id);
  if (game.found.size === SPECIES.length) {
    const y = world.terrain.heightAt(OVERLOOK.x, OVERLOOK.z);
    game.vista = { species: 'vista', x: OVERLOOK.x, y: y + 1.2, z: OVERLOOK.z, r: 3.2, range: 9 };
    scanner.specimens.push(game.vista);
    fx.setHome({ x: OVERLOOK.x, y, z: OVERLOOK.z });
    hud.showHint('Every species is catalogued. Return to the overlook.', 9);
  } else if (game.found.size === 1 && !game.pulsed) {
    hud.showHint('Press Q to send a survey pulse', 7);
  } else if (game.found.size === SPECIES.length - 1) {
    hud.showHint('One species remains — Tab opens the codex with habitat hints', 8);
  }
}

function doPulse() {
  if (game.pulseCd > 0) return;
  game.pulseCd = 5;
  game.pulsed = true;
  fx.pulse(world.player.pos);
  audio.pulse();
  const p = world.player.pos;
  const list = scanner.specimens
    .filter((s) => s.species !== 'vista' && !game.found.has(s.species) && Math.hypot(s.x - p.x, s.z - p.z) < 260)
    .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  game.revealed = list;
  game.revealT = 28;
  fx.reveal(list, 28);
  if (!list.length) hud.showHint('No uncatalogued species within range', 4);
}

function finish() {
  game.finished = true;
  game.vistaDone = true;
  audio.complete();
  if (document.pointerLockElement === canvas) {
    expectUnlock = true; // the matching pointerlockchange must not count as a lost lock
    document.exitPointerLock();
  }
  hud.setHudVisible(false);
  const m = Math.floor(game.time / 60);
  const s = Math.floor(game.time % 60);
  hud.showEnding([
    ['Species', SPECIES.length + ' / ' + SPECIES.length],
    ['Lumen motes', game.motes + ' / ' + fx.motes.length],
    ['Time', m + ':' + String(s).padStart(2, '0')]
  ]);
  setState('ending');
}

function saveShot() {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    a.download = 'vael-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + String(d.getSeconds()).padStart(2, '0') + '.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}

// ---------- Frame ----------
function tick(dt) {
  const { player, env, terrain } = world;
  game.time += dt;
  env.tod = (env.tod + (dt / 720) * (player.keys.has('KeyT') ? 18 : 1)) % 1;
  player.update(dt);
  fx.update(dt);

  const holding = player.keys.has('KeyE') || mouseHeld;
  const t = scanner.target;
  const sp = t ? t.species : null;
  const needs = !!t && (sp === 'vista' ? !game.vistaDone : !game.found.has(sp));
  if (scanner.update(dt, holding, needs)) {
    if (sp === 'vista') finish();
    else catalogue(sp);
  }
  if (scanner.scanning && !game.scanning) game.scanning = true;
  if (!scanner.scanning) game.scanning = false;

  game.pulseCd = Math.max(0, game.pulseCd - dt);
  if (game.revealT > 0) {
    game.revealT -= dt;
    if (game.revealT <= 0) {
      game.revealed = [];
      fx.clearBeacons();
    }
  }
  if (fx.collect(player.pos) >= 0) {
    game.motes++;
    audio.mote();
  }

  if (introTimer >= 0) {
    introTimer -= dt;
    if (introTimer < 0) {
      if (introStep === 0) {
        hud.showHint(document.pointerLockElement === canvas ? 'Hold E or click on a plant to scan it' : 'Drag to look · hold E on a plant to scan it', 8);
        introStep = 1;
        introTimer = 9;
      } else {
        introTimer = -1;
      }
    }
  }

  const p = player.pos;
  const h = terrain.heightAt(p.x, p.z);
  const water = Math.max(1 - smoothstep(0.3, 2.2, h), 1 - smoothstep(5, 28, streamDist(p.x, p.z)));
  audio.update(dt, { water, night: env.night, speed: player.speed, scanning: scanner.scanning, progress: scanner.progress });

  // HUD
  const cur = scanner.target;
  if (cur) {
    if (cur.species === 'vista') {
      hud.setTarget('Overlook', game.vistaDone ? 'Recorded' : 'Hold E to record the vista', !game.vistaDone);
    } else if (game.found.has(cur.species)) {
      hud.setTarget(SPECIES_BY_ID[cur.species].name, 'Catalogued', false);
    } else {
      hud.setTarget('Unknown flora', 'Hold E to scan', true);
    }
  } else {
    hud.setTarget(null);
  }
  const marks = game.revealed.map((s) => ({ bearing: (Math.atan2(s.x - p.x, -(s.z - p.z)) * 180) / Math.PI }));
  if (game.vista && !game.vistaDone) marks.push({ bearing: (Math.atan2(OVERLOOK.x - p.x, -(OVERLOOK.z - p.z)) * 180) / Math.PI, home: true });
  const left = SPECIES.length - game.found.size;
  hud.update({
    heading: player.heading,
    marks,
    motes: game.motes,
    moteTotal: fx.motes.length,
    todLabel: timeLabel(env),
    sunEl: env.sunEl,
    progress: scanner.progress,
    objective: left > 0 ? 'Species catalogued: ' + game.found.size + ' / ' + SPECIES.length : game.vistaDone ? 'Survey complete' : 'Return to the overlook'
  });
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (dt > 0) fps += (1 / dt - fps) * 0.05;

  if (game.state === 'playing') {
    tick(dt);
    world.update(dt);
    if (wantShot) {
      wantShot = false;
      saveShot();
    }
  } else if (stillFrames < 2) {
    // Behind the title and the menus the view is static: render a frame, then idle.
    stillFrames++;
    world.update(0);
  }

  if (diagOn) {
    diagTimer -= dt;
    if (diagTimer <= 0) {
      diagTimer = 0.5;
      const d = world.diagnostics();
      hud.setDiag(
        'fps ' + fps.toFixed(0) + '   draw calls ' + d.calls + '   triangles ' + d.triangles + '\n' +
        'geometries ' + d.geometries + '   textures ' + d.textures + '   programs ' + d.programs + '\n' +
        'dpr ' + d.dpr.toFixed(2) + ' (scale ' + d.scale.toFixed(1) + ')   ' + d.size[0] + 'x' + d.size[1] + '   quality ' + qualityName + '   shadows 2048 PCF'
      );
    }
  }
  requestAnimationFrame(frame);
}

// ---------- Input ----------
window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab') {
    e.preventDefault();
    if (game.state === 'playing') openCodex();
    else if (game.state === 'codex') setState('playing');
    return;
  }
  if (e.code === 'F3') {
    e.preventDefault();
    diagOn = hud.toggleDiag();
    diagTimer = 0;
    return;
  }
  if (e.repeat || !world) return;
  world.player.keys.add(e.code);
  if (game.state === 'playing') {
    if (e.code === 'KeyQ') doPulse();
    else if (e.code === 'KeyH') hud.setHudVisible(hud.el.hud.classList.contains('off'));
    else if (e.code === 'KeyP') wantShot = true;
    else if (e.code === 'Escape' && document.pointerLockElement !== canvas) pause(); // unlocked: Esc pauses directly
  } else if (game.state === 'paused' && e.code === 'Escape' && (noLock || lockError)) {
    // With pointer lock the browser keeps Esc for releasing the pointer, so resuming is a click on Resume.
    resume();
  }
});
window.addEventListener('keyup', (e) => {
  if (world) world.player.keys.delete(e.code);
});
window.addEventListener('resize', () => {
  stillFrames = 0;
});
window.addEventListener('blur', () => {
  if (world) world.player.keys.clear();
  mouseHeld = false;
});
canvas.addEventListener('mousedown', (e) => {
  if (game.state !== 'playing' || e.button !== 0) return;
  if (document.pointerLockElement === canvas) {
    mouseHeld = true; // captured pointer: holding the button scans
    return;
  }
  dragging = true; // not captured: dragging looks around, E scans
  lock();
});
window.addEventListener('mouseup', () => {
  mouseHeld = false;
  dragging = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('mousemove', (e) => {
  if (game.state !== 'playing') return;
  if (document.pointerLockElement === canvas || dragging) world.player.look(e.movementX, e.movementY);
});
document.addEventListener('pointerlockerror', () => {
  lockError = 'pointerlockerror';
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) {
    expectUnlock = false;
    return;
  }
  if (expectUnlock) {
    expectUnlock = false; // the release the ending asked for
    return;
  }
  if (game.state === 'playing' && !noLock) pause();
});

hud.el.begin.addEventListener('click', () => {
  if (game.state === 'ending') restart();
  else if (game.state === 'title') begin();
});
hud.el.keep.addEventListener('click', () => {
  hud.hideTitle();
  setState('playing');
  lock();
});
hud.bindSettings(
  settings,
  (key, value) => {
    saveSettings();
    if (key === 'sens') world.player.sensitivity = value;
    else if (key === 'fov') {
      world.camera.fov = value;
      world.camera.updateProjectionMatrix();
    } else if (key === 'vol') audio.setVolume(value);
    else if (key === 'quality') {
      const p = new URLSearchParams(location.search);
      p.set('quality', value);
      location.search = p.toString();
    }
  },
  { resume, restart }
);

// Let the title image paint before the world build blocks the main thread.
requestAnimationFrame(() => setTimeout(boot, 30));

// Test hooks: pose the camera, drive state and read renderer numbers.
window.__vael = {
  get world() {
    return world;
  },
  get game() {
    return game;
  },
  get scanner() {
    return scanner;
  },
  begin,
  get lockError() {
    return lockError;
  },
  get motes() {
    return fx.motes.map((m) => ({ x: m.x, y: m.y, z: m.z, taken: m.taken }));
  },
  get specimenCount() {
    return scanner.specimens.length;
  },
  /** Test hook: run the same code path as a completed scan. */
  catalogue,
  /** Test hook: hold or release a key through the game's own input set. */
  hold(code, down = true) {
    if (down) world.player.keys.add(code);
    else world.player.keys.delete(code);
  },
  /** Test hook: turn the view toward a world point. */
  lookAt(x, y, z) {
    const p = world.camera.position;
    const dx = x - p.x;
    const dy = y - p.y;
    const dz = z - p.z;
    world.player.yaw = Math.atan2(-dx, -dz);
    world.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  },
  setPose(x, z, yawDeg = 0, pitchDeg = 0) {
    world.player.place(x, z, yawDeg, pitchDeg);
  },
  setTime(tod) {
    world.env.tod = tod;
  },
  stats() {
    return { fps, state: game.state, found: game.found.size, motes: game.motes, ...world.diagnostics(), pos: world.player.pos.toArray(), tod: world.env.tod, night: world.env.night };
  }
};
