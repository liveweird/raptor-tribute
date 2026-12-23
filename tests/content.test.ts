import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import {
  BossSchema,
  ChallengeSchema,
  DraftSchema,
  EnemySchema,
  LoadoutSchema,
  PropSchema,
  SegmentSchema,
  UpgradeSchema,
  WeaponSchema,
} from '../src/content/schemas';

/**
 * Contract tests: the registry import itself runs schema + cross-reference
 * validation (it throws on bad data), so a green import is the first gate.
 * These tests pin the invariants the rest of the codebase relies on.
 */
describe('content registry', () => {
  it('exposes every registry, non-empty', () => {
    expect(content.weapons.size).toBeGreaterThan(0);
    expect(content.ships.size).toBeGreaterThan(0);
    expect(content.enemies.size).toBeGreaterThan(0);
    expect(content.bosses.size).toBeGreaterThan(0);
    expect(content.props.size).toBeGreaterThan(0);
    expect(content.biomes.size).toBeGreaterThan(0);
    expect(content.upgrades.size).toBeGreaterThan(0);
    expect(content.missions.size).toBeGreaterThan(0);
  });

  it('only rocks bite on ram; other props default to harmless', () => {
    expect(content.props.get('rock')!.ramDamage).toBe(25);
    expect(content.props.get('crate')!.ramDamage).toBe(0);
  });

  it('ships only reference known weapons', () => {
    for (const ship of content.ships.values()) {
      for (const w of ship.defaultWeapons) {
        expect(content.weapons.has(w), `${ship.id} → ${w}`).toBe(true);
      }
    }
  });

  it('the hangar roster is a real spread of hulls', () => {
    expect(content.allShips.length).toBeGreaterThanOrEqual(3);
    // Every hull flies differently: distinct speed, hull and mesh.
    const speeds = new Set(content.allShips.map((s) => s.speed));
    const hulls = new Set(content.allShips.map((s) => s.hull));
    const meshes = new Set(content.allShips.map((s) => s.mesh));
    expect(speeds.size).toBe(content.allShips.length);
    expect(hulls.size).toBe(content.allShips.length);
    expect(meshes.size).toBe(content.allShips.length);
  });

  it('loadout kits have unique ids and honest bonuses', () => {
    const ids = new Set(content.allLoadouts.map((l) => l.id));
    expect(ids.size).toBe(content.allLoadouts.length);
    expect(content.allLoadouts.some((l) => l.id === 'standard')).toBe(true);
    const standard = content.allLoadouts.find((l) => l.id === 'standard')!;
    expect(standard.hullBonus ?? 0).toBe(0);
    expect(standard.creditBonus ?? 0).toBe(0);
    for (const l of content.allLoadouts) {
      expect((l.hullBonus ?? 0) + (l.creditBonus ?? 0)).toBeGreaterThanOrEqual(0);
    }
  });

  it('challenge modes are honest multipliers', () => {
    const ids = new Set(content.allChallenges.map((c) => c.id));
    expect(ids.size).toBe(content.allChallenges.length);
    const standard = content.challenges.get('standard')!;
    expect(standard.enemyHp).toBe(1);
    expect(standard.score).toBe(1);
    for (const c of content.allChallenges) {
      expect(c.enemyHp).toBeGreaterThan(0);
      expect(c.score).toBeGreaterThan(0);
    }
  });

  it('enemies with guns define a fire rate and known weapon', () => {
    for (const e of content.enemies.values()) {
      if (e.weapon) {
        expect(content.weapons.has(e.weapon), `${e.id} → ${e.weapon}`).toBe(true);
        expect(e.fireRate).toBeGreaterThan(0);
      }
      for (const s of e.segments) {
        if (s.role === 'gun') {
          expect(s.weapon != null && content.weapons.has(s.weapon), `${e.id} segment`).toBe(true);
          expect(s.fireRate).toBeGreaterThan(0);
        }
      }
    }
  });

  it('no enemy, segment, or boss phase is armed with a beam weapon', () => {
    // spawnVolley drops beam volleys, so a beam gun would never fire.
    for (const e of content.enemies.values()) {
      expect(content.weapons.get(e.weapon ?? '')?.kind ?? 'bullet', `${e.id}`).not.toBe('beam');
      for (const s of e.segments) {
        expect(content.weapons.get(s.weapon ?? '')?.kind ?? 'bullet', `${e.id} segment`).not.toBe(
          'beam',
        );
      }
    }
    for (const b of content.bosses.values()) {
      for (const ph of b.phases) {
        expect(content.weapons.get(ph.weapon)?.kind, `${b.id} phase`).not.toBe('beam');
      }
    }
  });

  it('credits ranges run min to max on enemies and bosses', () => {
    for (const e of content.enemies.values())
      expect(e.credits[0]!, e.id).toBeLessThanOrEqual(e.credits[1]!);
    for (const b of content.bosses.values())
      expect(b.credits[0]!, b.id).toBeLessThanOrEqual(b.credits[1]!);
    const enemy = content.enemies.get('wasp')!;
    expect(() =>
      EnemySchema.parse({ ...enemy, credits: [enemy.credits[1]!, enemy.credits[0]] }),
    ).toThrow(/credits min/);
    const boss = content.bosses.values().next().value!;
    expect(() =>
      BossSchema.parse({ ...boss, credits: [boss.credits[1]!, boss.credits[0]] }),
    ).toThrow(/credits min/);
  });

  it('shield, pierce, and poison drafts require per2', () => {
    const base = { id: 'test_draft', name: 'Test', desc: 'Test draft', per: 1 };
    expect(() => DraftSchema.parse({ ...base, stat: 'shield' })).toThrow(/per2/);
    expect(() => DraftSchema.parse({ ...base, stat: 'pierce' })).toThrow(/per2/);
    expect(() => DraftSchema.parse({ ...base, stat: 'poison' })).toThrow(/per2/);
    expect(DraftSchema.parse({ ...base, stat: 'shield', per2: 2.5 }).per2).toBe(2.5);
    expect(DraftSchema.parse({ ...base, stat: 'hull' }).per2).toBeUndefined();
  });

  it('the roster arms itself with player-grade ordnance', () => {
    expect(content.enemies.get('hellstorm')!.weapon).toBe('rocket');
    expect(content.enemies.get('hornet')!.weapon).toBe('mine');
    expect(content.enemies.get('lancer')!.weapon).toBe('lance');
    const centipede = content.enemies.get('centipede')!;
    expect(centipede.segments.map((s) => s.role)).toEqual([
      'gun',
      'fuel',
      'engine',
      'radar',
      'gun',
    ]);
  });

  it('the train families carry distinct segment roles and guns', () => {
    const twin = content.enemies.get('twinfang')!;
    expect(twin.segments.map((s) => s.role)).toEqual(['gun', 'gun', 'fuel', 'engine']);
    expect(twin.segments.filter((s) => s.role === 'gun').every((s) => s.weapon === 'fan')).toBe(
      true,
    );
    const rail = content.enemies.get('magmarail')!;
    expect(rail.segments.map((s) => s.role)).toEqual(['gun', 'gun', 'engine', 'radar']);
    expect(rail.segments.filter((s) => s.role === 'gun').every((s) => s.weapon === 'torpedo')).toBe(
      true,
    );
  });

  it('the second mission stages the trains across its waves', () => {
    const second = [...content.missions.values()][1]!;
    expect(second).toBeDefined();
    const trains = second.waves
      .flatMap((w) => w.spawns)
      .filter((s) => s.enemy === 'twinfang' || s.enemy === 'magmarail');
    expect(trains.length).toBeGreaterThan(0);
    expect(trains.some((s) => s.enemy === 'magmarail')).toBe(true);
  });

  it('boss phases start at full HP and descend', () => {
    for (const b of content.bosses.values()) {
      expect(b.phases[0]!.at).toBe(1);
      for (let i = 1; i < b.phases.length; i++) {
        expect(b.phases[i]!.at).toBeLessThan(b.phases[i - 1]!.at);
        expect(content.weapons.has(b.phases[i]!.weapon)).toBe(true);
      }
    }
  });

  it('bosses are distinct multi-phase encounters with unique splines', () => {
    expect(content.bosses.size).toBeGreaterThanOrEqual(3);
    const meshes = new Set<string>();
    const splines = new Set<string>();
    for (const b of content.bosses.values()) {
      expect(b.phases.length, `${b.id} phases`).toBeGreaterThanOrEqual(2);
      expect(meshes.has(b.mesh), `${b.id} mesh`).toBe(false);
      meshes.add(b.mesh);
      // Every boss owns at least one spline phase, and no two bosses share
      // a spline path — each encounter carves its own lane.
      const spline = b.phases.find((p) => p.pattern.kind === 'spline');
      expect(spline, `${b.id} spline`).toBeDefined();
      const sig = JSON.stringify(spline!.pattern);
      expect(splines.has(sig), `${b.id} spline path`).toBe(false);
      splines.add(sig);
    }
    // And the run stages at least two distinct bosses across its missions.
    const staged = new Set([...content.missions.values()].map((m) => m.boss));
    expect(staged.size).toBeGreaterThanOrEqual(2);
  });

  it('missions reference known biome, boss and enemies, waves ascending', () => {
    for (const m of content.missions.values()) {
      expect(content.biomes.has(m.biome)).toBe(true);
      expect(content.bosses.has(m.boss)).toBe(true);
      for (let i = 1; i < m.waves.length; i++) {
        expect(m.waves[i]!.at).toBeGreaterThanOrEqual(m.waves[i - 1]!.at);
      }
      for (const w of m.waves) {
        for (const s of w.spawns) expect(content.enemies.has(s.enemy)).toBe(true);
      }
    }
  });

  it('biomes only scatter known props', () => {
    for (const b of content.biomes.values()) {
      for (const p of b.props) expect(content.props.has(p.prop)).toBe(true);
    }
  });

  it('the expanded world is distinct and fully staged', () => {
    // Four worlds, four visibly different grounds — no two look alike.
    const grounds = new Set([...content.biomes.values()].map((b) => b.palette.ground));
    expect(grounds.size).toBe(content.biomes.size);
    // Every biome past the home one is reachable through a mission.
    const staged = new Set([...content.missions.values()].map((m) => m.biome));
    for (const id of ['ice_ring', 'toxic_hive', 'void_sector']!) {
      expect(content.biomes.has(id)).toBe(true);
      expect(staged.has(id), `${id} staged`).toBe(true);
    }
  });

  it('weapon unlocks are one-time and reference known weapons', () => {
    for (const u of content.upgrades.values()) {
      if (u.kind === 'weapon') {
        expect(u.maxLevel).toBe(1);
        expect(u.weapon).toBeDefined();
        expect(content.weapons.has(u.weapon!)).toBe(true);
      }
    }
  });

  it('player guns each carry their own distinct alt-fire pattern', () => {
    const guns = [
      'vulcan',
      ...[...content.upgrades.values()]!.filter((u) => u.kind === 'weapon').map((u) => u.weapon!),
    ];
    const sigs = new Set<string>();
    for (const id of guns) {
      const alt = content.weapons.get(id)!.alt;
      expect(alt, `${id} alt`).toBeDefined();
      const sig = JSON.stringify(alt);
      expect(sigs.has(sig), `${id} alt pattern`).toBe(false);
      sigs.add(sig);
    }
  });

  it('tunes shield piercing and finite beam energy', () => {
    expect(content.weapons.get('lance')!.shieldPierce).toBe(4);
    expect(content.weapons.get('railgun')!.shieldPierce).toBe(12);
    expect(content.weapons.get('ray')).toMatchObject({
      shieldPierce: 4,
      energy: 100,
      energyDrain: 40,
      energyRegen: 25,
      cooldown: 2,
    });
    expect(content.drafts.get('pierce_rounds')!.per2).toBe(3);
  });

  it('gives selected enemies and bosses entity-level shield pools', () => {
    expect(content.enemies.get('warden')).toMatchObject({
      shield: 60,
      shieldRegen: 8,
      shieldRegenDelay: 3,
    });
    expect(content.enemies.get('bulwark')).toMatchObject({ shield: 90, shieldRegen: 10 });
    expect(content.enemies.get('centipede')).toMatchObject({ shield: 50, shieldRegen: 6 });
    expect(content.enemies.get('wasp')).toMatchObject({
      shield: 0,
      shieldRegen: 0,
      shieldRegenDelay: 3,
    });
    expect(content.bosses.get('iron_talon')).toMatchObject({ shield: 240, shieldRegen: 12 });
    expect(content.bosses.get('vesper_crown')).toMatchObject({ shield: 180, shieldRegen: 10 });
    expect(content.bosses.get('obsidian_pinnacle')).toMatchObject({
      shield: 320,
      shieldRegen: 14,
    });
  });

  it('defines stationary hangars with launch-capable destructible bays', () => {
    const hangar = content.enemies.get('hangar')!;
    expect(hangar.pattern).toMatchObject({ kind: 'spline' });
    expect(hangar.segments).toHaveLength(2);
    for (const segment of hangar.segments) {
      expect(segment).toMatchObject({ role: 'hangar', launchEnemy: 'wasp', launchCount: 3 });
    }
    expect(content.missions.get('cinder_run')!.waves.flatMap((wave) => wave.spawns)).toContainEqual(
      expect.objectContaining({ enemy: 'hangar' }),
    );
  });
});

describe('schema guards', () => {
  const minimalWeapon = {
    id: 'test_gun',
    name: 'Test',
    kind: 'bullet',
    damage: 1,
    fireRate: 1,
    speed: 10,
    color: '#ffffff',
  };

  it('fills weapon defaults', () => {
    const w = WeaponSchema.parse(minimalWeapon);
    expect(w.count).toBe(1);
    expect(w.spread).toBe(0);
    expect(w.pierce).toBe(false);
    expect(w.shieldPierce).toBe(0);
    expect(w.homing).toBe(0);
    expect(w.energy).toBe(0);
    expect(w.energyDrain).toBe(0);
    expect(w.energyRegen).toBe(0);
    expect(w.cooldown).toBe(0);
  });

  it('fills enemy and boss shield defaults', () => {
    const enemy = {
      id: 'test_enemy',
      name: 'Test',
      hull: 10,
      speed: 1,
      radius: 1,
      score: 1,
      credits: [0, 0],
      pattern: { kind: 'straight' },
      mesh: 'm',
      color: '#ffffff',
    };
    const boss = {
      id: 'test_boss',
      name: 'Test',
      hull: 10,
      radius: 1,
      mesh: 'm',
      color: '#ffffff',
      score: 1,
      credits: [0, 0],
      phases: [
        {
          at: 1,
          pattern: { kind: 'sine', amp: 1, freq: 1 },
          weapon: 'vulcan',
          fireRate: 1,
        },
      ],
    };
    expect(EnemySchema.parse(enemy)).toMatchObject({
      shield: 0,
      shieldRegen: 0,
      shieldRegenDelay: 3,
    });
    expect(BossSchema.parse(boss)).toMatchObject({
      shield: 0,
      shieldRegen: 0,
      shieldRegenDelay: 3,
    });
  });

  it('requires hangar launch targets without adding defaults to old segments', () => {
    const gun = SegmentSchema.parse({ role: 'gun', hull: 10, weapon: 'vulcan', fireRate: 1 });
    expect(gun).not.toHaveProperty('launchCount');
    expect(() => SegmentSchema.parse({ role: 'hangar', hull: 10 })).toThrow(/launchEnemy/);
  });

  it('rejects bad ids and colors', () => {
    expect(WeaponSchema.safeParse({ ...minimalWeapon, id: 'Not Valid' }).success).toBe(false);
    expect(WeaponSchema.safeParse({ ...minimalWeapon, color: 'red' }).success).toBe(false);
    expect(WeaponSchema.safeParse({ ...minimalWeapon, damage: 0 }).success).toBe(false);
  });

  it('rejects stat upgrades missing stat/per and weapon upgrades missing weapon', () => {
    const base = { id: 'u', name: 'U', desc: 'd', baseCost: 10 };
    expect(UpgradeSchema.safeParse({ ...base, kind: 'stat' }).success).toBe(false);
    expect(UpgradeSchema.safeParse({ ...base, kind: 'weapon' }).success).toBe(false);
    expect(UpgradeSchema.safeParse({ ...base, kind: 'stat', stat: 'hull', per: 1 }).success).toBe(
      true,
    );
    expect(UpgradeSchema.safeParse({ ...base, kind: 'weapon', weapon: 'vulcan' }).success).toBe(
      true,
    );
  });

  it('bounds boss phase thresholds and requires at least one phase', () => {
    const phase = {
      pattern: { kind: 'sine', amp: 1, freq: 1 },
      weapon: 'vulcan',
      fireRate: 1,
    };
    const boss = {
      id: 'b',
      name: 'B',
      hull: 10,
      radius: 1,
      mesh: 'm',
      color: '#ffffff',
      score: 1,
      credits: [0, 0],
    };
    expect(BossSchema.safeParse({ ...boss, phases: [] }).success).toBe(false);
    expect(BossSchema.safeParse({ ...boss, phases: [{ ...phase, at: 1.5 }] }).success).toBe(false);
    // Ordering (first phase at=1, descending) is enforced by the registry,
    // which throws at import — pinned by the registry test above.
    expect(
      BossSchema.safeParse({ ...boss, phases: [{ ...phase, pattern: { kind: 'straight' } }] })
        .success,
    ).toBe(false);
  });

  it('validates hangar loadouts and challenge modifiers', () => {
    const loadout = { id: 'kit', name: 'Kit', desc: 'A test kit', hullBonus: 10 };
    expect(LoadoutSchema.parse(loadout).hullBonus).toBe(10);
    expect(LoadoutSchema.safeParse({ ...loadout, id: 'Not Valid' }).success).toBe(false);
    expect(LoadoutSchema.safeParse({ ...loadout, hullBonus: -1 }).success).toBe(false);

    const challenge = { id: 'mode', name: 'Mode', desc: 'A test mode', enemyHp: 1, score: 1 };
    expect(ChallengeSchema.parse(challenge).score).toBe(1);
    expect(ChallengeSchema.safeParse({ ...challenge, enemyHp: 0 }).success).toBe(false);
  });

  it('defaults cover to blocking bullets and allows explicit non-blocking cover', () => {
    const prop = {
      id: 'cover',
      name: 'Cover',
      hull: 10,
      radius: 1,
      mesh: 'rock',
      color: '#ffffff',
    };
    expect(PropSchema.parse(prop).blocksBullets).toBe(true);
    expect(PropSchema.parse({ ...prop, blocksBullets: false }).blocksBullets).toBe(false);
  });
});
