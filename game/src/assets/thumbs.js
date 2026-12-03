import * as THREE from 'three';

/**
 * Renders a small portrait of each species for the codex. The scene renders to a linear
 * render target, so pixels are converted to sRGB here before going into a canvas.
 */
export function makeThumbnails(renderer, models) {
  const W = 320;
  const H = 240;
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xb4e6ee, 0x5a4636, 3.4));
  const key = new THREE.DirectionalLight(0xffd2a0, 5.2);
  key.position.set(2, 3, 2.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd8ff, 2.4);
  rim.position.set(-2.5, 2, -3);
  scene.add(rim);
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 400);
  const buf = new Uint8Array(W * H * 4);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const box = new THREE.Box3();
  const c = new THREE.Vector3();
  const s = new THREE.Vector3();
  const prevColor = new THREE.Color();
  renderer.getClearColor(prevColor);
  const prevAlpha = renderer.getClearAlpha();
  const out = {};

  for (const [id, parts] of Object.entries(models)) {
    const g = new THREE.Group();
    for (const p of parts) g.add(new THREE.Mesh(p.geo, p.mat));
    scene.add(g);
    box.setFromObject(g);
    box.getCenter(c);
    box.getSize(s);
    const r = Math.max(s.x, s.y, s.z) * 0.6 + 0.05;
    const dist = (r / Math.sin((cam.fov * Math.PI) / 360)) * 1.08;
    cam.position.set(c.x + dist * 0.55, c.y + dist * 0.25, c.z + dist * 0.8);
    cam.lookAt(c);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
    for (let y = 0; y < H; y++) {
      const src = (H - 1 - y) * W * 4;
      const dst = y * W * 4;
      for (let x = 0; x < W * 4; x += 4) {
        for (let ch = 0; ch < 3; ch++) {
          const v = Math.min(1, (buf[src + x + ch] / 255) * 1.5);
          img.data[dst + x + ch] = Math.round(255 * Math.pow(v, 1 / 2.2));
        }
        img.data[dst + x + 3] = buf[src + x + 3];
      }
    }
    ctx.putImageData(img, 0, 0);
    out[id] = canvas.toDataURL('image/png');
    scene.remove(g);
  }

  renderer.setRenderTarget(null);
  renderer.setClearColor(prevColor, prevAlpha);
  rt.dispose();
  return out;
}
