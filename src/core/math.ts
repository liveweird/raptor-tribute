export const TAU = Math.PI * 2;

export interface Vec2 {
  x: number;
  z: number;
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Render interpolation: blend a previous-tick position toward the
 *  current one. `prev` is undefined for entities born this tick — they
 *  simply appear at their current position. */
export const interpPos = (prev: number | undefined, cur: number, alpha: number): number =>
  prev === undefined ? cur : prev + (cur - prev) * alpha;

/** Smooth damping that is framerate-independent (k = responsiveness per second). */
export const damp = (a: number, b: number, k: number, dt: number) =>
  lerp(a, b, 1 - Math.exp(-k * dt));

export function dist2(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x,
    dz = a.z - b.z;
  return dx * dx + dz * dz;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.sqrt(dist2(a, b));
}

/** Cylinder-vs-cylinder overlap in the XZ plane (the whole physics model). */
export function circlesOverlap(a: Vec2, ra: number, b: Vec2, rb: number): boolean {
  const r = ra + rb;
  return dist2(a, b) <= r * r;
}

export function angleTo(from: Vec2, to: Vec2): number {
  return Math.atan2(to.z - from.z, to.x - from.x);
}

/** Shortest signed angle difference, result in [-PI, PI]. */
export function angleDiff(from: number, to: number): number {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export const randRange = (rng: { range(a: number, b: number): number }, a: number, b: number) =>
  rng.range(a, b);
