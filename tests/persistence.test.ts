import { describe, expect, it } from 'vitest';
import {
  ACCESSIBILITY_KEY,
  DIFFICULTY_KEY,
  HANGAR_KEY,
  REPLAY_KEY,
  loadAccessibility,
  loadDifficulty,
  loadHangar,
  loadReplay,
  saveAccessibility,
  saveDifficulty,
  saveHangar,
  saveReplay,
  type KeyValueStore,
} from '../src/game/persistence';
import type { ReplayData } from '../src/sim/replay';

function fakeStore(
  seed: Record<string, string> = {},
): KeyValueStore & { map: Map<string, string> } {
  const map = new Map(Object.entries(seed));
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

const throwingStore: KeyValueStore = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
};

describe('difficulty persistence', () => {
  it('round-trips a valid difficulty', () => {
    const store = fakeStore();
    saveDifficulty(store, 'ace');
    expect(loadDifficulty(store)).toBe('ace');
  });

  it('returns null for unset, unknown, or corrupt storage', () => {
    expect(loadDifficulty(fakeStore())).toBeNull();
    expect(loadDifficulty(fakeStore({ [DIFFICULTY_KEY]: 'impossible' }))).toBeNull();
    expect(loadDifficulty(throwingStore)).toBeNull();
  });

  it('saving never throws when storage denies writes', () => {
    expect(() => {
      saveDifficulty(throwingStore, 'ace');
    }).not.toThrow();
  });
});

describe('hangar persistence', () => {
  it('round-trips ship and loadout', () => {
    const store = fakeStore();
    saveHangar(store, 'allrounder', 'standard');
    expect(loadHangar(store)).toEqual({ ship: 'allrounder', loadout: 'standard' });
  });

  it('keeps valid picks and drops invalid ones independently', () => {
    const store = fakeStore({
      [HANGAR_KEY]: JSON.stringify({ ship: 'allrounder', loadout: 'nope' }),
    });
    expect(loadHangar(store)).toEqual({ ship: 'allrounder' });
    const bad = fakeStore({ [HANGAR_KEY]: '{not json' });
    expect(loadHangar(bad)).toEqual({});
  });

  it('returns empty prefs when unset', () => {
    expect(loadHangar(fakeStore())).toEqual({});
  });
});

describe('accessibility persistence', () => {
  it('round-trips both toggles', () => {
    const store = fakeStore();
    saveAccessibility(store, false, true);
    expect(loadAccessibility(store)).toEqual({ shake: false, flashReduced: true });
  });

  it('ignores non-boolean fields', () => {
    const store = fakeStore({
      [ACCESSIBILITY_KEY]: JSON.stringify({ shake: 'yes', flashReduced: 1 }),
    });
    expect(loadAccessibility(store)).toEqual({});
  });
});

describe('replay persistence', () => {
  const trace = { version: 2, seed: 42, steps: 10 } as unknown as ReplayData;

  it('round-trips a v2 trace and rejects legacy v1', () => {
    const store = fakeStore();
    saveReplay(store, trace);
    expect(loadReplay(store)).toEqual(trace);
    saveReplay(store, { ...trace, version: 1 } as unknown as ReplayData);
    expect(loadReplay(store)).toBeNull();
  });

  it('rejects unknown versions and corrupt JSON', () => {
    expect(loadReplay(fakeStore({ [REPLAY_KEY]: JSON.stringify({ version: 3 }) }))).toBeNull();
    expect(loadReplay(fakeStore({ [REPLAY_KEY]: '{bad' }))).toBeNull();
    expect(loadReplay(fakeStore())).toBeNull();
  });
});
