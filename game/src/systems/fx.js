import * as THREE from 'three';
import { Noise, mulberry32 } from '../core/noise.js';
import { smoothstep, TAU } from '../core/math.js';

/** Lumen mote sites: a loose route through every part of the valley. */
const MOTE_SITES = [
  [37, 131], [45, 104], [30, 70], [60, 34], [18, 12], [-45, 10], [-105, 4], [-28, 118], [-58, 152], [-20, 178],
  [-95, 70], [-110, -10], [172, 22], [186, 34], [240, 12], [292, -28], [322, 38], [62, 196], [18, 226], [118, 246],
  [150, 120], [-60, 60], [95, 60], [10, 172]
];

function mistTexture() {
  const size = 256;
  const N = new Noise(99);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = N.tfbm(x / size, y / size, 4, 4);
      const k = (y * size + x) * 4;
      data[k] = 255;
      data[k + 1] = 255;
      data[k + 2] = 255;
      data[k + 3] = smoothstep(0.38, 0.82, n) * 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const MOTE_VERT = `
uniform float uTime;
uniform float uSize;
uniform vec3 uBox;
uniform float uNight;
varying float vA;
varying float vHue;
void main() {
  vec3 p = position * uBox;
  p.x += sin(uTime * 0.11 + position.y * 40.0) * 1.5 + uTime * 0.25;
  p.y += sin(uTime * 0.23 + position.x * 30.0) * 0.8 + uTime * 0.06;
  p.z += cos(uTime * 0.13 + position.z * 50.0) * 1.5;
  vec3 rel = mod(p - cameraPosition, uBox) - uBox * 0.5;
  vec4 mv = viewMatrix * vec4(cameraPosition + rel, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  gl_PointSize = min(uSize * (0.6 + position.x) / max(d, 0.5), 12.0);
  vA = smoothstep(uBox.x * 0.5, uBox.x * 0.3, length(rel)) * smoothstep(0.3, 2.0, d) * mix(0.35, 1.0, uNight);
  vHue = position.z;
}
`;

const MOTE_FRAG = `
uniform vec3 uColA;
uniform vec3 uColB;
varying float vA;
varying float vHue;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, r);
  vec3 col = mix(uColA, uColB, step(0.7, vHue)) * 1.6;
  gl_FragColor = vec4(col * a * vA, 1.0);
}
`;

const HALO_VERT = `
attribute float aPhase;
uniform float uTime;
uniform float uSize;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize / max(-mv.z, 0.5);
  vA = 0.55 + 0.45 * sin(uTime * 2.2 + aPhase);
}
`;

const HALO_FRAG = `
uniform vec3 uColor;
varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, r);
  gl_FragColor = vec4(uColor * a * a * vA, 1.0);
}
`;

const BEACON_VERT = `
uniform float uWidth;
varying float vH;
varying float vU;
void main() {
  vH = uv.y;
  vU = uv.x;
  // Upright billboard: always faces the camera around the vertical axis.
  vec3 center = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 toCam = cameraPosition - center;
  toCam.y = 0.0;
  toCam = normalize(toCam + vec3(1e-5));
  vec3 right = vec3(toCam.z, 0.0, -toCam.x);
  vec3 wp = center + right * position.x * uWidth + vec3(0.0, position.y, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const BEACON_FRAG = `
uniform vec3 uColor;
uniform float uAlpha;
varying float vH;
varying float vU;
void main() {
  float across = 1.0 - abs(vU * 2.0 - 1.0);
  float a = (1.0 - vH) * (1.0 - vH) * (1.0 - vH) * across * across * uAlpha;
  gl_FragColor = vec4(uColor * a, 1.0);
}
`;

/** Mist sheets, drifting spores, collectible lumen motes, the survey pulse and target beacons. */
export function createFx({ scene, terrain, env }) {
  const group = new THREE.Group();
  group.name = 'fx';
  scene.add(group);

  // ---- Mist over the lake ----
  const mistTex = mistTexture();
  const mists = [];
  for (const [y, opacity, sx, sz, speed] of [[1.0, 0.2, 1.0, 1.0, 0.004], [3.4, 0.13, 1.1, 0.95, -0.003]]) {
    const mat = new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity, depthWrite: false, fog: true });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(680 * sx, 250 * sz), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(20, y, -95);
    mesh.renderOrder = 2;
    group.add(mesh);
    mists.push({ mesh, mat, speed });
  }

  // ---- Drifting spores around the player ----
  const SPORES = 520;
  const seeds = new Float32Array(SPORES * 3);
  const seedRnd = mulberry32(90210); // seeded so every render of the film is identical
  for (let i = 0; i < seeds.length; i++) seeds[i] = seedRnd();
  const sporeGeo = new THREE.BufferGeometry();
  sporeGeo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const sporeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: env.uTime,
      uNight: env.uNight,
      uSize: { value: 70 },
      uBox: { value: new THREE.Vector3(70, 14, 70) },
      uColA: { value: new THREE.Color(1.0, 0.82, 0.45) },
      uColB: { value: new THREE.Color(0.45, 1.0, 0.9) }
    },
    vertexShader: MOTE_VERT,
    fragmentShader: MOTE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const spores = new THREE.Points(sporeGeo, sporeMat);
  spores.frustumCulled = false;
  spores.renderOrder = 3;
  group.add(spores);

  // ---- Lumen motes (collectibles) ----
  const motes = MOTE_SITES.map(([x, z], i) => ({ x, y: terrain.heightAt(x, z) + 1.25, z, phase: i * 1.7, taken: false }));
  const moteMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.8, 0.8) }), motes.length);
  moteMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  moteMesh.frustumCulled = false;
  group.add(moteMesh);
  const haloPos = new Float32Array(motes.length * 3);
  const haloPhase = new Float32Array(motes.length);
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  haloGeo.setAttribute('aPhase', new THREE.BufferAttribute(haloPhase, 1));
  const haloMat = new THREE.ShaderMaterial({
    uniforms: { uTime: env.uTime, uSize: { value: 520 }, uColor: { value: new THREE.Color(1.0, 0.72, 0.34) } },
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const halos = new THREE.Points(haloGeo, haloMat);
  halos.frustumCulled = false;
  halos.renderOrder = 3;
  group.add(halos);
  const _m = new THREE.Matrix4();
  for (let i = 0; i < motes.length; i++) {
    haloPhase[i] = motes[i].phase;
    haloPos[i * 3] = motes[i].x;
    haloPos[i * 3 + 1] = motes[i].y;
    haloPos[i * 3 + 2] = motes[i].z;
  }

  // ---- Survey pulse ring ----
  const pulseMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.5, 1.4, 1.25),
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const pulse = new THREE.Mesh(new THREE.RingGeometry(0.97, 1.0, 128), pulseMat);
  pulse.rotation.x = -Math.PI / 2;
  pulse.visible = false;
  pulse.renderOrder = 4;
  group.add(pulse);
  let pulseT = -1;

  // ---- Beacons over revealed targets ----
  const beaconGeo = new THREE.PlaneGeometry(1, 46);
  beaconGeo.translate(0, 23, 0);
  const beacons = [];
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0.75, 0.5, 0.22) }, uAlpha: { value: 0 }, uWidth: { value: 0.8 } },
      vertexShader: BEACON_VERT,
      fragmentShader: BEACON_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(beaconGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 4;
    group.add(mesh);
    beacons.push({ mesh, mat, life: 0, max: 1 });
  }
  let home = null;

  function placeBeacon(b, x, y, z, life, color) {
    b.mesh.position.set(x, y, z);
    b.life = life;
    b.max = life;
    b.mesh.visible = true;
    if (color) b.mat.uniforms.uColor.value.copy(color);
  }

  return {
    group,
    motes,
    /** Returns the index of a mote collected this frame, or -1. */
    collect(playerPos, radius = 1.7) {
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        if (m.taken) continue;
        const dx = m.x - playerPos.x;
        const dy = m.y - (playerPos.y + 1.0);
        const dz = m.z - playerPos.z;
        if (dx * dx + dy * dy + dz * dz < radius * radius) {
          m.taken = true;
          return i;
        }
      }
      return -1;
    },
    resetMotes() {
      for (const m of motes) m.taken = false;
    },
    pulse(pos) {
      pulse.position.set(pos.x, pos.y + 0.4, pos.z);
      pulseT = 0;
      pulse.visible = true;
    },
    /** Light pillars over the given targets for `life` seconds. */
    reveal(targets, life, age = 0) {
      for (const b of beacons) b.life = 0;
      targets.slice(0, beacons.length).forEach((t, i) => {
        placeBeacon(beacons[i], t.x, t.y - 0.4, t.z, life);
        beacons[i].max = life;
        beacons[i].life = life - age;
      });
    },
    setHome(pos) {
      if (home) {
        group.remove(home.mesh);
        home.mat.dispose();
        home = null;
      }
      if (!pos) return;
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(0.3, 0.85, 0.78) }, uAlpha: { value: 0.6 }, uWidth: { value: 1.4 } },
        vertexShader: BEACON_VERT,
        fragmentShader: BEACON_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(beaconGeo, mat);
      mesh.position.set(pos.x, pos.y, pos.z);
      mesh.renderOrder = 4;
      group.add(mesh);
      home = { mesh, mat };
    },
    clearBeacons() {
      for (const b of beacons) b.life = 0;
    },
    /** @param pulseProgress optional 0..1 to place the survey pulse ring directly (film mode) */
    update(dt, pulseProgress) {
      const t = env.time;
      if (pulseProgress !== undefined) {
        pulseT = pulseProgress >= 0 && pulseProgress < 1 ? pulseProgress * 2.4 : -1;
        pulse.visible = pulseT >= 0;
      }
      for (const m of mists) {
        m.mat.color.copy(env.fogColor).multiplyScalar(1.25);
        m.mesh.material.map.offset.x = t * m.speed;
      }
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        const s = m.taken ? 0 : 1 + 0.12 * Math.sin(t * 3.1 + m.phase);
        const y = m.y + Math.sin(t * 1.3 + m.phase) * 0.12;
        _m.makeScale(s, s, s).setPosition(m.x, y, m.z);
        moteMesh.setMatrixAt(i, _m);
        haloPos[i * 3 + 1] = y;
      }
      moteMesh.instanceMatrix.needsUpdate = true;
      haloGeo.attributes.position.needsUpdate = true;

      if (pulseT >= 0) {
        pulseT += dt / 2.4;
        const p = Math.min(pulseT, 1);
        const r = 1 + p * 240;
        pulse.scale.set(r, r, 1);
        pulseMat.opacity = (1 - p) * (1 - p);
        if (pulseT >= 1) {
          pulseT = -1;
          pulse.visible = false;
        }
      }
      for (const b of beacons) {
        if (b.life <= 0) {
          b.mesh.visible = false;
          continue;
        }
        b.life -= dt;
        const fade = Math.min(1, b.life / 3, (b.max - b.life) / 0.6);
        b.mat.uniforms.uAlpha.value = 0.6 * Math.max(0, fade);
      }
      if (home) home.mat.uniforms.uAlpha.value = 0.45 + 0.15 * Math.sin(t * 2.0);
    }
  };
}
