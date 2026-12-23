import { describe, expect, it } from 'vitest';
import { OnlineHashTracker } from '../src/game/hashTracker';

describe('OnlineHashTracker', () => {
  it('accepts matching hashes in either arrival order', () => {
    const localFirst = new OnlineHashTracker();
    expect(localFirst.record(60, 'aaaaaaaa')).toBe('ok');
    expect(localFirst.receive(60, 'aaaaaaaa', 60)).toBe('ok');

    const remoteFirst = new OnlineHashTracker();
    expect(remoteFirst.receive(60, 'aaaaaaaa', 60)).toBe('ok');
    expect(remoteFirst.record(60, 'aaaaaaaa')).toBe('ok');
  });

  it('flags a mismatch whether the remote or local hash arrives second', () => {
    const localFirst = new OnlineHashTracker();
    localFirst.record(60, 'aaaaaaaa');
    expect(localFirst.receive(60, 'bbbbbbbb', 60)).toBe('desync');

    const remoteFirst = new OnlineHashTracker();
    remoteFirst.receive(60, 'bbbbbbbb', 60);
    expect(remoteFirst.record(60, 'aaaaaaaa')).toBe('desync');
  });

  it('ignores remote hashes too far behind the current tick', () => {
    const tracker = new OnlineHashTracker(4);
    expect(tracker.receive(10, 'aaaaaaaa', 100)).toBe('ok');
    // The stale hash must not have been buffered to trip a later record.
    expect(tracker.record(10, 'bbbbbbbb')).toBe('ok');
  });

  it('evicts the oldest entries beyond the cap', () => {
    const tracker = new OnlineHashTracker(2);
    tracker.record(1, 'a');
    tracker.record(2, 'b');
    tracker.record(3, 'c');
    // Step 1 was evicted: a remote hash for it buffers instead of desyncing.
    expect(tracker.receive(1, 'z', 3)).toBe('ok');
    expect(tracker.receive(3, 'z', 3)).toBe('desync');
  });

  it('clear drops buffered hashes', () => {
    const tracker = new OnlineHashTracker();
    tracker.receive(60, 'bbbbbbbb', 60);
    tracker.clear();
    expect(tracker.record(60, 'aaaaaaaa')).toBe('ok');
  });
});
