/**
 * Session persistence: the localStorage keys `Game` remembers between
 * sessions. Pure functions over a minimal key/value store so they can
 * be unit-tested without a DOM or a `Game`; every read/write is
 * best-effort — storage unavailable or corrupt falls back to defaults.
 */
import { content } from '../content/registry';
import type { ReplayData } from '../sim/replay';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const REPLAY_KEY = 'raptor.replay.v1';
export const DIFFICULTY_KEY = 'raptor.difficulty.v1';
export const HANGAR_KEY = 'raptor.hangar.v1';
export const ACCESSIBILITY_KEY = 'raptor.accessibility.v1';

function read(store: KeyValueStore, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function write(store: KeyValueStore, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // Storage unavailable: the choice just won't persist.
  }
}

function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** The difficulty chosen last session, or null if unset/invalid. */
export function loadDifficulty(store: KeyValueStore): string | null {
  const saved = read(store, DIFFICULTY_KEY);
  return saved && content.difficulties.has(saved) ? saved : null;
}

export function saveDifficulty(store: KeyValueStore, difficultyId: string): void {
  write(store, DIFFICULTY_KEY, difficultyId);
}

export interface HangarPrefs {
  ship?: string;
  loadout?: string;
}

/** The hangar from last session, keeping only registry-valid picks. */
export function loadHangar(store: KeyValueStore): HangarPrefs {
  const saved = parseJson(read(store, HANGAR_KEY)) as HangarPrefs | null;
  if (!saved) return {};
  const prefs: HangarPrefs = {};
  if (saved.ship && content.ships.has(saved.ship)) prefs.ship = saved.ship;
  if (saved.loadout && content.allLoadouts.some((l) => l.id === saved.loadout)) {
    prefs.loadout = saved.loadout;
  }
  return prefs;
}

export function saveHangar(store: KeyValueStore, ship: string, loadout: string): void {
  write(store, HANGAR_KEY, JSON.stringify({ ship, loadout }));
}

export interface AccessibilityPrefs {
  shake?: boolean;
  flashReduced?: boolean;
}

/** The accessibility toggles from last session, keeping only booleans. */
export function loadAccessibility(store: KeyValueStore): AccessibilityPrefs {
  const saved = parseJson(read(store, ACCESSIBILITY_KEY)) as AccessibilityPrefs | null;
  if (!saved) return {};
  const prefs: AccessibilityPrefs = {};
  if (typeof saved.shake === 'boolean') prefs.shake = saved.shake;
  if (typeof saved.flashReduced === 'boolean') prefs.flashReduced = saved.flashReduced;
  return prefs;
}

export function saveAccessibility(
  store: KeyValueStore,
  shake: boolean,
  flashReduced: boolean,
): void {
  write(store, ACCESSIBILITY_KEY, JSON.stringify({ shake, flashReduced }));
}

/** The last finished mission's replay trace, or null if none/on record. */
export function loadReplay(store: KeyValueStore): ReplayData | null {
  const data = parseJson(read(store, REPLAY_KEY));
  // Stored JSON is untrusted: only a v2 trace can replay (see replay.ts).
  if (typeof data !== 'object' || data === null) return null;
  if ((data as { version?: unknown }).version !== 2) return null;
  return data as ReplayData;
}

export function saveReplay(store: KeyValueStore, data: ReplayData): void {
  write(store, REPLAY_KEY, JSON.stringify(data));
}
