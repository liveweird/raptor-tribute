import type { OnlineRole } from './online';

/**
 * Hard cap on buffered steps in either direction. Honest peers block on
 * the same lockstep, so they can only ever be a few steps ahead; anything
 * past the cap is a flood, not jitter — drop far-future steps and keep
 * the earliest ones, which are the ones that unblock play.
 */
const MAX_BUFFERED_STEPS = 64;

/** Buffers remote inputs and emits a pair only when both seats are ready. */
export class LockstepInputs {
  private remote = new Map<number, number>();
  private sent = new Set<number>();

  constructor(
    private role: OnlineRole,
    private send: (step: number, code: number) => void,
  ) {}

  reset(): void {
    this.remote.clear();
    this.sent.clear();
  }

  receive(step: number, code: number): void {
    if (
      !Number.isSafeInteger(step) ||
      step < 0 ||
      !Number.isInteger(code) ||
      code < 0 ||
      code > 127
    ) {
      return;
    }
    if (this.remote.has(step)) return;
    if (this.remote.size >= MAX_BUFFERED_STEPS) {
      // Keep the earliest steps; a far-future arrival is dropped outright.
      let largest = Number.NEGATIVE_INFINITY;
      for (const buffered of this.remote.keys()) largest = Math.max(largest, buffered);
      if (step >= largest) return;
      this.remote.delete(largest);
    }
    this.remote.set(step, code);
  }

  /** Returns [p1, p2] input codes, or null while waiting for the peer. */
  next(step: number, localCode: number): [number, number] | null {
    if (!this.sent.has(step)) {
      if (this.sent.size >= MAX_BUFFERED_STEPS) {
        // Evict the oldest outstanding send; it re-sends on the next
        // request for that step, and the peer keeps the first copy.
        const oldest = Math.min(...this.sent);
        this.sent.delete(oldest);
      }
      this.send(step, localCode);
      this.sent.add(step);
    }
    const remoteCode = this.remote.get(step);
    if (remoteCode === undefined) return null;

    this.remote.delete(step);
    this.sent.delete(step);
    return this.role === 'host' ? [localCode, remoteCode] : [remoteCode, localCode];
  }
}
