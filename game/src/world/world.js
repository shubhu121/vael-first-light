import * as THREE from 'three';
import { createPipeline } from '../systems/render.js';
import { createLighting } from '../systems/lighting.js';
import { createEnv, updateEnv } from './environment.js';
import { Terrain, OVERLOOK } from './terrain.js';
import { createSky } from './sky.js';
import { createWater } from './water.js';
import { createTextures } from '../assets/textures.js';
import { Player } from '../core/player.js';
import { populate } from '../assets/scatter.js';

/** Builds the scene graph and owns the per-frame simulation and render. */
export function createWorld(canvas, quality) {
  const pipeline = createPipeline(canvas, quality);
  const renderer = pipeline.renderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.25, 4000);
  const env = createEnv();
  scene.fog = new THREE.FogExp2(0xffffff, env.fogDensity);

  const tex = createTextures(renderer);
  const terrain = new Terrain();
  scene.add(terrain.buildMeshes(tex));

  const sky = createSky(env);
  scene.add(sky.group);

  const water = createWater(terrain, tex, env);
  scene.add(water.mesh);

  const lighting = createLighting(scene, env);
  const player = new Player(camera, terrain);
  player.place(OVERLOOK.x, OVERLOOK.z, 0, -3);

  const flora = populate({ terrain, tex, env, quality });
  scene.add(flora.group);
  player.colliders = flora.colliders;
  flora.warm(player.pos);

  pipeline.attach(scene, camera);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pipeline.resize(w, h);
  }
  window.addEventListener('resize', resize);

  function update(dt) {
    env.time += dt;
    updateEnv(env);
    scene.fog.color.copy(env.fogColor);
    scene.fog.density = env.fogDensity;
    renderer.toneMappingExposure = env.exposure;

    player.update(dt);
    flora.update(player.pos, dt);
    sky.update(camera, env);
    water.update(env);
    lighting.update(player.pos, env);
    if (pipeline.bloom) pipeline.bloom.strength = env.bloom;
    if (dt > 0) pipeline.adapt(dt);
    pipeline.render(env.time);
  }

  function diagnostics() {
    const i = renderer.info;
    return {
      calls: i.render.calls,
      triangles: i.render.triangles,
      geometries: i.memory.geometries,
      textures: i.memory.textures,
      programs: i.programs ? i.programs.length : 0,
      dpr: renderer.getPixelRatio(),
      scale: pipeline.scale,
      size: [renderer.domElement.width, renderer.domElement.height]
    };
  }

  return { pipeline, renderer, scene, camera, env, terrain, tex, sky, water, lighting, player, flora, update, resize, diagnostics };
}
