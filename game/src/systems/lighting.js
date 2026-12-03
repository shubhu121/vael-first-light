import * as THREE from 'three';

const SHADOW_HALF = 95;
const SHADOW_SIZE = 2048;

/** Key (sun), sky fill and planet-shine. One shadow-casting light keeps the budget. */
export function createLighting(scene, env) {
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
  const sc = sun.shadow.camera;
  sc.left = -SHADOW_HALF;
  sc.right = SHADOW_HALF;
  sc.top = SHADOW_HALF;
  sc.bottom = -SHADOW_HALF;
  sc.near = 1;
  sc.far = 560;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.09;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(hemi);

  const planet = new THREE.DirectionalLight(0xc4dcff, 0);
  scene.add(planet);
  scene.add(planet.target);

  const right = new THREE.Vector3();
  const upv = new THREE.Vector3();
  const snapped = new THREE.Vector3();
  const texel = (SHADOW_HALF * 2) / SHADOW_SIZE;
  let frame = 0;
  sun.shadow.autoUpdate = false;

  return {
    sun,
    hemi,
    planet,
    update(focus, env, always = false) {
      sun.color.copy(env.sunColor);
      sun.intensity = env.sunIntensity;
      sun.castShadow = env.sunIntensity > 0.02;
      // Casters are static, so the map is refreshed every other frame (none while the sun is down).
      sun.shadow.needsUpdate = sun.castShadow && (always || frame++ % 2 === 0);
      hemi.color.copy(env.hemiSky);
      hemi.groundColor.copy(env.hemiGround);
      hemi.intensity = env.hemiIntensity;
      planet.intensity = env.planetIntensity;
      planet.position.copy(focus).addScaledVector(env.planetDir, 120);
      planet.target.position.copy(focus);

      // Follow the player with the shadow box, snapped to shadow texels to avoid shimmer.
      const lz = env.lightDir;
      right.set(0, 1, 0).cross(lz).normalize();
      upv.copy(lz).cross(right);
      const px = Math.round(focus.dot(right) / texel) * texel;
      const py = Math.round(focus.dot(upv) / texel) * texel;
      const pz = focus.dot(lz);
      snapped.set(0, 0, 0).addScaledVector(right, px).addScaledVector(upv, py).addScaledVector(lz, pz);
      sun.target.position.copy(snapped);
      sun.position.copy(snapped).addScaledVector(lz, 280);
    }
  };
}
