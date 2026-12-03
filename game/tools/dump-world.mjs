// Prints the scan targets and big rocks of the generated valley (same seeds as the game).
import { Terrain } from '../src/world/terrain.js';
import { createEnv } from '../src/world/environment.js';
import { populate } from '../src/assets/scatter.js';

const terrain = new Terrain();
const tex = {};
for (const k of ['rock', 'moss', 'soil', 'sand', 'bark', 'detailN', 'waterN', 'leaf', 'leafN']) tex[k] = {};
const env = createEnv();
const flora = populate({ terrain, tex, env, quality: { density: 1 } });
const f = (v) => +v.toFixed(2);
console.log('specimens');
for (const s of flora.specimens) console.log(s.species.padEnd(7), String(s.x).padStart(7), String(s.z).padStart(7), 'y', f(s.y), 'ground', f(terrain.heightAt(s.x, s.z)), 'r', s.r);
console.log('big rocks (colliders with r >= 0.6)');
const rocks = flora.colliders.list.filter((c) => c.r >= 0.6 && c.top - terrain.heightAt(c.x, c.z) < 4);
for (const c of rocks) console.log('rock', String(f(c.x)).padStart(7), String(f(c.z)).padStart(7), 'r', f(c.r), 'top', f(c.top), 'ground', f(terrain.heightAt(c.x, c.z)));
console.log('counts', JSON.stringify(flora.counts));
