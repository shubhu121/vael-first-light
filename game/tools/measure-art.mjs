// Measures where the lantern bulbs and the ringed planet sit in the art piece, as fractions of
// the frame, so the film can match its opening and closing frames to them.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const art = process.argv[2] || path.resolve(root, '../film/assets/vael-art.jpg');

function loadSharp() {
  const cache = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
  for (const d of fs.readdirSync(cache)) {
    const p = path.join(cache, d, 'node_modules', 'sharp');
    if (fs.existsSync(p)) return require(p);
  }
  throw new Error('sharp not found under ' + cache);
}

const sharp = loadSharp();
const { data, info } = await sharp(art).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;
const C = info.channels;
const px = (x, y) => {
  const k = (y * W + x) * C;
  return [data[k], data[k + 1], data[k + 2]];
};
const lum = (x, y) => {
  const [r, g, b] = px(x, y);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Warm glowing blobs in the lower half (lantern bulbs): connected components.
const seen = new Uint8Array(W * H);
const blobs = [];
const isBulb = (x, y) => {
  const [r, g, b] = px(x, y);
  return r > 225 && g > 185 && b < 190 && r - b > 45;
};
for (let y = Math.floor(H * 0.5); y < H; y++) {
  for (let x = 0; x < W; x++) {
    if (seen[y * W + x] || !isBulb(x, y)) continue;
    const stack = [[x, y]];
    seen[y * W + x] = 1;
    let n = 0;
    let sx = 0;
    let sy = 0;
    let x0 = x;
    let x1 = x;
    let y0 = y;
    let y1 = y;
    while (stack.length) {
      const [a, b] = stack.pop();
      n++;
      sx += a;
      sy += b;
      if (a < x0) x0 = a;
      if (a > x1) x1 = a;
      if (b < y0) y0 = b;
      if (b > y1) y1 = b;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = a + dx;
        const d = b + dy;
        if (c < 0 || d < 0 || c >= W || d >= H || seen[d * W + c] || !isBulb(c, d)) continue;
        seen[d * W + c] = 1;
        stack.push([c, d]);
      }
    }
    if (n > 60) blobs.push({ n, cx: sx / n / W, cy: sy / n / H, x0: x0 / W, y0: y0 / H, x1: x1 / W, y1: y1 / H });
  }
}
blobs.sort((a, b) => b.n - a.n);
console.log('art', W + 'x' + H);
console.log('bulb blobs (fractions of the frame):');
for (const b of blobs.slice(0, 14)) {
  console.log(' area', String(b.n).padStart(6), 'centre', b.cx.toFixed(3), b.cy.toFixed(3), 'box', b.x0.toFixed(3), b.y0.toFixed(3), b.x1.toFixed(3), b.y1.toFixed(3));
}

// Planet: the bright disk in the upper right. Its widest row gives the diameter and centre.
let best = { width: 0 };
const profile = [];
for (let y = 0; y < Math.floor(H * 0.47); y++) {
  let left = -1;
  let right = -1;
  for (let x = Math.floor(W * 0.56); x < Math.floor(W * 0.84); x++) {
    if (lum(x, y) > 135) {
      if (left < 0) left = x;
      right = x;
    }
  }
  if (left < 0) continue;
  const width = right - left;
  profile.push([y / H, left / W, right / W]);
  if (width > best.width) best = { width, y, left, right };
}
const rad = best.width / 2;
console.log('planet widest row y', (best.y / H).toFixed(4), 'left', (best.left / W).toFixed(4), 'right', (best.right / W).toFixed(4));
console.log('planet radius', (rad / W).toFixed(4), 'of width,', (rad / H).toFixed(4), 'of height');
console.log('planet centre x', ((best.left + best.right) / 2 / W).toFixed(4), 'y', (best.y / H).toFixed(4), 'top of disk y', ((best.y - rad) / H).toFixed(4));
const stride = Math.ceil(profile.length / 16);
for (let i = 0; i < profile.length; i += stride) {
  const [y, l, r] = profile[i];
  console.log('  row', y.toFixed(3), 'left', l.toFixed(3), 'right', r.toFixed(3), 'width', (r - l).toFixed(3));
}
