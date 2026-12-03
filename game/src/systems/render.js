import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** Display-space finishing: gentle vignette plus a trace of grain. */
const FinishShader = {
  uniforms: { tDiffuse: { value: null }, uStrength: { value: 0.34 }, uSize: { value: 0.8 }, uTime: { value: 0 } },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    uniform float uSize;
    uniform float uTime;
    varying vec2 vUv;
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float d = distance(vUv, vec2(0.5, 0.47));
      c.rgb *= mix(1.0, smoothstep(uSize, uSize - 0.45, d), uStrength);
      c.rgb += (hash(vUv * vec2(1920.0, 1080.0) + uTime) - 0.5) * 0.012;
      gl_FragColor = c;
    }
  `
};

export const QUALITY = {
  low: { dpr: 1, msaa: 0, shadow: 1024, density: 0.45, label: 'Low' },
  medium: { dpr: 1.25, msaa: 2, shadow: 2048, density: 0.7, label: 'Medium' },
  high: { dpr: 1.5, msaa: 4, shadow: 2048, density: 1.0, label: 'High' },
  ultra: { dpr: 2, msaa: 4, shadow: 2048, density: 1.3, label: 'Ultra' }
};

/**
 * Renderer + HDR post chain: scene -> selective bloom on a HalfFloat MSAA target -> tone map ->
 * display-space finish. Selective bloom (threshold > 1) keeps the glow on authored emissives only.
 * The render scale adapts to the measured frame time so slow GPUs stay playable.
 */
export function createPipeline(canvas, quality) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  const dpr = Math.min(window.devicePixelRatio || 1, quality.dpr);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const target = new THREE.WebGLRenderTarget(
    Math.round(window.innerWidth * dpr),
    Math.round(window.innerHeight * dpr),
    { type: THREE.HalfFloatType, samples: quality.msaa }
  );
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(dpr);
  composer.setSize(window.innerWidth, window.innerHeight);

  let renderPass = null;
  let bloom = null;
  let scale = 1;
  let acc = 0;
  let frames = 0;
  let good = 0;
  let pending = false;
  let prevAvg = 0;
  let floor = 0.55;
  let floorT = 0;
  const finish = new ShaderPass(FinishShader);
  const output = new OutputPass();

  function applySize(width, height) {
    const pr = Math.min(window.devicePixelRatio || 1, quality.dpr) * scale;
    renderer.setPixelRatio(pr);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pr);
    composer.setSize(width, height);
    // Bloom blurs at quarter resolution: a quarter of the fill cost for a softer halo.
    if (bloom) bloom.setSize(Math.round(width * pr * 0.5), Math.round(height * pr * 0.5));
  }

  return {
    renderer,
    composer,
    get bloom() {
      return bloom;
    },
    get scale() {
      return scale;
    },
    attach(scene, camera) {
      renderPass = new RenderPass(scene, camera);
      bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.38, 0.22, 1.08);
      composer.addPass(renderPass);
      composer.addPass(bloom);
      composer.addPass(output);
      composer.addPass(finish);
      applySize(window.innerWidth, window.innerHeight);
    },
    resize(width, height) {
      applySize(width, height);
    },
    /** Dynamic resolution: lower the render scale when frames run long, restore it when there is headroom. */
    adapt(dt) {
      acc += dt;
      frames++;
      if (acc < 1.5) return;
      const span = acc;
      const avg = acc / frames;
      acc = 0;
      frames = 0;
      floorT -= span;
      if (floorT <= 0) floor = 0.55;
      if (pending) {
        pending = false;
        if (avg > prevAvg * 0.92) {
          // The last step down bought nothing: the GPU is geometry-bound, not fill-bound.
          // Restore the sharper image and hold this scale for a while.
          scale = Math.min(1, scale + 0.1);
          floor = scale;
          floorT = 90;
          applySize(window.innerWidth, window.innerHeight);
          return;
        }
      }
      if (avg > 0.024 && scale > floor + 0.001) {
        prevAvg = avg;
        pending = true;
        scale = Math.max(floor, scale - 0.1);
        good = 0;
        applySize(window.innerWidth, window.innerHeight);
      } else if (avg < 0.0175 && scale < 1) {
        if (++good >= 4) {
          scale = Math.min(1, scale + 0.1);
          good = 0;
          applySize(window.innerWidth, window.innerHeight);
        }
      } else {
        good = 0;
      }
    },
    render(time) {
      renderer.info.reset();
      finish.uniforms.uTime.value = time % 100;
      composer.render();
    }
  };
}
