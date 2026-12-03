import * as THREE from 'three';
import { mix } from '../core/math.js';

/** Shared sky model (linear HDR). The water samples the same function for its reflections. */
export const SKY_GLSL = `
uniform vec3 uSunDir;
uniform float uNight;
uniform float uTime;

vec3 skyGradient(vec3 d) {
  float t = max(d.y, 0.0);
  vec2 dh = normalize(d.xz + vec2(1e-5));
  vec2 sh = normalize(uSunDir.xz + vec2(1e-5));
  float az = dot(dh, sh) * 0.5 + 0.5;
  float warm = az * az * az;
  vec3 zen = vec3(0.012, 0.075, 0.115);
  vec3 mid = vec3(0.030, 0.170, 0.210);
  vec3 horCool = vec3(0.115, 0.240, 0.245);
  vec3 horWarm = vec3(0.800, 0.400, 0.160);
  vec3 hor = mix(horCool, horWarm, warm);
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.20, t));
  col = mix(col, zen, smoothstep(0.12, 0.78, t));
  float sd = max(dot(normalize(d + vec3(1e-5)), normalize(uSunDir + vec3(1e-5))), 0.0);
  float glow = pow(sd, 70.0) * 0.5 + pow(sd, 9.0) * 0.10;
  col += vec3(1.0, 0.50, 0.20) * glow * (1.0 - uNight);
  vec3 ncol = col * vec3(0.085, 0.155, 0.26) + vec3(0.004, 0.012, 0.022);
  ncol += vec3(0.018, 0.062, 0.066) * smoothstep(0.26, 0.0, t);
  return mix(col, ncol, uNight);
}
`;

const NOISE3_GLSL = `
float h31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vn3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h31(i), h31(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 0.0)), h31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(h31(i + vec3(0.0, 0.0, 1.0)), h31(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 1.0)), h31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float fbm3(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * vn3(p);
    p = p * 2.03 + vec3(11.7, 5.3, 8.1);
    a *= 0.5;
  }
  return s;
}
`;

const DOME_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DOME_FRAG = `
${SKY_GLSL}
uniform vec3 uFogColor;
varying vec3 vDir;

float h31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 d = normalize(vDir + vec3(1e-5));
  vec3 col = skyGradient(d);

  // Stars: one candidate per cell of a 3D grid on the view sphere.
  float up = smoothstep(0.0, 0.32, d.y);
  vec3 p = d * 190.0;
  vec3 ip = floor(p);
  float h = h31(ip);
  float s = step(0.9962, h) * smoothstep(0.42, 0.05, length(fract(p) - 0.5));
  float tw = 0.65 + 0.35 * sin(uTime * (1.0 + h * 30.0) + h * 90.0);
  vec3 starCol = mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.86, 0.70), fract(h * 57.0));
  col += starCol * s * tw * up * mix(0.5, 1.7, uNight) * (0.5 + 1.8 * fract(h * 131.0));

  // Sun disc, sinking into the horizon haze.
  float sd = max(dot(d, normalize(uSunDir + vec3(1e-5))), 0.0);
  col += vec3(1.0, 0.72, 0.42) * smoothstep(0.99985, 0.99996, sd) * 14.0 * (1.0 - uNight);

  col = mix(col, uFogColor, smoothstep(0.04, -0.02, d.y));
  gl_FragColor = vec4(col, 1.0);
}
`;

const BODY_VERT = `
varying vec3 vObj;
varying vec3 vN;
varying vec3 vView;
void main() {
  vObj = normalize(position);
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vView = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const BODY_FRAG = `
${SKY_GLSL}
${NOISE3_GLSL}
uniform float uKind;
uniform float uGain;
uniform vec3 uBodyLight;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vView;

void main() {
  vec3 n = normalize(vN + vec3(1e-5));
  vec3 p = normalize(vObj + vec3(1e-5));
  vec3 viewDir = -normalize(vView + vec3(1e-5));
  vec3 sky = skyGradient(viewDir);
  vec3 col;
  if (uKind < 0.5) {
    // Banded gas giant with turbulent belts and one great storm.
    vec3 axis = normalize(vec3(0.12, 1.0, 0.05));
    float lat = dot(p, axis);
    float w1 = fbm3(p * 2.6 + vec3(4.0, 1.0, 7.0));
    float w2 = fbm3(p * 6.0 + vec3(w1 * 2.0));
    float b = lat * 8.0 + (w1 - 0.5) * 2.2 + (w2 - 0.5) * 0.8;
    float s1 = sin(b * 3.14159) * 0.5 + 0.5;
    float s2 = sin(b * 1.9 + 1.7) * 0.5 + 0.5;
    float s3 = sin(b * 5.3 + w2 * 4.0) * 0.5 + 0.5;
    col = mix(vec3(0.78, 0.64, 0.47), vec3(0.42, 0.24, 0.14), smoothstep(0.30, 0.80, s1));
    col = mix(col, vec3(0.88, 0.82, 0.72), smoothstep(0.62, 0.95, s2) * 0.75);
    col = mix(col, vec3(0.18, 0.33, 0.36), smoothstep(0.70, 0.98, s3) * 0.6);
    col = mix(col, vec3(0.36, 0.18, 0.10), smoothstep(0.55, 0.9, w2) * 0.55);
    vec3 sc = normalize(vec3(-0.33, -0.36, 0.87));
    float sd = distance(p, sc);
    float storm = smoothstep(0.30, 0.06, sd);
    float swirl = sin(sd * 55.0 + w1 * 9.0) * 0.5 + 0.5;
    col = mix(col, mix(vec3(0.78, 0.42, 0.24), vec3(0.95, 0.80, 0.62), swirl), storm * 0.8);
  } else {
    float m1 = fbm3(p * 3.0 + 2.0);
    float m2 = fbm3(p * 9.0);
    col = mix(vec3(0.46, 0.42, 0.38), vec3(0.74, 0.68, 0.58), m1);
    col *= 0.78 + 0.44 * m2;
  }
  float ndl = dot(n, normalize(uBodyLight + vec3(1e-5)));
  float lit = smoothstep(-0.22, 0.5, ndl);
  float ndv = max(dot(n, -viewDir), 0.0);
  float rim = pow(max(0.0001, 1.0 - ndv), 2.6);
  vec3 outc = col * lit * uGain + vec3(0.70, 0.80, 0.86) * rim * lit * 0.22 * uGain;
  float alpha = mix(0.10, 0.95, lit);
  alpha *= smoothstep(0.0, 0.10, ndv);
  alpha *= 1.0 - 0.75 * smoothstep(0.24, 0.02, viewDir.y);
  gl_FragColor = vec4(mix(sky, outc, alpha), 1.0);
}
`;

const RING_VERT = `
uniform vec3 uPlanetPos;
varying vec3 vLocal;
varying vec3 vRel;
void main() {
  vLocal = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vRel = wp.xyz - uPlanetPos;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const RING_FRAG = `
uniform vec3 uSunDir;
uniform vec3 uPlanetPos;
uniform vec3 uCamRel;
uniform float uPlanetR;
uniform float uInner;
uniform float uOuter;
uniform float uDim;
varying vec3 vLocal;
varying vec3 vRel;
void main() {
  float r = length(vLocal.xy);
  float t = (r - uInner) / (uOuter - uInner);
  if (t < 0.0 || t > 1.0) discard;
  float bands = 0.55 + 0.45 * sin(t * 46.0) * sin(t * 17.0 + 1.3);
  float a = smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.9, t) * (0.22 + 0.5 * bands);
  // Hidden where the planet is in front of the ring.
  vec3 rd = normalize(vRel - uCamRel);
  float tca = dot(-uCamRel, rd);
  float d2 = dot(uCamRel, uCamRel) - tca * tca;
  if (tca > 0.0 && tca < length(vRel - uCamRel) && d2 < uPlanetR * uPlanetR) discard;
  // Planet shadow across the ring.
  float along = dot(vRel, uSunDir);
  float perp = length(vRel - uSunDir * along);
  float shadow = (along < 0.0 && perp < uPlanetR) ? 0.1 : 1.0;
  gl_FragColor = vec4(vec3(0.86, 0.75, 0.60) * shadow * uDim, a * 0.32);
}
`;

const SKY_R = 2500;
const PLANET_DIST = 2200;
const PLANET_R = PLANET_DIST * Math.tan((8.7 * Math.PI) / 180);

export function createSky(env) {
  const group = new THREE.Group();
  group.name = 'sky';

  const shared = {
    uSunDir: { value: env.sunDir },
    uNight: { value: 0 },
    uTime: { value: 0 },
    uFogColor: { value: env.fogColor },
    uBodyLight: { value: env.bodyLight }
  };

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(SKY_R, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false
    })
  );
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  group.add(dome);

  const bodyGeo = new THREE.SphereGeometry(1, 72, 48);
  const makeBody = (kind, dir, radius, order) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, uKind: { value: kind }, uGain: { value: 1 } },
      vertexShader: BODY_VERT,
      fragmentShader: BODY_FRAG,
      depthWrite: false,
      depthTest: false,
      fog: false
    });
    const mesh = new THREE.Mesh(bodyGeo, mat);
    mesh.position.copy(dir).multiplyScalar(PLANET_DIST);
    mesh.scale.setScalar(radius);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };

  const planet = makeBody(0, env.planetDir, PLANET_R, -990);
  planet.rotation.set(0.16, 0.4, 0.3);

  const ringUniforms = {
    uSunDir: { value: env.bodyLight },
    uPlanetPos: { value: planet.position },
    uCamRel: { value: new THREE.Vector3() },
    uPlanetR: { value: PLANET_R },
    uInner: { value: 1.32 },
    uOuter: { value: 2.3 },
    uDim: { value: 1 }
  };
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.32, 2.3, 160, 1),
    new THREE.ShaderMaterial({
      uniforms: ringUniforms,
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      fog: false
    })
  );
  ring.rotation.x = Math.PI / 2; // into the planet's equatorial plane
  ring.renderOrder = -985;
  ring.frustumCulled = false;
  planet.add(ring);

  const moonA = makeBody(1, env.moonDirs[0], PLANET_DIST * Math.tan((1.0 * Math.PI) / 180), -980);
  const moonB = makeBody(1, env.moonDirs[1], PLANET_DIST * Math.tan((1.1 * Math.PI) / 180), -980);

  const camRel = new THREE.Vector3();

  return {
    group,
    update(camera, env) {
      group.position.copy(camera.position);
      shared.uNight.value = env.night;
      shared.uTime.value = env.time;
      const gain = mix(0.92, 0.6, env.night);
      planet.material.uniforms.uGain.value = gain;
      moonA.material.uniforms.uGain.value = gain;
      moonB.material.uniforms.uGain.value = gain;
      // World-space offset from the planet centre to the camera (the ring shader works in world units).
      ringUniforms.uCamRel.value.copy(camRel.copy(camera.position).sub(planet.position));
      ringUniforms.uDim.value = mix(0.75, 0.4, env.night);
    }
  };
}
