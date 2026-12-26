/** Shared geometry for the Tidal Wave's visible and damaging bow front. */
import { clamp } from '../core/math';
import type { Bullet } from './world';

export const WAVE_HALF_DEPTH = 0.45;
export const WAVE_WEAVE_AMPLITUDE = 0.35;
export const WAVE_SEGMENTS = 20;
const WAVE_BOW = 0.75;

export function waveArcOffset(lateralFraction: number): number {
  return WAVE_BOW * (1 - lateralFraction * lateralFraction);
}

export function waveWeaveOffset(elapsed: number): number {
  return Math.sin(elapsed * 5.2) * WAVE_WEAVE_AMPLITUDE;
}

/** Squared distance from a point to an edge starting at the local origin. */
function edgeDistanceSquared(x: number, z: number, width: number, rise: number): number {
  const fraction = clamp((x * width + z * rise) / (width * width + rise * rise), 0, 1);
  return (x - width * fraction) ** 2 + (z - rise * fraction) ** 2;
}

/** Circle versus the same tessellated bow band used for rendering. */
export function waveHitsCircle(
  bullet: Bullet,
  target: { x: number; z: number },
  targetRadius: number,
): boolean {
  const halfWidth = bullet.radius;
  const dx = target.x - bullet.x;
  const dz = target.z - bullet.z;
  const speed = Math.hypot(bullet.vx, bullet.vz);
  const forwardX = speed > 0.0001 ? bullet.vx / speed : 0;
  const forwardZ = speed > 0.0001 ? bullet.vz / speed : -1;
  const lateralX = -forwardZ;
  const lateralZ = forwardX;
  const localLateral = dx * lateralX + dz * lateralZ;
  if (Math.abs(localLateral) > halfWidth + targetRadius) return false;
  const localForward = dx * forwardX + dz * forwardZ;
  if (
    localForward < -WAVE_HALF_DEPTH - targetRadius ||
    localForward > WAVE_BOW + WAVE_HALF_DEPTH + targetRadius
  ) {
    return false;
  }

  const radiusSquared = targetRadius * targetRadius;
  if (Math.abs(localLateral) >= halfWidth) {
    const endDistance = Math.abs(localLateral) - halfWidth;
    const depthDistance = Math.max(0, Math.abs(localForward) - WAVE_HALF_DEPTH);
    if (endDistance * endDistance + depthDistance * depthDistance <= radiusSquared) return true;
  }

  const width = (2 * halfWidth) / WAVE_SEGMENTS;
  const first = Math.max(0, Math.floor((localLateral + halfWidth - targetRadius) / width));
  const last = Math.min(
    WAVE_SEGMENTS - 1,
    Math.floor((localLateral + halfWidth + targetRadius) / width),
  );
  for (let i = first; i <= last; i++) {
    const x = localLateral - (i * width - halfWidth);
    const start = waveArcOffset((2 * i) / WAVE_SEGMENTS - 1);
    const rise = waveArcOffset((2 * (i + 1)) / WAVE_SEGMENTS - 1) - start;
    const z = localForward - start;
    if (x >= 0 && x <= width && Math.abs(z - (x / width) * rise) <= WAVE_HALF_DEPTH) return true;
    if (edgeDistanceSquared(x, z - WAVE_HALF_DEPTH, width, rise) <= radiusSquared) return true;
    if (edgeDistanceSquared(x, z + WAVE_HALF_DEPTH, width, rise) <= radiusSquared) return true;
  }
  return false;
}
