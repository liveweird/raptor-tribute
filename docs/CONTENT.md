# Content — adding biomes, ships, weapons, enemies and bosses

For the full numeric reference (every weapon, draft and power-up), see [REFERENCE.md](./REFERENCE.md).

All game content is **data**. Every entry lives in `src/content/data/`,
is parsed by a Zod schema in `src/content/schemas.ts`, and is
cross-referenced at load time by `src/content/registry.ts`. A bad entry
throws immediately — in dev, in tests, and in CI — instead of exploding
mid-flight. The contract tests in `tests/content.test.ts` pin the
invariants below; run `npm test` after adding anything.

Rules of thumb:

- **ids** are lowercase `snake_case`, unique per registry.
- **colors** are `#rrggbb`.
- **Order matters** for title-screen selectors (`allDifficulties`,
  `allShips`, `allChallenges`, `allPowerUps`).
- **`mesh` is a stringly-typed key** into `buildActorVisual()` in
  `src/render/ships.ts`. There is no compile-time check: a typo renders
  as a fallback prism, not an error. Known keys: `interceptor`,
  `striker`, `gunship`, `drone`, `fighter`, `turret`, `mech`, `robot`,
  `hangar`, `carrier`, `queen`, `obelisk`, `rock`, `crate`, `pillar`,
  plus pickup keys (`credit`, `repair`, `shield`, `speed`, `xp`,
  `powerup_*`, `weapon`). A new key needs a matching `case` there.

## Weapons — `src/content/data/weapons.ts`

One table for player _and_ enemy guns; enemies just reference a weapon id.
Non-beam weapons need `fireRate` and `speed`; beams need `energy*`
fields (0 = unlimited). Key fields:

- `kind`: `bullet` | `laser` | `missile` | `beam`
- `family`: the visible weapon class. For example, guided missiles and timed
  bombs can share a projectile transport while using different silhouettes
  and trigger rules.
- `behavior` selects special flight or collision rules such as `mine`,
  `bomb`, `wave`, `shockwave`, or `bounce`. The handlers live in
  `sim/bullets.ts`, `sim/collision.ts`, and `sim/weapons.ts`.
- `hp`: projectile hit points against opposing fire. Physical ordnance has
  positive HP. Energy ammunition uses `0` and cannot be shot down. Cannon
  loads can use either rule.
- `pierce`: passes through every target (`pierceLeft: Infinity`);
  distinct from `shieldPierce`, a flat damage amount that bypasses
  enemy/boss shields
- `alt`: the alternate-fire pattern. All ship primaries have a `label` and
  `desc` for the hangar briefing. A projectile retains the mode it was
  fired in, including after the pilot releases the control.
- `shieldBypass` passes through ordinary shield pools. `shieldDamageMult`
  and `hullDamageMult` independently scale the damage spent on those pools
  and on exposed hull. Both default to one.
- `impactBlast` defines a secondary splash after an accepted direct hit.
  `split` spawns a bounded fan or ring of child projectiles when a bomb
  detonates. Split children cannot themselves carry a split payload.
- `ricochetHits` caps redirects to unhit enemies within `ricochetRange`.
  The `bounce` behavior separately reflects rounds at the sides of the field.

To sell a weapon in the shop, add an `Upgrade` of `kind: 'weapon'`
in `upgrades.ts` referencing it. Buying unlocks it; it enters play as
a field drop, never auto-equipped. A telegraphed enemy beam uses the enemy's
`laser` timing config so it fires through the corridor handler. Ordinary
volleys spawn projectiles only.

## Ships — `src/content/data/ships.ts`

`hull`, `speed`, `radius` (the dodge-critical hitbox), `mesh`, and
`defaultWeapons` (ids from the weapon registry). Ships appear in the
hangar selector automatically, in array order.

## Enemies — `src/content/data/enemies.ts`

`pattern` is one parametric movement (see `MovePatternSchema`):
`straight`, `sine`, `orbit`, `charge`, `spline`, `zigzag`, `figure8`.
Guns use `weapon` + `fireRate` (+ optional `burst`, `aimed`).
`segments` builds a multi-segment mob: each piece has a `role`
(`gun` | `fuel` | `engine` | `radar` | `hangar`) whose destruction
bites differently; the mob dies only when every piece is gone.
`shield` / `shieldRegen` / `shieldRegenDelay` give an entity-level
pool shared across segments. `armor` grants a spawn window where hits
ricochet for no damage. `drops` use kinds `credit`, `repair`,
`shield`, `xp`, `speed`, `powerup` (the last requires `powerUp`).

Pincer Fighters use a two-body `line` entry. Both wings start at the same
depth and keep their fixed pair size at every difficulty. Shield projection,
pincer dives, and debris towing are handled by `sim/encounter-enemies.ts`.

## Bosses — `src/content/data/bosses.ts`

`phases` run in descending HP fraction: the **first phase must start at
`at: 1`**, later thresholds must strictly descend (the registry checks
both). Phase patterns are restricted to `sine` and `spline`. Each phase
has its own `weapon`, `fireRate`, `burst`, `aimed`, and optional
radial `ring` count. Phases transition with a brief armor window and
hit-stop.

`modules` attaches destructible hardpoints from `data/boss-modules.ts` at
fixed XZ offsets from the core. Hardpoints use the ordinary enemy damage
and weapon systems, inherit entrance and transition armor, and stop firing
when destroyed. The core stays responsible for bounty and mission completion.

## Biomes — `src/content/data/biomes.ts`

Owns the palette, `scrollSpeed`, scenery (`decorKind`: `rock` |
`dune` | `crystal` | `wreck` | `tree`), the destructible-cover mix
(`props`: prop ID and density per unit of field depth), optional
deep-space backdrop, and generative music (`bpm`, MIDI `root`).

## Cover — `src/content/data/props.ts`

Iron asteroids, silicate shards, and fractured planetesimals use distinct
meshes, collision radii, hull strengths, and ram damage. `drift.speed`
multiplies the baseline downward speed. `drift.sway` sets the lateral
amplitude in world units. The director seeds and replenishes each prop
by its own biome density and keeps drifting colliders separate.

## Missions — `src/content/data/missions.ts`

A `biome` + a `boss` + time-ascending `waves`, each spawning
`{ enemy, count, formation }` (`line` | `vee` | `random`). Runs cycle
through missions and scale up by sector.

`bossDurability` scales the boss's hull, shields, and shield regeneration
for one mission. It defaults to 1.

## Upgrades and drafts

- **Shop upgrades** (`upgrades.ts`): `kind: 'stat'` with `stat` +
  `per` (`hull`, `speed`, `fireRate`, `damage`), or `kind: 'weapon'`
  with a `weapon` id (one-time unlock).
- **Drafts** (`drafts.ts`): tiered in-run picks, `per` per tier and
  optional `per2` (shield regen, shield piercing, poison DPS).
  `computeStats` in `sim/economy.ts` is the only place these become
  player stats — a new draft `stat` needs a case there.

## Changing simulation rules, not just data

Tuning numbers in a data file affects only current rules. Changing
_behavior_ (collision, damage, movement, hashing) must bump
`SIM_RULES_VERSION` in `src/sim/world.ts`; the bump drops the
previous ruleset, so older replay traces are rejected.
See `tests/replay-compatibility.test.ts`.
