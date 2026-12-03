export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const saturate = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function smoothstep(a, b, x) {
  const t = saturate((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Wrap an angle in degrees to (-180, 180]. */
export function wrapDeg(d) {
  d = ((d + 180) % 360 + 360) % 360 - 180;
  return d === -180 ? 180 : d;
}

/** Direction vector for a compass azimuth (clockwise from north = -Z) and elevation. */
export function dirFromAzEl(azDeg, elDeg, out) {
  const a = azDeg * DEG;
  const e = elDeg * DEG;
  out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  return out;
}

/** sRGB (0..1) triple to linear (0..1) triple. */
export function srgbToLinear(c) {
  return c.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
}

export function hexToRgb(hex) {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}
