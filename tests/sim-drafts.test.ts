import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { hurtPlayer } from '../src/sim/damage';
import { spawnEnemy, startMission } from '../src/sim/director';
import { applyDraft, grantXp, rollDraftOptions, xpNeeded } from '../src/sim/drafts';
import { STEP } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
import {
  refreshPlayerStats,
  COMBO_WINDOW,
  COMPANION_RATE,
  SIM_RULES_VERSION,
  SHIELD_REGEN_DELAY,
  WEAPON_FIX_RULES_VERSION,
  comboMult,
} from '../src/sim/world';
import { tick, freshWorld, bulletAt, disarm } from './helpers';

describe('rogue-lite drafts', () => {
  it('kills feed XP and level-ups queue a draft', () => {
    const world = freshWorld();
    grantXp(world, xpNeeded(1)); // exactly one level
    expect(world.run.xpLevel).toBe(2);
    expect(world.run.draftPending).toBe(1);
    expect(world.run.xp).toBeCloseTo(0);
  });
  it('paces drafts evenly after the early hook', () => {
    // First draft is the early hook; after that the ladder steps a smooth
    // +250 per level instead of spiking mid-run.
    expect(xpNeeded(1)).toBe(300);
    expect(xpNeeded(2)).toBe(500);
    expect(xpNeeded(3) - xpNeeded(2)).toBe(250);
    expect(xpNeeded(4) - xpNeeded(3)).toBe(250);
    expect(xpNeeded(5) - xpNeeded(4)).toBe(250);
  });
  it('offers three distinct non-maxed drafts', () => {
    const world = freshWorld();
    const options = rollDraftOptions(world);
    expect(options.length).toBe(3);
    expect(new Set(options).size).toBe(3);
    for (const id of options) {
      const d = content.drafts.get(id)!;
      expect(world.run.draftLevels[id] ?? 0).toBeLessThan(d.maxTier);
    }
  });

  it('never offers a maxed draft', () => {
    const world = freshWorld();
    for (const d of content.allDrafts) world.run.draftLevels[d.id] = d.maxTier;
    expect(rollDraftOptions(world).length).toBe(0);
  });

  it('locks Reactive Armor out of legacy draft rolls', () => {
    const world = freshWorld();
    for (const d of content.allDrafts) {
      if (d.stat !== 'damageReduction') world.run.draftLevels[d.id] = d.maxTier;
    }
    world.rulesVersion = WEAPON_FIX_RULES_VERSION;
    expect(rollDraftOptions(world)).toEqual([]);
    world.rulesVersion = SIM_RULES_VERSION;
    expect(rollDraftOptions(world)).toEqual(['reactive_armor']);
  });

  it('drafted tiers stack and re-derive stats', () => {
    const world = freshWorld();
    const level = applyDraft(world, 'overdrive');
    expect(level).toBe(1);
    expect(world.run.draftLevels.overdrive).toBe(1);
    expect(world.players[0]!.stats.fireRateMult).toBeCloseTo(1.15);
  });

  it('range drafts stretch projectile lifetime', () => {
    const world = freshWorld();
    disarm(world);
    const vulcan = content.weapons.get('vulcan')!;
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: -Math.PI / 2,
      weapon: vulcan,
      owner: 'player',
      rangeMult: 1.3,
    });
    expect(world.bullets[0]!.life).toBeCloseTo(vulcan.life * 1.3);
  });

  it('the aegis pool soaks damage and regenerates after a quiet period', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    world.run.draftLevels.aegis = 1;
    refreshPlayerStats(world);
    expect(p.stats.shieldMax).toBe(15);
    expect(p.shield).toBe(15); // pool tops up on growth
    p.invuln = 0;
    hurtPlayer(world, p, 10);
    expect(p.shield).toBe(5);
    expect(p.hull).toBe(p.maxHull); // the pool ate it whole
    p.invuln = 999; // keep stray wave fire from perturbing the regen wait
    tick(world, SHIELD_REGEN_DELAY + 0.5);
    expect(p.shield).toBeGreaterThan(5); // regen resumed
  });

  it('drafted drones loose homing missiles on a cadence', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    world.run.draftLevels.drone_pair = 1;
    refreshPlayerStats(world);
    expect(p.stats.companions).toBe(1);
    tick(world, COMPANION_RATE + 0.1);
    const missiles = world.bullets.filter((b) => b.weaponId === 'companion');
    expect(missiles.length).toBeGreaterThan(0);
    expect(missiles[0]!.homing).toBeGreaterThan(0);
  });
});
describe('kill chains', () => {
  it('chained kills inside the window stack the score multiplier', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const s0 = world.run.score;
    const a = spawnEnemy(world, def, -4, -14, 1);
    bulletAt(world, a.x, a.z, 100, { hp: 0 });
    tick(world, STEP);
    expect(world.run.score - s0).toBe(100); // first kill: no multiplier
    expect(world.run.comboCount).toBe(1);
    const b = spawnEnemy(world, def, 4, -14, 1);
    bulletAt(world, b.x, b.z, 100, { hp: 0 });
    tick(world, STEP);
    expect(world.run.comboCount).toBe(2);
    expect(world.run.score - s0).toBe(250); // 100 + 150 (×1.5 chain)
  });

  it('an expired window resets the chain', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const s0 = world.run.score;
    const a = spawnEnemy(world, def, -4, -14, 1);
    bulletAt(world, a.x, a.z, 100, { hp: 0 });
    tick(world, STEP);
    tick(world, COMBO_WINDOW + 0.2); // the window lapses
    expect(world.run.comboCount).toBe(0);
    const b = spawnEnemy(world, def, 4, -14, 1);
    bulletAt(world, b.x, b.z, 100, { hp: 0 });
    tick(world, STEP);
    expect(world.run.comboCount).toBe(1); // the chain starts over
    expect(world.run.score - s0).toBe(200); // 100 + 100: no multiplier
  });

  it('the multiplier ladder caps at ×4', () => {
    expect(comboMult(1)).toBe(1);
    expect(comboMult(2)).toBe(1.5);
    expect(comboMult(3)).toBe(2);
    expect(comboMult(9)).toBe(4);
    expect(comboMult(50)).toBe(4);
  });

  it('the chain dies with the sortie', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, -4, -14, 1);
    bulletAt(world, e.x, e.z, 100, { hp: 0 });
    tick(world, STEP);
    expect(world.run.comboCount).toBe(1);
    startMission(world); // the next sortie begins
    expect(world.run.comboCount).toBe(0);
    expect(world.run.comboT).toBe(0);
  });
});
