import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { WATER_LEVEL, INNER } from './terrain.js';

const VERT = `
varying vec3 vWPos;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWPos = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = `
${SKY_GLSL}
uniform sampler2D tHeight;
uniform sampler2D tWaterN;
uniform vec3 uPlanetDir;
uniform float uPlanetCos;
varying vec3 vWPos;
#include <common>
#include <fog_pars_fragment>

void main() {
  vec2 huv = (vWPos.xz + ${INNER.toFixed(1)}) / ${(INNER * 2).toFixed(1)};
  float inside = step(0.0, huv.x) * step(huv.x, 1.0) * step(0.0, huv.y) * step(huv.y, 1.0);
  float ground = mix(-6.0, texture2D(tHeight, huv).r, inside);
  float depth = max(-ground, 0.0);

  vec3 toCam = cameraPosition - vWPos;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-4);
  float att = 1.0 / (1.0 + dist * 0.012);

  vec2 uv = vWPos.xz;
  vec2 n1 = texture2D(tWaterN, uv * 0.043 + uTime * vec2(0.006, 0.004)).xy * 2.0 - 1.0;
  vec2 n2 = texture2D(tWaterN, uv * 0.117 + uTime * vec2(-0.012, 0.009)).xy * 2.0 - 1.0;
  vec2 n3 = texture2D(tWaterN, uv * 0.37 + uTime * vec2(0.021, -0.017)).xy * 2.0 - 1.0;
  vec2 nxz = (n1 * 0.55 + n2 * 0.4 + n3 * 0.3 * att) * 0.15;
  vec3 N = normalize(vec3(nxz.x, 1.0, nxz.y));

  float ndv = max(dot(N, V), 0.0);
  float fres = 0.03 + 0.6 * pow(max(0.0001, 1.0 - ndv), 4.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.02;
  R = normalize(R);
  vec3 refl = min(skyGradient(R) * 0.72, vec3(0.62, 0.46, 0.32));
  // Rays that skim the surface meet the far hills, not the bright horizon.
  float land = 1.0 - smoothstep(0.015, 0.13, R.y);
  refl = mix(refl, vec3(0.028, 0.105, 0.11) * mix(1.0, 0.3, uNight), land * 0.92);

  // The gas giant mirrored in the lake.
  float pm = smoothstep(uPlanetCos - 0.006, uPlanetCos + 0.004, dot(R, uPlanetDir));
  refl = mix(refl, vec3(0.78, 0.64, 0.46) * mix(0.85, 0.4, uNight), pm * 0.85);

  // Low sun glitter.
  float sd = max(dot(R, normalize(uSunDir + vec3(1e-5))), 0.0);
  refl += vec3(1.0, 0.62, 0.30) * (pow(sd, 2000.0) * 0.45 + pow(sd, 200.0) * 0.02) * (1.0 - uNight);

  vec3 shallow = vec3(0.055, 0.30, 0.27);
  vec3 deep = vec3(0.010, 0.105, 0.115);
  vec3 body = mix(shallow, deep, 1.0 - exp(-depth * 0.55));
  body *= mix(1.0, 0.22, uNight);

  vec3 col = mix(body, refl, fres);
  float a = max(1.0 - exp(-depth * 1.15), fres);
  a *= smoothstep(0.0, 0.10, depth);
  gl_FragColor = vec4(col, a);
  #include <fog_fragment>
}
`;

export function createWater(terrain, tex, env) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]);
  uniforms.tHeight = { value: terrain.heightTexture() };
  uniforms.tWaterN = { value: tex.waterN };
  uniforms.uSunDir = { value: env.sunDir };
  uniforms.uNight = { value: 0 };
  uniforms.uTime = { value: 0 };
  uniforms.uPlanetDir = { value: env.planetDir };
  uniforms.uPlanetCos = { value: env.planetCos };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    fog: true
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3400, 3400, 1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = WATER_LEVEL;
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.name = 'water';

  return {
    mesh,
    update(env) {
      uniforms.uNight.value = env.night;
      uniforms.uTime.value = env.time;
    }
  };
}
