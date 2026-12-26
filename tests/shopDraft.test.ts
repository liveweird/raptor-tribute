import { describe, expect, it, vi } from 'vitest';
import { content } from '../src/content/registry';
import {
  advanceMissionIndex,
  buyUpgrade,
  decideOnlineAction,
  pickDraft,
  type ShopDraftEffects,
} from '../src/game/shopDraft';
import type { GameState } from '../src/game/types';
import type { OnlineAction } from '../src/game/online';
import { addPlayer, type World } from '../src/sim/world';
import { freshWorld } from './helpers';

type Fx = { [K in keyof ShopDraftEffects]: ReturnType<typeof fxFn> };

function fxFn() {
  return vi.fn(() => undefined);
}

function effects(): ShopDraftEffects & Fx {
  return {
    denied: fxFn(),
    confirm: fxFn(),
    refreshShop: fxFn(),
    noteDraft: fxFn(),
    showDraft: fxFn(),
    hideDraft: fxFn(),
    resumePlay: fxFn(),
  };
}

function richWorld(): World {
  const world = freshWorld();
  world.players[0]!.credits = 10000;
  return world;
}

describe('buyUpgrade', () => {
  it('buys a stat upgrade: credits drop, level recorded, shop re-renders', () => {
    const world = richWorld();
    const index = content.allUpgrades.findIndex((u) => u.id === 'armor');
    const fx = effects();
    expect(buyUpgrade(world, index, fx)).toBe(true);
    expect(world.players[0]?.credits).toBeLessThan(10000);
    expect(world.run.upgradeLevels.armor).toBe(1);
    expect(fx.confirm).toHaveBeenCalled();
    expect(fx.refreshShop).toHaveBeenCalledWith(world);
    expect(fx.denied).not.toHaveBeenCalled();
  });

  it('unlocks weapon upgrades without equipping them', () => {
    const world = richWorld();
    const index = content.allUpgrades.findIndex((u) => u.id === 'w_scatter');
    expect(buyUpgrade(world, index, effects())).toBe(true);
    expect(world.run.unlockedWeapons).toContain('scatter');
  });

  it('can pay for a shared upgrade with credits from both seats', () => {
    const world = freshWorld();
    const p2 = addPlayer(world, 'p2', 'engineering');
    const index = content.allUpgrades.findIndex((u) => u.id === 'armor');
    world.players[0]!.credits = 60;
    p2.credits = 120;

    expect(buyUpgrade(world, index, effects())).toBe(true);
    expect(world.players.map((p) => p.credits)).toEqual([0, 30]);
    expect(world.run.upgradeLevels.armor).toBe(1);
    expect(p2.maxHull).toBe(p2.ship.hull + 25);
  });

  it('rejects out-of-range indexes without feedback', () => {
    const fx = effects();
    expect(buyUpgrade(richWorld(), -1, fx)).toBe(false);
    expect(buyUpgrade(richWorld(), 9999, fx)).toBe(false);
    expect(fx.denied).not.toHaveBeenCalled();
  });

  it('denies purchases the seat cannot afford', () => {
    const world = freshWorld(); // default credits
    const index = content.allUpgrades.findIndex((u) => u.id === 'armor');
    const fx = effects();
    expect(buyUpgrade(world, index, fx)).toBe(false);
    expect(fx.denied).toHaveBeenCalled();
    expect(world.run.upgradeLevels.armor).toBeUndefined();
  });
});

describe('pickDraft', () => {
  it('denies picks that were not on offer', () => {
    const world = richWorld();
    world.run.draftOptions = ['overdrive'];
    const fx = effects();
    expect(pickDraft(world, 'plating', fx)).toBe(false);
    expect(fx.denied).toHaveBeenCalled();
    expect(fx.hideDraft).not.toHaveBeenCalled();
  });

  it('applies a pick, records it, and resumes play when nothing is pending', () => {
    const world = richWorld();
    world.run.draftOptions = ['overdrive'];
    world.run.draftPending = 0;
    const fx = effects();
    expect(pickDraft(world, 'overdrive', fx)).toBe(true);
    expect(fx.noteDraft).toHaveBeenCalledWith('overdrive');
    expect(fx.confirm).toHaveBeenCalled();
    expect(world.run.draftOptions).toEqual([]);
    expect(fx.hideDraft).toHaveBeenCalled();
    expect(fx.resumePlay).toHaveBeenCalled();
  });

  it('rolls a fresh hand instead of closing when another level-up waits', () => {
    const world = richWorld();
    world.run.draftOptions = ['overdrive'];
    // applyDraft consumes one pending level-up, so two means one still waits.
    world.run.draftPending = 2;
    const fx = effects();
    expect(pickDraft(world, 'overdrive', fx)).toBe(true);
    expect(fx.showDraft).toHaveBeenCalled();
    expect(fx.resumePlay).not.toHaveBeenCalled();
    expect(world.run.draftOptions.length).toBeGreaterThan(0);
  });
});

describe('advanceMissionIndex', () => {
  it('increments the mission and wraps into a new sector', () => {
    const world = freshWorld();
    const missionCount = [...content.missions.values()].length;
    world.run.missionIndex = missionCount - 1;
    advanceMissionIndex(world);
    expect(world.run.missionIndex).toBe(missionCount);
    expect(world.run.sector).toBe(2);
  });
});

describe('decideOnlineAction', () => {
  const states: GameState[] = ['title', 'online', 'playing', 'paused', 'shop', 'draft', 'gameover'];

  it('pause only toggles between playing and paused', () => {
    expect(decideOnlineAction('playing', 'none', { type: 'pause', paused: true })).toEqual({
      kind: 'pause',
      on: true,
    });
    expect(decideOnlineAction('paused', 'none', { type: 'pause', paused: false })).toEqual({
      kind: 'pause',
      on: false,
    });
    for (const state of states) {
      expect(
        decideOnlineAction(state, 'none', { type: 'pause', paused: state === 'paused' }),
      ).toEqual({ kind: 'reject' });
    }
  });

  it('draft, buy and continue are confined to their states', () => {
    expect(decideOnlineAction('draft', 'none', { type: 'draft', id: 'x' })).toEqual({
      kind: 'draft',
      id: 'x',
    });
    expect(decideOnlineAction('shop', 'none', { type: 'buy', index: 2 })).toEqual({
      kind: 'buy',
      index: 2,
    });
    expect(decideOnlineAction('shop', 'none', { type: 'continue' })).toEqual({ kind: 'continue' });
    for (const state of states.filter((s) => s !== 'draft')) {
      expect(decideOnlineAction(state, 'none', { type: 'draft', id: 'x' })).toEqual({
        kind: 'reject',
      });
    }
    for (const state of states.filter((s) => s !== 'shop')) {
      expect(decideOnlineAction(state, 'none', { type: 'buy', index: 0 })).toEqual({
        kind: 'reject',
      });
      expect(decideOnlineAction(state, 'none', { type: 'continue' })).toEqual({ kind: 'reject' });
    }
  });

  it('retry only fires from gameover', () => {
    expect(decideOnlineAction('gameover', 'gameover', { type: 'retry' })).toEqual({
      kind: 'retry',
    });
    for (const state of states.filter((s) => s !== 'gameover')) {
      expect(decideOnlineAction(state, 'gameover', { type: 'retry' })).toEqual({ kind: 'reject' });
    }
  });

  it('shop and gameover transitions need both the terminal flag and a live state', () => {
    const shop: OnlineAction = { type: 'shop' };
    const gameover: OnlineAction = { type: 'gameover' };
    expect(decideOnlineAction('playing', 'mission_complete', shop)).toEqual({ kind: 'shop' });
    expect(decideOnlineAction('paused', 'mission_complete', shop)).toEqual({ kind: 'shop' });
    expect(decideOnlineAction('playing', 'none', shop)).toEqual({ kind: 'reject' });
    expect(decideOnlineAction('shop', 'mission_complete', shop)).toEqual({ kind: 'reject' });
    expect(decideOnlineAction('playing', 'gameover', gameover)).toEqual({ kind: 'gameover' });
    expect(decideOnlineAction('paused', 'gameover', gameover)).toEqual({ kind: 'gameover' });
    expect(decideOnlineAction('playing', 'mission_complete', gameover)).toEqual({
      kind: 'reject',
    });
    expect(decideOnlineAction('gameover', 'gameover', gameover)).toEqual({ kind: 'reject' });
  });
});
