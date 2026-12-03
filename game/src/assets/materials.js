import * as THREE from 'three';

/**
 * Plant material: stock PBR with three injections.
 *  - wind: world-space sway weighted by aSway, phased per instance
 *  - glow: authored emissive (vColor * aGlow * uGlow) that feeds selective bloom
 *  - translucency: back-lit term so leaves glow when the low sun is behind them
 * Each injection has its own program cache key.
 */
export function plantMaterial(env, o = {}) {
  const mat = new THREE.MeshStandardMaterial({
    map: o.map || null,
    normalMap: o.normalMap || null,
    vertexColors: true,
    roughness: o.roughness ?? 0.8,
    metalness: 0,
    side: o.side ?? THREE.DoubleSide
  });
  if (o.normalMap) mat.normalScale.set(o.normalScale ?? 1, o.normalScale ?? 1);
  const u = {
    uTime: env.uTime,
    uNight: env.uNight,
    uWind: { value: o.wind ?? 1 },
    uGlow: { value: o.glow ?? 0 },
    uTrans: { value: o.translucency ?? 0 },
    uFade: { value: o.fade ?? 0 },
    uNear: { value: o.near ?? 0 }
  };
  mat.userData.uniforms = u;
  mat.userData.baseGlow = o.glow ?? 0;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aSway;
        attribute float aGlow;
        uniform float uTime;
        uniform float uWind;
        uniform float uFade;
        uniform float uNear;
        varying float vGlow;`
      )
      .replace(
        '#include <project_vertex>',
        `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          vec3 iOrigin = instanceMatrix[3].xyz;
        #else
          vec3 iOrigin = vec3(0.0);
        #endif
        if (uFade > 0.0) {
          float fd = distance(iOrigin.xz, cameraPosition.xz);
          float sc = 1.0 - smoothstep(uFade * 0.7, uFade, fd);
          if (uNear > 0.0) sc *= smoothstep(uNear, uNear + 8.0, fd);
          mvPosition.xyz = iOrigin + (mvPosition.xyz - iOrigin) * sc;
        }
        float wPh = iOrigin.x * 0.37 + iOrigin.z * 0.29;
        float gust = 0.55 + 0.45 * sin(uTime * 0.31 + iOrigin.x * 0.021 + iOrigin.z * 0.017);
        float sw = aSway * uWind * gust;
        float w1 = sin(uTime * 1.25 + wPh + mvPosition.y * 0.35);
        float w2 = sin(uTime * 2.9 + wPh * 1.7 + mvPosition.x * 1.3 + mvPosition.z * 1.1);
        mvPosition.x += (w1 * 0.7 + w2 * 0.3) * sw;
        mvPosition.z += (w1 * 0.5 - w2 * 0.3) * sw;
        mvPosition.y += w2 * sw * 0.18;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
        vGlow = aGlow;
        `
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGlow;
        uniform float uTrans;
        varying float vGlow;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * vGlow * uGlow;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          vec3 Ls = directionalLights[0].direction;
          float backLit = pow(max(0.0001, dot(normalize(vViewPosition + vec3(1e-5)), -Ls)), 3.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * backLit * uTrans * 0.32;
        #endif`
      );
  };
  mat.customProgramCacheKey = () => 'vael-plant-' + (o.key || 'default');
  return mat;
}

/** Rock: vertex tint (moss on top) times a triplanar rock texture, with triplanar detail normals. */
export function rockMaterial(tex) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tRock = { value: tex.rock };
    shader.uniforms.tDetailN = { value: tex.detailN };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWN;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 rwp = vec4(position, 1.0);
        vec3 rwn = normal;
        #ifdef USE_INSTANCING
          rwp = instanceMatrix * rwp;
          rwn = mat3(instanceMatrix) * rwn;
        #endif
        vWPos = rwp.xyz;
        vWN = normalize(rwn + vec3(1e-5));`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tRock;\nuniform sampler2D tDetailN;\nvarying vec3 vWPos;\nvarying vec3 vWN;')
      .replace(
        '#include <map_fragment>',
        `
        vec3 rN = normalize(vWN);
        vec3 rbw = pow(abs(rN), vec3(5.0));
        rbw /= (rbw.x + rbw.y + rbw.z);
        vec3 rcol = texture2D(tRock, vWPos.zy * 0.42).rgb * rbw.x + texture2D(tRock, vWPos.xz * 0.42).rgb * rbw.y + texture2D(tRock, vWPos.xy * 0.42).rgb * rbw.z;
        vec3 rfar = texture2D(tRock, vWPos.xz * 0.07 + vWPos.y * 0.05).rgb;
        diffuseColor.rgb *= rcol * (0.6 + 0.9 * rfar.g);
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
        vec2 ruv = rbw.y > 0.5 ? vWPos.xz : (rbw.x > rbw.z ? vWPos.zy : vWPos.xy);
        vec3 rdA = texture2D(tDetailN, ruv * 0.55).xyz * 2.0 - 1.0;
        vec3 rdB = texture2D(tDetailN, ruv * 0.13 + 0.3).xyz * 2.0 - 1.0;
        vec3 rTw = normalize(vec3(1.0, 0.0, 0.0) - rN * rN.x + vec3(1e-4, 0.0, 0.0));
        vec3 rBw = cross(rN, rTw);
        normal = normalize(normal + mat3(viewMatrix) * (rTw * (rdA.x * 0.22 + rdB.x * 0.18) + rBw * (rdA.y * 0.22 + rdB.y * 0.18)));
        `
      );
  };
  mat.customProgramCacheKey = () => 'vael-rock';
  return mat;
}
