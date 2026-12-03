// Drives the film's live world in headless Chrome outside HyperFrames and reports what it
// draws at given film times. Development tool for designing and checking the camera path.
//   node tools/film-probe.mjs frames <film seconds, comma list> [variant, comma list]
//   node tools/film-probe.mjs map <x0,x1,z0,z1,step>     top-down heights and rock tops
//   node tools/film-probe.mjs clearance [step seconds]   camera clearance along the path
//   node tools/film-probe.mjs shots <film seconds, comma list> <output directory>   frames and a contact sheet
//   node tools/film-probe.mjs look <shots.json> <output directory>   try out camera set-ups
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { aimAt, dirFromAngles } from '../src/filmPath.js';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const filmDir = path.resolve(root, '../film');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const mode = process.argv[2] || 'frames';

function loadPuppeteer() {
  const cache = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
  for (const d of fs.readdirSync(cache)) {
    const p = path.join(cache, d, 'node_modules', 'puppeteer-core');
    if (fs.existsSync(p)) return require(p);
  }
  throw new Error('puppeteer-core not found under ' + cache);
}
function loadSharp() {
  const cache = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
  for (const d of fs.readdirSync(cache)) {
    const p = path.join(cache, d, 'node_modules', 'sharp');
    if (fs.existsSync(p)) return require(p);
  }
  throw new Error('sharp not found under ' + cache);
}
const sharp = loadSharp();

const scene = fs.readFileSync(path.join(filmDir, 'compositions/world.html'), 'utf8');
const tpl = scene.slice(scene.indexOf('<template>') + 10, scene.lastIndexOf('</template>'));
const styles = [...tpl.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
const script = tpl.match(/<script>([\s\S]*?)<\/script>/)[1];
const markup = tpl.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<script>[\s\S]*?<\/script>/, '');

const puppeteer = loadPuppeteer();
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio', '--window-size=1920,1080'],
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 },
  protocolTimeout: 900000
});
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log('[page]', m.type(), m.text()));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#03090c}#world{position:absolute;inset:0;width:1920px;height:1080px;overflow:hidden}</style></head><body></body></html>');
  await page.addScriptTag({ path: path.join(filmDir, 'assets/vael-film.min.js') });
  await page.evaluate((styles, markup) => {
    window.gsap = { timeline: () => ({}) };
    for (const s of styles) {
      const el = document.createElement('style');
      el.textContent = s;
      document.head.appendChild(el);
    }
    document.body.innerHTML = '<div id="world">' + markup + '</div>';
  }, styles, markup);
  await page.addScriptTag({ content: script });
  await page.evaluate(() => window.__hf.buildReady['world']);

  await page.evaluate(() => {
    const film = window.__vaelFilm;
    const { world } = film.debug;
    const { renderer, camera, scene, terrain, flora } = world;
    const gl = renderer.getContext();
    const W = 1920;
    const H = 1080;
    const buf = new Uint8Array(W * H * 4);
    const f3 = (v) => +v.toFixed(3);
    const dir = camera.position.clone();
    const m4 = camera.matrixWorld.clone();
    const v3 = camera.position.clone();

    // World-space triangles of every rock instance, for "how high is the rock here" queries.
    const rocks = [];
    for (const mesh of flora.group.children) {
      if (!mesh.isInstancedMesh || !mesh.material.customProgramCacheKey || mesh.material.customProgramCacheKey() !== 'vael-rock') continue;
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
    function colliderNear(x, y, z) {
      let gap = 1e9;
      let top = -1e9;
      flora.colliders.near(x, z, (c) => {
        const g = Math.hypot(c.x - x, c.z - z) - c.r;
        if (g < gap) {
          gap = g;
          top = c.top;
        }
      });
      return { gap, top };
    }

    const variants = {
      base: { setup() {}, teardown() {}, mutate: null },
      noBloom: { setup() { world.pipeline.bloom.enabled = false; }, teardown() { world.pipeline.bloom.enabled = true; }, mutate: null },
      noFlora: { setup() { flora.group.visible = false; }, teardown() { flora.group.visible = true; }, mutate: null },
      noSky: { setup() { world.sky.group.visible = false; }, teardown() { world.sky.group.visible = true; }, mutate: null },
      noWater: { setup() { world.water.mesh.visible = false; }, teardown() { world.water.mesh.visible = true; }, mutate: null },
      noFx: { setup() { film.debug.fx.group.visible = false; }, teardown() { film.debug.fx.group.visible = true; }, mutate: null },
      up1: { setup() {}, teardown() {}, mutate(cam) { cam.position.y += 1; } },
      up3: { setup() {}, teardown() {}, mutate(cam) { cam.position.y += 3; } },
      fov50: { setup() {}, teardown() {}, mutate(cam) { cam.fov = 50; cam.updateProjectionMatrix(); } }
    };
    window.__probe = { variants, rockTopAt, colliderNear };

    window.__measure = (t, variantName) => {
      const v = variants[variantName];
      v.setup();
      film.renderAt(t);
      if (v.mutate) {
        v.mutate(camera, world);
        world.pipeline.render(t);
      }
      renderer.setRenderTarget(null);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      v.teardown();
      let sum = 0;
      let dark = 0;
      let x0 = 1e9;
      let x1 = -1;
      let y0 = 1e9;
      let y1 = -1;
      const cells = new Uint32Array(48 * 27);
      for (let y = 0; y < H; y++) {
        const row = H - 1 - y; // readPixels is bottom-up
        for (let x = 0; x < W; x++) {
          const k = (row * W + x) * 4;
          const s = buf[k] + buf[k + 1] + buf[k + 2];
          sum += s;
          if (s < 3) {
            dark++;
            cells[Math.floor(y / 40) * 48 + Math.floor(x / 40)]++;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      camera.getWorldDirection(dir);
      const near = colliderNear(camera.position.x, camera.position.y, camera.position.z);
      const info = renderer.info.render;
      const res = {
        t,
        variant: variantName,
        mean: f3(sum / (W * H * 3)),
        dark: f3(dark / (W * H)),
        darkBox: dark ? [x0, y0, x1, y1] : null,
        pos: camera.position.toArray().map(f3),
        dir: dir.toArray().map(f3),
        fov: f3(camera.fov),
        ground: f3(terrain.heightAt(camera.position.x, camera.position.z)),
        rockGap: f3(near.gap),
        exposure: f3(world.env.exposure),
        bloom: f3(world.env.bloom),
        sun: f3(world.env.sunIntensity),
        calls: info.calls,
        tris: info.triangles
      };
      // coarse map of where the dark pixels are (rows top to bottom, 48 x 27 cells of 40 px)
      const rows = [];
      for (let r = 0; r < 27; r++) {
        let line = '';
        for (let c = 0; c < 48; c++) {
          const n = cells[r * 48 + c];
          line += n === 0 ? '.' : n < 40 ? 'o' : n < 800 ? 'O' : '#';
        }
        rows.push(line);
      }
      res.map = rows;
      return res;
    };

    window.__envInfo = () => {
      const e = world.env;
      return {
        planetDir: e.planetDir.toArray().map(f3),
        lightDir: e.lightDir.toArray().map(f3),
        sunEl: f3(e.sunEl),
        tod: f3(e.tod),
        rockCount: rocks.length
      };
    };

    window.__map = (x0, x1, z0, z1, step) => {
      const rows = [];
      for (let z = z0; z <= z1 + 1e-6; z += step) {
        let ground = '';
        let rock = '';
        for (let x = x0; x <= x1 + 1e-6; x += step) {
          const g = terrain.heightAt(x, z);
          const r = rockTopAt(x, z);
          ground += String(Math.round(g * 10)).padStart(4);
          rock += (r > -1e8 ? String(Math.round((r - g) * 10)) : '.').padStart(4);
        }
        rows.push('z ' + z.toFixed(1).padStart(6) + ' |' + ground + ' |' + rock);
      }
      return rows;
    };

    window.__clearance = (step) => {
      const out = [];
      for (let t = film.start; t <= film.start + film.duration + 1e-6; t += step) {
        const v = film.debug.path(t);
        const g = Math.max(terrain.heightAt(v[0], v[2]), 0);
        const r = rockTopAt(v[0], v[2]);
        const near = colliderNear(v[0], v[1], v[2]);
        const over = Math.max(g, r);
        out.push({
          t: f3(t),
          x: f3(v[0]),
          y: f3(v[1]),
          z: f3(v[2]),
          h: f3(v[1] - g),
          rock: r > -1e8 ? f3(r - g) : null,
          clear: f3(v[1] - over),
          gap: f3(near.gap)
        });
      }
      return out;
    };
  });

  async function contactSheet(tiles, labels, outFile) {
    const cols = 3;
    const cellW = 640;
    const cellH = 360;
    const labelled = [];
    for (let i = 0; i < tiles.length; i++) {
      const label = '<svg xmlns="http://www.w3.org/2000/svg" width="' + cellW + '" height="' + cellH + '"><rect x="0" y="0" width="' + Math.min(cellW, 12 + labels[i].length * 10) + '" height="26" fill="#000" opacity="0.7"/><text x="8" y="19" fill="#fff" font-size="17" font-family="monospace">' + labels[i] + '</text></svg>';
      labelled.push(await sharp(tiles[i]).resize(cellW, cellH).composite([{ input: Buffer.from(label) }]).jpeg({ quality: 84 }).toBuffer());
    }
    const rows = Math.ceil(labelled.length / cols);
    await sharp({ create: { width: cols * cellW, height: rows * cellH, channels: 3, background: '#000' } })
      .composite(labelled.map((input, i) => ({ input, left: (i % cols) * cellW, top: Math.floor(i / cols) * cellH })))
      .jpeg({ quality: 84 })
      .toFile(outFile);
    console.log('wrote', outFile);
  }

  if (mode === 'frames') {
    const times = (process.argv[3] || '3.3,7.4,9,13.2,20,25,29,33.5').split(',').map(Number);
    const variantNames = (process.argv[4] || 'base').split(',');
    for (const t of times) {
      for (const name of variantNames) {
        const r = await page.evaluate((t, name) => window.__measure(t, name), t, name);
        const map = r.map;
        delete r.map;
        console.log(JSON.stringify(r));
        if (name === variantNames[0] && map) console.log(map.join('\n'));
      }
    }
  } else if (mode === 'map') {
    const [x0, x1, z0, z1, step] = (process.argv[3] || '40,48,136,150,0.5').split(',').map(Number);
    console.log(JSON.stringify(await page.evaluate(() => window.__envInfo())));
    console.log('columns: x from ' + x0 + ' to ' + x1 + ' step ' + step + '; left = ground height in dm, right = rock top above ground in dm');
    console.log((await page.evaluate((a, b, c, d, e) => window.__map(a, b, c, d, e), x0, x1, z0, z1, step)).join('\n'));
  } else if (mode === 'shots') {
    const times = (process.argv[3] || '3.3,7.4,9,13.2,20,25,29,33.5').split(',').map(Number);
    const outDir = process.argv[4] || path.join(root, 'tools', '.shots');
    fs.mkdirSync(outDir, { recursive: true });
    const tiles = [];
    const labels = [];
    for (const t of times) {
      const r = await page.evaluate((t) => window.__measure(t, 'base'), t);
      const file = path.join(outDir, 't' + t.toFixed(2) + '.jpg');
      await page.screenshot({ path: file, type: 'jpeg', quality: 84 });
      tiles.push(file);
      labels.push(t.toFixed(2) + ' s');
      console.log(JSON.stringify({ t, mean: r.mean, dark: r.dark, pos: r.pos, dir: r.dir, fov: r.fov }));
    }
    await contactSheet(tiles, labels, path.join(outDir, 'sheet.jpg'));
  } else if (mode === 'look') {
    // shots.json: [{ name, t, pos: [x, y, z], target: [x, y, z], sx, sy, fov }] - the camera at pos is
    // aimed so that target lands at screen fraction (sx, sy).
    const shots = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
    const outDir = process.argv[4] || path.join(root, 'tools', '.shots');
    fs.mkdirSync(outDir, { recursive: true });
    const tiles = [];
    const labels = [];
    for (const s of shots) {
      const look = aimAt(new THREE.Vector3(...s.pos), new THREE.Vector3(...s.target), s.sx, s.sy, s.fov);
      const dir = dirFromAngles(look.yaw, look.pitch);
      const t = s.t || 3.2;
      await page.evaluate((s, dir, t) => {
        const { world } = window.__vaelFilm.debug;
        const { camera } = world;
        window.__vaelFilm.renderAt(t);
        camera.position.set(s.pos[0], s.pos[1], s.pos[2]);
        camera.up.set(0, 1, 0);
        camera.lookAt(s.pos[0] + dir.x, s.pos[1] + dir.y, s.pos[2] + dir.z);
        camera.fov = s.fov;
        camera.updateProjectionMatrix();
        world.sky.update(camera, world.env);
        world.pipeline.render(t);
      }, s, { x: dir.x, y: dir.y, z: dir.z }, t);
      const file = path.join(outDir, 'look-' + s.name + '.jpg');
      await page.screenshot({ path: file, type: 'jpeg', quality: 84 });
      tiles.push(file);
      labels.push(s.name);
      console.log(s.name, 'yaw', look.yaw.toFixed(2), 'pitch', look.pitch.toFixed(2));
    }
    await contactSheet(tiles, labels, path.join(outDir, 'look.jpg'));
  } else if (mode === 'clearance') {
    const step = Number(process.argv[3] || 0.2);
    const rows = await page.evaluate((s) => window.__clearance(s), step);
    for (const r of rows) {
      const flag = r.clear < 0.5 ? '  <-- LOW' : r.gap < 0 && r.clear < 1 ? '  <-- IN ROCK' : '';
      console.log([r.t.toFixed(1).padStart(5), 'x', r.x.toFixed(2).padStart(7), 'y', r.y.toFixed(2).padStart(6), 'z', r.z.toFixed(2).padStart(7), 'h', r.h.toFixed(2).padStart(6), 'rock', String(r.rock === null ? '-' : r.rock.toFixed(2)).padStart(5), 'clear', r.clear.toFixed(2).padStart(6), 'gap', r.gap.toFixed(2).padStart(7)].join(' ') + flag);
    }
  } else {
    throw new Error('unknown mode ' + mode);
  }
} finally {
  await browser.close();
}
