/** Deterministic RNG (mulberry32) so runs and tests are reproducible. */
export interface RNG {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, max: number): number;
  chance(p: number): boolean;
  pick<T>(arr: readonly T[]): T;
  /** Internal stream state — serializable so a replay can resume mid-run. */
  state(): number;
  /** Jump the stream back to a previously captured state. */
  restore(state: number): void;
}

export function makeRng(seed = 1337): RNG {
  let s = seed >>> 0;
  const next = () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    chance: (p) => next() < p,
    // Precondition: arr is non-empty (callers pick from validated bags).
    pick: (arr) => arr[Math.floor(next() * arr.length)]!,
    state: () => s >>> 0,
    restore: (v) => {
      s = v >>> 0;
    },
  };
}
