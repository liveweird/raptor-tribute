import type { OnlineRole } from './online';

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
    if (!this.remote.has(step)) this.remote.set(step, code);
  }

  /** Returns [p1, p2] input codes, or null while waiting for the peer. */
  next(step: number, localCode: number): [number, number] | null {
    if (!this.sent.has(step)) {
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
