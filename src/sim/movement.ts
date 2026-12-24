/**
 * Movement patterns — every positional behaviour in the game is one of
 * these parametric patterns (see content/schemas MovePatternSchema).
 *
 * Spline paths are Catmull-Rom through the registry waypoints, advanced at
 * constant speed with arc-length parameterisation. Path geometry is cached
 * per pattern object (registry objects are stable references).
 */
import type { MovePattern } from '../content/schemas';
import type { World } from './world';

/** The subset of entity state a pattern needs. Enemy + boss both fit. */
export interface Mover {
  x: number;
  z: number;
  baseX: number;
  baseZ: number;
  t: number;
  aimAngle: number;
  charging: boolean;
  cvx: number;
  cvz: number;
}

type SplinePattern = Extract<MovePattern, { kind: 'spline' }>;

interface PathData {
  /** Cumulative arc length at each waypoint (closing segment included when looping). */
  cum: number[];
  total: number;
}

const pathCache = new WeakMap<object, PathData>();

function pathData(pattern: SplinePattern): PathData {
  const cached = pathCache.get(pattern);
  if (cached) return cached;
  const pts = pattern.points;
  const n = pts.length;
  const segCount = pattern.loop ? n : n - 1;
  const cum: number[] = [0];
  let total = 0;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i % n]!;
    const b = pts[(i + 1) % n]!;
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cum.push(total);
  }
  const data = { cum, total };
  pathCache.set(pattern, data);
  return data;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export interface SplineSample {
  x: number;
  z: number;
  angle: number;
}

/** Sample a spline pattern at `dist` units along the path (local offsets). */
export function sampleSpline(pattern: SplinePattern, dist: number, out: SplineSample): void {
  const data = pathData(pattern);
  const pts = pattern.points;
  const n = pts.length;
  let d = dist;
  if (pattern.loop) {
    d = ((d % data.total) + data.total) % data.total;
  } else {
    d = Math.min(d, data.total - 1e-4);
  }
  // Find the segment containing d.
  let seg = 0;
  while (seg < data.cum.length - 2 && data.cum[seg + 1]! < d) seg++;
  const span = data.cum[seg + 1]! - data.cum[seg]!;
  const local = span > 0 ? (d - data.cum[seg]!) / span : 0;

  const idx = (i: number) => {
    if (pattern.loop) return ((i % n) + n) % n;
    return Math.max(0, Math.min(n - 1, i));
  };
  const p0 = pts[idx(seg - 1)]!;
  const p1 = pts[idx(seg)]!;
  const p2 = pts[idx(seg + 1)]!;
  const p3 = pts[idx(seg + 2)]!;

  out.x = catmullRom(p0[0], p1[0], p2[0], p3[0], local);
  out.z = catmullRom(p0[1], p1[1], p2[1], p3[1], local);

  // Facing = direction of travel (finite difference just ahead).
  const ahead = Math.min(local + 0.02, 1);
  const ax = catmullRom(p0[0], p1[0], p2[0], p3[0], ahead);
  const az = catmullRom(p0[1], p1[1], p2[1], p3[1], ahead);
  const dx = ax - out.x;
  const dz = az - out.z;
  if (dx * dx + dz * dz > 1e-10) out.angle = Math.atan2(dz, dx);
  if (!Number.isFinite(out.angle)) out.angle = 0;
}

/**
 * Angle to the nearest valid target, or null when there is none — every
 * living player is cloaked. Aimed guns hold fire and chargers lose steer
 * in that case; straight patterns never ask.
 */
const nearestPlayerAngle = (world: World, x: number, z: number): number | null => {
  let best: number | null = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (!p.alive || p.cloakT > 0) continue; // cloaked: off the sensors
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = Math.atan2(p.z - z, p.x - x);
    }
  }
  return best;
};

/**
 * Advance `mover` along `pattern`. `speed` is the entity's base speed;
 * each pattern interprets it its own way.
 */
export function movePatterned(
  mover: Mover,
  pattern: MovePattern,
  speed: number,
  dt: number,
  world: World,
): void {
  switch (pattern.kind) {
    case 'straight': {
      mover.z += speed * dt;
      mover.aimAngle = Math.PI / 2; // flying toward the player (+z)
      break;
    }
    case 'sine': {
      const dx = pattern.amp * pattern.freq * Math.cos(pattern.freq * mover.t + pattern.phase);
      mover.x = mover.baseX + sineX(pattern, mover.t);
      mover.z += speed * dt;
      mover.aimAngle = Math.atan2(speed, dx);
      break;
    }
    case 'orbit': {
      // Anchor drifts slowly down-field while the body circles it.
      mover.baseZ += speed * 0.35 * dt;
      const a = pattern.omega * mover.t + pattern.phase;
      mover.x = mover.baseX + pattern.radius * Math.cos(a);
      mover.z = mover.baseZ + pattern.radius * Math.sin(a);
      const tangent = a + (pattern.omega >= 0 ? Math.PI / 2 : -Math.PI / 2);
      mover.aimAngle = Math.atan2(Math.sin(tangent), Math.cos(tangent));
      break;
    }
    case 'charge': {
      if (!mover.charging) {
        if (mover.t < pattern.delay) {
          mover.z += speed * 0.45 * dt;
          mover.aimAngle = Math.PI / 2;
        } else {
          mover.charging = true;
          // Cloaked target: commit straight down-field instead.
          const a = nearestPlayerAngle(world, mover.x, mover.z) ?? Math.PI / 2;
          mover.cvx = Math.cos(a) * speed * 1.6;
          mover.cvz = Math.sin(a) * speed * 1.6;
        }
      }
      if (mover.charging) {
        // Homing dash: steer toward the nearest player, capped. A cloaked
        // target is lost — the dash keeps its last heading.
        const a = nearestPlayerAngle(world, mover.x, mover.z);
        const cap = speed * 3.2;
        if (a !== null) {
          mover.cvx += Math.cos(a) * pattern.accel * dt;
          mover.cvz += Math.sin(a) * pattern.accel * dt;
        }
        const v = Math.hypot(mover.cvx, mover.cvz);
        if (v > cap) {
          mover.cvx *= cap / v;
          mover.cvz *= cap / v;
        }
        mover.x += mover.cvx * dt;
        mover.z += mover.cvz * dt;
        mover.aimAngle = Math.atan2(mover.cvz, mover.cvx);
      }
      break;
    }
    case 'spline': {
      sampleSpline(pattern, mover.t * pattern.speed, SPLINE_TMP);
      mover.x = mover.baseX + SPLINE_TMP.x;
      mover.z = mover.baseZ + SPLINE_TMP.z;
      mover.aimAngle = SPLINE_TMP.angle;
      break;
    }
    case 'zigzag': {
      mover.z += speed * dt;
      // Sharp sawtooth weave: one full left-right cycle per `period`.
      const ph = (mover.t % pattern.period) / pattern.period;
      const tri = ph < 0.5 ? ph * 4 - 1 : 3 - ph * 4; // -1..1
      mover.x = mover.baseX + pattern.amp * tri;
      const slope = ph < 0.5 ? 1 : -1;
      mover.aimAngle = Math.atan2(speed, pattern.amp * (4 / pattern.period) * slope);
      break;
    }
    case 'strafe': {
      // Slide horizontally across the field, then retreat back up-field.
      const cycle = mover.t % (pattern.period * 2);
      const ph = cycle / pattern.period;
      const tri = ph < 1 ? -1 + 2 * ph : 1 - 2 * (ph - 1); // -1..1..-1
      mover.x = mover.baseX + pattern.amp * tri;
      mover.z += (ph < 1 ? speed * 0.35 : -speed * 0.55) * dt;
      mover.aimAngle = Math.atan2(
        ph < 1 ? speed * 0.35 : -speed * 0.55,
        ((pattern.amp * 2) / pattern.period) * (ph < 1 ? 1 : -1),
      );
      break;
    }
    case 'figure8': {
      // A Lissajous figure traced while the whole body drifts down-field.
      mover.baseZ += speed * 0.75 * dt;
      mover.x = mover.baseX + pattern.ampX * Math.sin(pattern.freq * mover.t);
      mover.z = mover.baseZ + pattern.ampZ * Math.sin(2 * pattern.freq * mover.t);
      const dx = pattern.ampX * pattern.freq * Math.cos(pattern.freq * mover.t);
      const dz =
        speed * 0.75 + pattern.ampZ * 2 * pattern.freq * Math.cos(2 * pattern.freq * mover.t);
      mover.aimAngle = Math.atan2(dz, dx);
      break;
    }
    default: {
      // Compile-time exhaustiveness: adding a MovePattern kind without a
      // case here fails the build instead of silently standing still.
      const exhaustive: never = pattern;
      throw new Error(`unknown move pattern: ${String(exhaustive)}`);
    }
  }
}

const SPLINE_TMP: SplineSample = { x: 0, z: 0, angle: 0 };

/** Lateral offset of a sine pattern at time `t` (shared by mobs and bosses). */
function sineX(pattern: Extract<MovePattern, { kind: 'sine' }>, t: number): number {
  return pattern.amp * Math.sin(pattern.freq * t + pattern.phase);
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

/** The subset of boss state `moveBoss` needs (bosses have no charge state). */
export interface BossMover {
  x: number;
  z: number;
  baseX: number;
  baseZ: number;
  t: number;
  aimAngle: number;
}

/**
 * Boss movement: an entry glide (anchor eases 7 units down-field over 2s),
 * then the phase pattern — spline paths sampled like mobs, sine as a
 * lateral weave with a hover bob instead of forward drift, and anything
 * else as a plain hover. The caller advances `mover.t` first.
 */
export function moveBoss(mover: BossMover, pattern: MovePattern): void {
  const anchorZ = mover.baseZ + 7 * easeOut(Math.min(1, mover.t / 2));
  switch (pattern.kind) {
    case 'spline': {
      sampleSpline(pattern, mover.t * pattern.speed, SPLINE_TMP);
      mover.x = mover.baseX + SPLINE_TMP.x;
      mover.z = anchorZ + SPLINE_TMP.z;
      mover.aimAngle = SPLINE_TMP.angle;
      break;
    }
    case 'sine': {
      mover.x = mover.baseX + sineX(pattern, mover.t);
      mover.z = anchorZ + 1.2 * Math.sin(mover.t * 0.6);
      mover.aimAngle = Math.PI / 2;
      break;
    }
    default: {
      mover.x = mover.baseX;
      mover.z = anchorZ;
      mover.aimAngle = Math.PI / 2;
    }
  }
}

export { nearestPlayerAngle };
