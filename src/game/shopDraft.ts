/**
 * Shop and draft application: the world-mutating half of the run flow.
 * Presentation (audio, screens, shop re-render, resuming play) arrives
 * through {@link ShopDraftEffects} so the legality and mutation rules
 * can be unit-tested against a bare `World`.
 */
import { content } from '../content/registry';
import { applyDraft, rollDraftOptions } from '../sim/drafts';
import { teamCredits, tryPurchase } from '../sim/economy';
import { refreshPlayerStats, type World } from '../sim/world';
import type { OnlineAction } from './online';
import type { GameState } from './types';

export interface ShopDraftEffects {
  /** A purchase or pick was refused. */
  denied(): void;
  /** A purchase or pick went through. */
  confirm(): void;
  /** Re-render the shop after a successful buy. */
  refreshShop(world: World): void;
  /** Record a draft pick in the active replay trace, if any. */
  noteDraft(id: string): void;
  showDraft(options: readonly string[], levels: Record<string, number>, xpLevel: number): void;
  hideDraft(): void;
  /** Close the draft and resume the simulation clock. */
  resumePlay(): void;
}

/**
 * Apply upgrade index `i` from the registry list. The shared shop draws
 * credits from the wing in seat order. Weapon upgrades unlock only — the
 * weapon enters the field as a drop, never auto-equips.
 */
export function buyUpgrade(world: World, index: number, effects: ShopDraftEffects): boolean {
  const ups = content.allUpgrades;
  if (index < 0 || index >= ups.length) return false;
  const def = ups[index];
  if (!def) return false;
  if (world.players.length === 0) return false;
  const level = world.run.upgradeLevels[def.id] ?? 0;
  const credits = teamCredits(world.players);
  const result = tryPurchase(credits, def, level);
  if (result.reason !== 'ok') {
    effects.denied();
    return false;
  }
  let cost = credits - result.credits;
  for (const seat of world.players) {
    const paid = Math.min(seat.credits, cost);
    seat.credits -= paid;
    cost -= paid;
  }
  world.run.upgradeLevels[def.id] = result.level;
  effects.confirm();

  if (def.kind === 'weapon' && def.weapon) {
    if (!world.run.unlockedWeapons.includes(def.weapon)) {
      world.run.unlockedWeapons.push(def.weapon);
    }
  } else {
    refreshPlayerStats(world);
  }
  effects.refreshShop(world);
  return true;
}

/**
 * Take one draft pick. Returns false when the id was not on offer.
 * When another level-up is waiting, a fresh hand is rolled instead of
 * closing the draft; a dry roll swallows the pending level-up.
 */
export function pickDraft(world: World, id: string, effects: ShopDraftEffects): boolean {
  if (!world.run.draftOptions.includes(id)) {
    effects.denied();
    return false;
  }
  applyDraft(world, id);
  effects.noteDraft(id);
  effects.confirm();
  if (world.run.draftPending > 0) {
    const options = rollDraftOptions(world);
    if (options.length > 0) {
      world.run.draftOptions = options;
      effects.showDraft(options, world.run.draftLevels, world.run.xpLevel);
      return true;
    }
    world.run.draftPending = 0;
  }
  world.run.draftOptions = [];
  effects.hideDraft();
  effects.resumePlay();
  return true;
}

/** Advance to the next mission, wrapping into the next sector. */
export function advanceMissionIndex(world: World): void {
  world.run.missionIndex++;
  const missionCount = [...content.missions.values()].length;
  world.run.sector = Math.floor(world.run.missionIndex / missionCount) + 1;
}

/** What an online action may legally do in the current state. */
export type OnlineActionDecision =
  | { kind: 'pause'; on: boolean }
  | { kind: 'draft'; id: string }
  | { kind: 'buy'; index: number }
  | { kind: 'continue' }
  | { kind: 'retry' }
  | { kind: 'shop' }
  | { kind: 'gameover' }
  | { kind: 'reject' };

/** Pure legality check for host-arbitrated shared actions. */
export function decideOnlineAction(
  state: GameState,
  over: World['over'],
  action: OnlineAction,
): OnlineActionDecision {
  switch (action.type) {
    case 'pause':
      if (action.paused && state === 'playing') return { kind: 'pause', on: true };
      if (!action.paused && state === 'paused') return { kind: 'pause', on: false };
      return { kind: 'reject' };
    case 'draft':
      return state === 'draft' ? { kind: 'draft', id: action.id } : { kind: 'reject' };
    case 'buy':
      return state === 'shop' ? { kind: 'buy', index: action.index } : { kind: 'reject' };
    case 'continue':
      return state === 'shop' ? { kind: 'continue' } : { kind: 'reject' };
    case 'retry':
      return state === 'gameover' ? { kind: 'retry' } : { kind: 'reject' };
    case 'shop':
      return over === 'mission_complete' && (state === 'playing' || state === 'paused')
        ? { kind: 'shop' }
        : { kind: 'reject' };
    case 'gameover':
      return over === 'gameover' && (state === 'playing' || state === 'paused')
        ? { kind: 'gameover' }
        : { kind: 'reject' };
  }
}
