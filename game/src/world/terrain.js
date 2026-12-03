import * as THREE from 'three';
import { Noise } from '../core/noise.js';
import { smoothstep, mix } from '../core/math.js';

export const WATER_LEVEL = 0;
export const INNER = 320; // half-size of the high-resolution playable square (m)
export const OUTER = 1600; // half-size of the low-resolution surround (m)
export const CELL = 3.2;
export const OVERLOOK = { x: 40, z: 148 };
export const BOUNDARY = 345;

const N = new Noise(90210);

const STREAM_CTRL = [
  [58, 0], [52, 30], [40, 62], [50, 96], [62, 132], [84, 176], [124, 224], [176, 276],
  [230, 330], [280, 400], [330, 480], [400, 600], [500, 780], [640, 1000], [800, 1250]
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Smoothed stream centre line from the lake shore to the south-east. */
export const STREAM = (() => {
  const out = [];
  const P = STREAM_CTRL;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)];
    const p1 = P[i];
    const p2 = P[i + 1];
    const p3 = P[Math.min(P.length - 1, i + 2)];
    const steps = i < 9 ? 5 : 2;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  out.push(P[P.length - 1]);
  return out;
})();

/** Distance from (x, z) to the stream centre line. */
export function streamDist(x, z) {
  if (z < -12) return Math.hypot(x - STREAM[0][0], z - STREAM[0][1]);
  let best = 1e12;
  for (let i = 0; i < STREAM.length - 1; i++) {
    const ax = STREAM[i][0];
    const az = STREAM[i][1];
    const dx = STREAM[i + 1][0] - ax;
    const dz = STREAM[i + 1][1] - az;
    let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t - x;
    const pz = az + dz * t - z;
    const d = px * px + pz * pz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** How far (m) a point lies inside the western cliff plateau; <= 0 means valley floor. */
export function cliffDepth(x, z) {
  return -150 + 75 * smoothstep(-20, 150, z) + 24 * N.fbm(z * 0.012 + 11.3, 3.3, 3) - x;
}

/** Analytic terrain height. Used to fill the grids; gameplay samples the grids. */
export function rawHeight(x, z) {
  const n1 = N.fbm(x * 0.011, z * 0.011, 4);
  const n2 = N.fbm(x * 0.055 + 40.5, z * 0.055 - 17.2, 3);
  let h = 0.75 + 0.3 * n1 + 0.1 * n2;

  // Lake basin: elongated east-west, near shore about 145 m north of the overlook.
  const lx = (x - 20) / 300;
  const lz = (z + 85) / 100;
  const ld = Math.sqrt(lx * lx + lz * lz) + 0.14 * N.fbm(x * 0.009 + 7.1, z * 0.009 + 3.3, 3);
  h = mix(h, -5.0 - 1.8 * n1, smoothstep(1.0, 0.6, ld));

  // Rocky rise behind (west of) the overlook.
  const ridge = smoothstep(26, -50, x) * smoothstep(60, 125, z) * smoothstep(275, 205, z);
  h += ridge * (8.5 + 4.0 * N.fbm(x * 0.03 + 5.5, z * 0.03, 3));

  // The overlook knoll.
  const ox = x - OVERLOOK.x;
  const oz = z - OVERLOOK.z;
  h += 6.5 * Math.exp(-(ox * ox + oz * oz) / (2 * 14 * 14)) * (1 + 0.2 * n2);

  // Outcrop on the right-hand shore (palms stand on it in the art piece).
  const kx = x - 178;
  const kz = z - 22;
  h += 13 * Math.exp(-(kx * kx + kz * kz) / (2 * 15 * 15));

  // Eastern hill.
  const ex = x - 335;
  const ez = z + 5;
  h += 42 * Math.exp(-(ex * ex + ez * ez) / (2 * 115 * 115)) * (1 + 0.22 * N.fbm(x * 0.018, z * 0.018 + 9.4, 3));

  // Far shore hills.
  h += smoothstep(-178, -300, z) * (6 + 14 * (0.5 + 0.5 * N.fbm(x * 0.006 + 3.7, z * 0.006, 3)));

  // Western cliffs with two terraces.
  const edge = -150 + 75 * smoothstep(-20, 150, z) + 24 * N.fbm(z * 0.012 + 11.3, 3.3, 3);
  const c = edge - x;
  const t1 = smoothstep(0, 9, c);
  const t2 = smoothstep(40, 52, c);
  const cliff = (17 * t1 + 31 * t2 + 10 * N.ridged(x * 0.012, z * 0.012, 4) * t1) * smoothstep(330, 230, z) * smoothstep(-360, -250, z);
  h += cliff;

  // Stream valley stays open through the southern rim and the distant mountains.
  const sd = streamDist(x, z);
  const gap = smoothstep(30, 120, sd);
  h += smoothstep(255, 430, z) * gap * (26 + 48 * (0.5 + 0.5 * N.fbm(x * 0.005 - 9.1, z * 0.005 + 5.2, 4)));
  const r = Math.sqrt(x * x + z * z);
  h += smoothstep(560, 1100, r) * gap * (16 + 62 * N.ridged(x * 0.0017 + 5.5, z * 0.0017 - 2.1, 5));

  // Stream channel, carved last so it always holds water.
  h = mix(h, Math.min(h, -0.5), smoothstep(9.0, 2.0, sd));
  return h;
}

const _b = [0, 0, 0, 0];
/** Splat weights: meadow, sand, moss, rock. */
export function biomeAt(x, z, h, ny) {
  const rock = smoothstep(0.84, 0.6, ny);
  const sand = smoothstep(0.32, 0.08, h) * (1 - rock);
  let meadow = smoothstep(0.6, 0.82, ny) * smoothstep(0.3, 0.45, h) * (1 - smoothstep(3.0, 4.4, h));
  meadow *= smoothstep(-0.55, -0.15, N.fbm(x * 0.021 + 2.2, z * 0.021 - 6.6, 3));
  meadow *= (1 - rock) * (1 - sand);
  const moss = Math.max(0, 1 - rock - sand - meadow);
  _b[0] = meadow;
  _b[1] = sand;
  _b[2] = moss;
  _b[3] = rock;
  return _b;
}

function makeTerrainMaterial(tex) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tRock = { value: tex.rock };
    shader.uniforms.tMoss = { value: tex.moss };
    shader.uniforms.tSoil = { value: tex.soil };
    shader.uniforms.tSand = { value: tex.sand };
    shader.uniforms.tDetailN = { value: tex.detailN };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSplat;\nvarying vec4 vSplat;\nvarying vec3 vWPos;\nvarying vec3 vWNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = aSplat;\nvWPos = position;\nvWNormal = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D tRock;\nuniform sampler2D tMoss;\nuniform sampler2D tSoil;\nuniform sampler2D tSand;\nuniform sampler2D tDetailN;\nvarying vec4 vSplat;\nvarying vec3 vWPos;\nvarying vec3 vWNormal;'
      )
      .replace(
        '#include <map_fragment>',
        `
        vec3 nW = normalize(vWNormal + vec3(1e-5));
        vec3 bw = pow(abs(nW), vec3(6.0));
        bw /= (bw.x + bw.y + bw.z);
        float macro = texture2D(tRock, vWPos.xz * 0.009).g;
        float macro2 = texture2D(tRock, vWPos.xz * 0.031 + 0.37).g;
        vec4 sp = vSplat;
        // Triplanar rock is only sampled where there is rock (explicit gradients keep mips right).
        vec3 rockCol = vec3(0.0);
        if (sp.w > 0.004) {
          vec3 gx = dFdx(vWPos);
          vec3 gy = dFdy(vWPos);
          vec3 rockA = textureGrad(tRock, vWPos.zy * 0.085, gx.zy * 0.085, gy.zy * 0.085).rgb * bw.x + textureGrad(tRock, vWPos.xz * 0.085, gx.xz * 0.085, gy.xz * 0.085).rgb * bw.y + textureGrad(tRock, vWPos.xy * 0.085, gx.xy * 0.085, gy.xy * 0.085).rgb * bw.z;
          vec3 rockB = textureGrad(tRock, vWPos.zy * 0.021, gx.zy * 0.021, gy.zy * 0.021).rgb * bw.x + textureGrad(tRock, vWPos.xz * 0.021, gx.xz * 0.021, gy.xz * 0.021).rgb * bw.y + textureGrad(tRock, vWPos.xy * 0.021, gx.xy * 0.021, gy.xy * 0.021).rgb * bw.z;
          rockCol = rockA * (0.5 + 1.0 * rockB.g);
        }
        vec3 mossCol = texture2D(tMoss, vWPos.xz * 0.13).rgb * (0.7 + 0.6 * macro2);
        vec3 soilCol = texture2D(tSoil, vWPos.xz * 0.17).rgb * (0.75 + 0.5 * macro);
        vec3 sandCol = texture2D(tSand, vWPos.xz * 0.21).rgb;
        vec3 tcol = soilCol * sp.x + sandCol * sp.y + mossCol * sp.z + rockCol * sp.w;
        float strata = sin(vWPos.y * 1.9 + macro * 11.0 + macro2 * 5.0) * 0.5 + 0.5;
        tcol *= mix(1.0, 0.68 + 0.5 * strata, sp.w);
        float tWet = smoothstep(0.42, -0.15, vWPos.y);
        tcol *= mix(1.0, 0.5, tWet);
        diffuseColor.rgb *= tcol;
        `
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.97, 0.84, tWet);')
      .replace(
        '#include <normal_fragment_maps>',
        `
        vec2 duv = bw.y > 0.5 ? vWPos.xz : (bw.x > bw.z ? vWPos.zy : vWPos.xy);
        vec3 dA = texture2D(tDetailN, duv * 0.21).xyz * 2.0 - 1.0;
        vec3 dB = texture2D(tDetailN, duv * 0.047 + 0.5).xyz * 2.0 - 1.0;
        vec3 dPert = dA * 0.2 + dB * 0.2;
        vec3 Tw = normalize(vec3(1.0, 0.0, 0.0) - nW * nW.x + vec3(1e-4, 0.0, 0.0));
        vec3 Bw = cross(nW, Tw);
        normal = normalize(normal + mat3(viewMatrix) * (Tw * dPert.x + Bw * dPert.y) * mix(0.5, 1.0, sp.w));
        `
      );
  };
  mat.customProgramCacheKey = () => 'vael-terrain';
  return mat;
}

export class Terrain {
  constructor() {
    const n = (this.n = Math.round((INNER * 2) / CELL) + 1);
    this.h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      const z = -INNER + j * CELL;
      for (let i = 0; i < n; i++) {
        this.h[j * n + i] = rawHeight(-INNER + i * CELL, z);
      }
    }
  }

  /** Ground height, interpolated on the same triangles the mesh draws. */
  heightAt(x, z) {
    const half = INNER;
    if (x <= -half || x >= half || z <= -half || z >= half) return rawHeight(x, z);
    const n = this.n;
    const fx = (x + half) / CELL;
    const fz = (z + half) / CELL;
    let i = Math.floor(fx);
    let j = Math.floor(fz);
    if (i > n - 2) i = n - 2;
    if (j > n - 2) j = n - 2;
    const u = fx - i;
    const v = fz - j;
    const k = j * n + i;
    const ha = this.h[k];
    const hb = this.h[k + 1];
    const hc = this.h[k + n];
    const hd = this.h[k + n + 1];
    if (u + v <= 1) return ha + (hb - ha) * u + (hc - ha) * v;
    return hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  }

  normalAt(x, z, out) {
    const e = 0.75;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  /** Meadow weight (0..1): where the violet grass grows. */
  meadowAt(x, z) {
    const h = this.heightAt(x, z);
    const ny = this.normalAt(x, z, _v).y;
    return biomeAt(x, z, h, ny)[0];
  }

  /** Half-float height map for the water shader (depth tint and shoreline fade). */
  heightTexture() {
    const n = this.n;
    const data = new Uint16Array(n * n);
    for (let i = 0; i < n * n; i++) data[i] = THREE.DataUtils.toHalfFloat(this.h[i]);
    const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  }

  buildMeshes(tex) {
    const group = new THREE.Group();
    group.name = 'terrain';
    const material = makeTerrainMaterial(tex);
    const n = this.n;
    const h = this.h;

    // Smooth normals from the shared grid so chunk seams shade continuously.
    const nrm = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const hl = h[j * n + Math.max(i - 1, 0)];
        const hr = h[j * n + Math.min(i + 1, n - 1)];
        const hu = h[Math.max(j - 1, 0) * n + i];
        const hd = h[Math.min(j + 1, n - 1) * n + i];
        const ax = hl - hr;
        const ay = 2 * CELL;
        const az = hu - hd;
        const l = Math.hypot(ax, ay, az);
        const k = (j * n + i) * 3;
        nrm[k] = ax / l;
        nrm[k + 1] = ay / l;
        nrm[k + 2] = az / l;
      }
    }

    const CH = 25;
    const vn = CH + 1;
    const idx = new Uint16Array(CH * CH * 6);
    let q = 0;
    for (let j = 0; j < CH; j++) {
      for (let i = 0; i < CH; i++) {
        const a = j * vn + i;
        const b = a + 1;
        const c = a + vn;
        const d = c + 1;
        idx[q++] = a;
        idx[q++] = c;
        idx[q++] = b;
        idx[q++] = b;
        idx[q++] = c;
        idx[q++] = d;
      }
    }
    const indexAttr = new THREE.BufferAttribute(idx, 1);

    for (let cz = 0; cz < (n - 1) / CH; cz++) {
      for (let cx = 0; cx < (n - 1) / CH; cx++) {
        const pos = new Float32Array(vn * vn * 3);
        const nor = new Float32Array(vn * vn * 3);
        const spl = new Float32Array(vn * vn * 4);
        for (let j = 0; j < vn; j++) {
          for (let i = 0; i < vn; i++) {
            const gi = cx * CH + i;
            const gj = cz * CH + j;
            const k = gj * n + gi;
            const v = j * vn + i;
            const x = -INNER + gi * CELL;
            const z = -INNER + gj * CELL;
            pos[v * 3] = x;
            pos[v * 3 + 1] = h[k];
            pos[v * 3 + 2] = z;
            nor[v * 3] = nrm[k * 3];
            nor[v * 3 + 1] = nrm[k * 3 + 1];
            nor[v * 3 + 2] = nrm[k * 3 + 2];
            const b = biomeAt(x, z, h[k], nrm[k * 3 + 1]);
            spl[v * 4] = b[0];
            spl[v * 4 + 1] = b[1];
            spl[v * 4 + 2] = b[2];
            spl[v * 4 + 3] = b[3];
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setAttribute('aSplat', new THREE.BufferAttribute(spl, 4));
        geo.setIndex(indexAttr);
        geo.computeBoundingSphere();
        geo.computeBoundingBox();
        const mesh = new THREE.Mesh(geo, material);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
      }
    }

    // Skirt around the high-resolution square hides the seam with the coarse surround.
    {
      const pos = [];
      const nor = [];
      const spl = [];
      const idxS = [];
      const ring = [];
      for (let i = 0; i < n; i++) ring.push([i, 0]);
      for (let j = 1; j < n; j++) ring.push([n - 1, j]);
      for (let i = n - 2; i >= 0; i--) ring.push([i, n - 1]);
      for (let j = n - 2; j >= 1; j--) ring.push([0, j]);
      for (let p = 0; p < ring.length; p++) {
        const [i, j] = ring[p];
        const k = j * n + i;
        const x = -INNER + i * CELL;
        const z = -INNER + j * CELL;
        pos.push(x, h[k], z, x, h[k] - 14, z);
        nor.push(0, 1, 0, 0, 1, 0);
        const b = biomeAt(x, z, h[k], nrm[k * 3 + 1]);
        spl.push(b[0], b[1], b[2], b[3], b[0], b[1], b[2], b[3]);
        const a = p * 2;
        const c = ((p + 1) % ring.length) * 2;
        idxS.push(a, a + 1, c, c, a + 1, c + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('aSplat', new THREE.Float32BufferAttribute(spl, 4));
      geo.setIndex(idxS);
      const mesh = new THREE.Mesh(geo, material);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }

    // Coarse surround out to the horizon.
    {
      const OC = 40;
      const on = Math.round((OUTER * 2) / OC) + 1;
      const oh = new Float32Array(on * on);
      for (let j = 0; j < on; j++) {
        for (let i = 0; i < on; i++) {
          const x = -OUTER + i * OC;
          const z = -OUTER + j * OC;
          let y = rawHeight(x, z);
          if (Math.abs(x) < INNER && Math.abs(z) < INNER) y -= 10; // tucked under the fine mesh
          oh[j * on + i] = y;
        }
      }
      const CHo = 20;
      const vnO = CHo + 1;
      const idxO = new Uint16Array(CHo * CHo * 6);
      q = 0;
      for (let j = 0; j < CHo; j++) {
        for (let i = 0; i < CHo; i++) {
          const a = j * vnO + i;
          const b = a + 1;
          const c = a + vnO;
          const d = c + 1;
          idxO[q++] = a;
          idxO[q++] = c;
          idxO[q++] = b;
          idxO[q++] = b;
          idxO[q++] = c;
          idxO[q++] = d;
        }
      }
      for (let cz = 0; cz < (on - 1) / CHo; cz++) {
        for (let cx = 0; cx < (on - 1) / CHo; cx++) {
          const pos = new Float32Array(vnO * vnO * 3);
          const nor = new Float32Array(vnO * vnO * 3);
          const spl = new Float32Array(vnO * vnO * 4);
          for (let j = 0; j < vnO; j++) {
            for (let i = 0; i < vnO; i++) {
              const gi = cx * CHo + i;
              const gj = cz * CHo + j;
              const k = gj * on + gi;
              const v = j * vnO + i;
              const x = -OUTER + gi * OC;
              const z = -OUTER + gj * OC;
              const hl = oh[gj * on + Math.max(gi - 1, 0)];
              const hr = oh[gj * on + Math.min(gi + 1, on - 1)];
              const hu = oh[Math.max(gj - 1, 0) * on + gi];
              const hd = oh[Math.min(gj + 1, on - 1) * on + gi];
              const ax = hl - hr;
              const ay = 2 * OC;
              const az = hu - hd;
              const l = Math.hypot(ax, ay, az);
              pos[v * 3] = x;
              pos[v * 3 + 1] = oh[k];
              pos[v * 3 + 2] = z;
              nor[v * 3] = ax / l;
              nor[v * 3 + 1] = ay / l;
              nor[v * 3 + 2] = az / l;
              const b = biomeAt(x, z, oh[k], ay / l);
              spl[v * 4] = b[0];
              spl[v * 4 + 1] = b[1];
              spl[v * 4 + 2] = b[2];
              spl[v * 4 + 3] = b[3];
            }
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
          geo.setAttribute('aSplat', new THREE.BufferAttribute(spl, 4));
          geo.setIndex(new THREE.BufferAttribute(idxO, 1));
          geo.computeBoundingSphere();
          const mesh = new THREE.Mesh(geo, material);
          mesh.receiveShadow = false;
          mesh.matrixAutoUpdate = false;
          group.add(mesh);
        }
      }
    }

    this.material = material;
    return group;
  }
}

const _v = new THREE.Vector3();
