/**
 * Online desync detection: each peer sends its world hash every 60 ticks.
 * A hash arriving before the matching local one is buffered; a mismatch
 * on either arrival means the deterministic sims have diverged and the
 * session must be abandoned instead of drifting apart silently.
 */
export class OnlineHashTracker {
  private local = new Map<number, string>();
  private remote = new Map<number, string>();

  constructor(private maxEntries = 256) {}

  clear(): void {
    this.local.clear();
    this.remote.clear();
  }

  /** Store a local hash; returns 'desync' if a buffered remote hash disagrees. */
  record(step: number, hash: string): 'ok' | 'desync' {
    this.local.set(step, hash);
    this.evict(this.local);
    const pending = this.remote.get(step);
    if (pending === undefined) return 'ok';
    this.remote.delete(step);
    return pending === hash ? 'ok' : 'desync';
  }

  /**
   * Accept a remote hash. Returns 'desync' if the local hash for the step
   * already disagrees; hashes too far behind the current tick are stale
   * and ignored.
   */
  receive(step: number, hash: string, currentTick: number): 'ok' | 'desync' {
    const mine = this.local.get(step);
    if (mine !== undefined) return mine === hash ? 'ok' : 'desync';
    if (step < currentTick - this.maxEntries) return 'ok';
    this.remote.set(step, hash);
    this.evict(this.remote);
    return 'ok';
  }

  private evict(map: Map<number, string>): void {
    while (map.size > this.maxEntries) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }
}
