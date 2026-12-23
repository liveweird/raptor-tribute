import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { computeStats, tryPurchase, upgradeCost } from '../src/sim/economy';

const ship = content.ships.get('allrounder')!;
const armor = content.upgrades.get('armor')!;
const coolant = content.upgrades.get('coolant')!;
const wScatter = content.upgrades.get('w_scatter')!;
const overdrive = content.drafts.get('overdrive')!;
const aegis = content.drafts.get('aegis')!;

describe('upgradeCost', () => {
  it('starts at base cost and grows geometrically', () => {
    expect(upgradeCost(armor, 0)).toBe(armor.baseCost);
    expect(upgradeCost(armor, 1)).toBe(Math.round(armor.baseCost * armor.growth));
    expect(upgradeCost(armor, 2)).toBeGreaterThan(upgradeCost(armor, 1));
  });

  it('is Infinity at max level', () => {
    expect(upgradeCost(armor, armor.maxLevel)).toBe(Infinity);
  });
});

describe('computeStats', () => {
  it('returns ship base stats with no upgrades', () => {
    const s = computeStats(ship, {});
    expect(s.maxHull).toBe(ship.hull);
    expect(s.speed).toBe(ship.speed);
    expect(s.fireRateMult).toBe(1);
    expect(s.damageMult).toBe(1);
    expect(s.shieldPierce).toBe(0);
  });

  it('applies additive hull and multiplicative fire rate per level', () => {
    const s = computeStats(ship, { armor: 2, coolant: 3 });
    expect(s.maxHull).toBe(ship.hull + armor.per! * 2);
    expect(s.fireRateMult).toBeCloseTo(1 + coolant.per! * 3);
    expect(s.damageMult).toBe(1);
  });

  it('stacks drafted tiers on top of ship base stats', () => {
    const s = computeStats(
      ship,
      {},
      {
        overdrive: 2,
        range_finder: 1,
        drone_pair: 2,
        plating: 1,
        aegis: 1,
      },
    );
    expect(s.fireRateMult).toBeCloseTo(1 + overdrive.per * 2);
    expect(s.rangeMult).toBeCloseTo(1.3);
    expect(s.companions).toBe(2);
    expect(s.maxHull).toBe(ship.hull + 30);
    expect(s.shieldMax).toBe(15);
    expect(s.shieldRegen).toBeCloseTo(aegis.per2!);
  });

  it('derives shield piercing from piercing round tiers', () => {
    const piercing = content.drafts.get('pierce_rounds')!;
    const s = computeStats(ship, {}, { pierce_rounds: 2 });
    expect(s.vulcanPierce).toBe(2);
    expect(s.shieldPierce).toBe(piercing.per2! * 2);
    expect(piercing.desc).toContain('3 shield piercing');
  });

  it('rolls poison and freeze chances from draft tiers', () => {
    const venom = content.drafts.get('venom')!;
    const cryo = content.drafts.get('cryo')!;
    const s = computeStats(ship, {}, { venom: 2, cryo: 1 });
    expect(s.poisonChance).toBeCloseTo(venom.per * 2);
    expect(s.poisonDps).toBeCloseTo(venom.per2! * 2);
    expect(s.freezeChance).toBeCloseTo(cryo.per);
  });

  it('derives tiered incoming damage reduction from Reactive Armor', () => {
    const armorDraft = content.drafts.get('reactive_armor')!;
    const s = computeStats(ship, {}, { reactive_armor: 2 });
    expect(s.damageReduction).toBeCloseTo(armorDraft.per * 2);
    expect(computeStats(ship, {}).damageReduction).toBe(0);
  });

  it('ignores unknown upgrade ids', () => {
    const s = computeStats(ship, { not_a_real_upgrade: 99 });
    expect(s.maxHull).toBe(ship.hull);
  });
});

describe('tryPurchase', () => {
  it('succeeds and deducts when affordable', () => {
    const cost = upgradeCost(armor, 0);
    const r = tryPurchase(cost, armor, 0);
    expect(r.reason).toBe('ok');
    expect(r.credits).toBe(0);
    expect(r.level).toBe(1);
  });

  it('fails on insufficient funds without touching the wallet', () => {
    const r = tryPurchase(10, armor, 0);
    expect(r.reason).toBe('funds');
    expect(r.credits).toBe(10);
    expect(r.level).toBe(0);
  });

  it('fails when maxed out', () => {
    const r = tryPurchase(99999, armor, armor.maxLevel);
    expect(r.reason).toBe('maxed');
    expect(r.credits).toBe(99999);
  });

  it('weapon unlocks are single-level', () => {
    expect(wScatter.maxLevel).toBe(1);
    const r = tryPurchase(99999, wScatter, 0);
    expect(r.reason).toBe('ok');
    expect(tryPurchase(r.credits, wScatter, r.level).reason).toBe('maxed');
  });
});
