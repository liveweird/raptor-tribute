# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/), versions follow [SemVer](https://semver.org/).
Releases are tagged in git and on GitHub.

## [Unreleased]

## [1.4.0] - 2026-12-26

### Added

- Aegis Array closes Ring Run with two destructible laser emitters. Cinder
  Forge closes Ember Stride with independent Cluster and Firework bomb bays.
- Shield Tenders protect nearby escorts, Pincer Fighters telegraph mirrored
  dives, and Debris Tugs pull live rocks into the flight path.
- Eight new spacecraft and hardpoint models, including visible shield links,
  tractor tethers, and Pincer warning lanes.

### Changed

- Ring Run and Ember Stride have new wave lineups with final waves scheduled
  at 81 and 84 seconds. Smaller encounters introduce the new enemies before
  they combine with heavier formations.
- Simulation rules advanced to 15. Earlier replay traces are incompatible.

## [1.3.0] - 2026-12-26

### Added

- Weapon classes have distinct motion, silhouettes, range, and interception
  rules. The content reference includes authored enemy usage across all nine
  missions.
- The Flare Bomber fires a split Firework Bomb. The Rail Sentry warns the
  player before firing a rare shield-bypassing slug.
- Rocket Salvo splashes nearby enemies on impact. Ricochet Laser can redirect
  between enemies after a hit.

### Changed

- Physical missiles and rail slugs can be shot down. Energy ordnance survives
  interception, and beam corridors can clear physical projectiles.
- Railguns bypass ordinary shield pools. Prism and Targeting lasers drain
  shields more efficiently and deal less damage to bare hulls.

### Fixed

- Cluster Bomblets get time to separate before contact can detonate them.
- Tidal Wave's collision band follows its curved front.
- Simulation rules advanced to 14. Earlier replay traces are incompatible.

## [1.2.0] - 2026-12-26

### Added

- Every primary weapon has a named alternate-fire mode shown in the hangar.
  Shredder Burst punches through targets, Wide Cut sweeps a broader lane,
  Wide Fuse covers more space with mines, Flashover spreads ignition, and
  Double Rack launches a bigger guided salvo.

### Fixed

- An active burn keeps dealing damage when another rocket refreshes it.
- Alternate fire now spends exactly three seconds of charge and refills after
  five seconds of cooldown at the fixed simulation rate.
- Mine and blast effects show their actual damage radius.
- Simulation rules advanced to 13. Earlier replay traces are incompatible.

## [1.1.1] - 2026-12-26

### Fixed

- The title menu shows a distant orbital base above a planet.
- Debris materials match each environment while keeping the three rock shapes distinct.

## [1.1.0] - 2026-12-26

### Added

- Orbital flight-deck menu with portraits of all five flyable hulls, visible
  ship stats and abilities, and clickable sortie setup. Keyboard and gamepad
  controls cover launch, local setup, accessibility, and opening the online lobby.
- Eight detailed environments with galaxy, nebula, orbital, and planetary
  surface artwork. Separate parallax star layers move over the space plates.
- Silicate shards and fractured planetesimals join iron asteroids as destructible
  cover. Size, durability, drift, and tumble differ across the three shapes.
- Larger drops with pickup markers and equipment names, plus steady status
  markers for timed buffs and debuffs.

### Fixed

- Retreating strafers clear the mission once their attack pass ends. Enemy fire
  starts inside the playfield, and charging kamikazes stay visible.
- Bosses enter and change phases along continuous paths, give players a fresh
  windup before firing, and pay their bounty directly on victory.
- Shockwaves show their hazardous rim, boss hitboxes fit the hulls more closely,
  and narrow viewports keep the playable area in view.
- Drafts suit the wing's weapons, beam damage responds to fire-rate boosts, and
  Prism Lance cuts for its full duration. Shield capacity and overcharge follow
  a consistent rule.
- Both pilots can fund refits. The guest HUD follows the guest's ship, and beam
  charge and timed effects are visible during play.

### Changed

- Missiles and rockets have solid bodies and exhaust. Lasers use narrow light
  streaks or sustained beams, and the railgun fires a visible kinetic slug.
- Weapon-specific muzzle effects, layered explosions, and distinct power-up
  cues. Reduced flashes attenuates bursts, lights, and actor hit flashes.
- Retuned the Cinder Run and Verdant Sweep wave schedules. Cinder Run has less
  cover crowding and a lower-durability Iron Talon for the opening boss fight.
  Surface rivers now scroll as single channels with the surrounding scenery.
- Simulation rules advanced to 12. Earlier replay traces are incompatible.

## [1.0.0] - 2026-12-26

### Added

- A new set of 35 low-poly models for ships, enemies, bosses, props, and
  pickups, with distinct silhouettes, faction accents, and top-facing
  pickup symbols. `npm run export:assets` exports Blender-editable GLBs
  from the model sources. The game falls back to its procedural models
  when a GLB is unavailable. See `docs/ASSETS.md` for the workflow.

## [0.52.0] - 2026-12-24

### Added

- Planet-surface level backgrounds: four surface biomes (Verdant
  World, Ember World, Acid Moor, Frost World) with cratered ground,
  a winding river (water/lava/plasma/cyan), multi-colour tree
  forests and tinted clouds, plus four missions on them.
- Enemy weapons: enemy flak airburst shells, bouncing energy orbs,
  rotating pinwheel spirals, expanding shockwave rings, and
  telegraphed sniper lasers (warning line, then a deadly corridor).
- Enemy taxonomy: popcorn fighters, kamikaze interceptors (flash
  telegraph), mine haulers, strafers, directional front-shield
  cruisers, turret barges, repair drones with green tethers,
  carrier spawners, and the dreadnought mid-boss gunship.
- Eight new power-ups, all firing on pickup: regenerating energy
  shield, phase dash, EMP pulse, magnet field, repair nanobots,
  Hyper-Core berserk, bounty multiplier, scrap-to-shield converter.
- Ability status HUD bar (READY / ACTIVE / COOLING), combo decay
  bar, cloak hull fade, thin glowing laser streaks and bomb-casing
  mines; bomber's power key is now a cluster bomb, Hornet Mines
  trail behind the ship, and the allrounder flies the vulcan
  cannon. `docs/REFERENCE.md` lists every weapon, draft, shop
  upgrade and power-up.

### Removed

- Hangar loadouts (standard/scavenger/ironhide): ships now carry
  distinct primaries and abilities.

## [0.51.0] - 2026-12-23

### Added

- Five distinct ships replace the Hornet/Talon/Bastion stat
  variants, each with its own procedural model, primary weapon
  and innate ability on the power key: **allrounder** (Venom
  Cannon energy rounds; temporary shield), **engineering**
  (Mining Laser beam that chews through debris; passive — ramming
  props never damages the ship), **bomber** (decelerating mines;
  timed bomb launched up-field), **interceptor** (incinerating
  rockets that leave a burn; cloak that holds aimed fire and
  breaks missile lock), and **prototype** (short-range seeker
  missiles; freeze that stops nearby enemies shooting and
  maneuvering).
- Ship abilities (`abilityCd` per seat, reset between missions)
  and weapon fields for incinerator burn (`burnDps` /
  `burnDuration`) and seeker acquisition range (`homingRange`).
  Frozen enemies now stop firing as well as maneuvering.

### Changed

- Power-ups fire on pickup instead of being carried as charges
  and loosed with the power key; Space now triggers the ship
  ability. The HUD charge pips are gone. Saved hangars naming a
  retired hull fall back to the allrounder.

## [0.50.0] - 2026-12-23

### Changed

- ESLint now uses `typescript-eslint` `strict-type-checked`
  (typed rules via `projectService`, TypeScript files only),
  replacing the untyped `strict` preset. The 243 initial errors
  were fixed: 121 auto-fixable assertions, `validateReplayTrace`
  rewritten as an `unknown` type guard over untrusted JSON, Zod 4
  `refine` options migrated from `message` to `error`, unbound
  event callbacks wrapped, and legacy beam-record `??=` guards
  dropped (current-only traces always carry them). Numbers and
  booleans are allowed in template literals; unsafe/unbound
  rules are relaxed only in tests, where `vi.fn()` mocks and
  JSON round-trips are idiomatic. Lint reports 0 errors; the
  complexity/size rules remain warnings.

## [0.49.0] - 2026-12-23

### Added

- Game-level online co-op tests (`tests/game-online.test.ts`, 9
  tests): two linked `Game` instances over fake relay sessions
  exercise host-arbitrated pause, draft, buy, continue and retry,
  lockstep blocking until the peer input arrives, and hash-desync
  teardown. `Game` gains a `GameDeps` session-factory seam and the
  render/audio layers are mocked under jsdom; `game.ts` coverage
  rises from 0% to ~50%.

## [0.48.0] - 2026-12-23

### Changed

- Legacy-replay sunset: only `SIM_RULES_VERSION` 10 is implemented
  and replayable. All `rulesVersion` guards, the per-version
  constants, the legacy summary hash, and the journal-less v2
  `fallbackOrder` retry are removed; traces from superseded rules
  versions, v1 traces, and journal-less traces are rejected instead
  of mis-replayed. Behavior at rules 10 is unchanged (net −800
  lines). `docs/DETERMINISM.md` rule 4 now states that a version
  bump drops the previous ruleset.

## [0.47.9] - 2026-12-23

### Fixed

- `interceptShots()` perf budget raised from 1 ms to 5 ms: shared
  CI runners measure ~11× slower than local hardware (1.4 ms vs
  0.13 ms baseline), so the old budget flaked since its introduction
  in v0.47.6. The 5 ms budget still catches ~4× algorithmic
  regressions.

## [0.47.8] - 2026-12-23

### Changed

- Replay draft handling consolidated: the legacy (v1) and
  journal-less v2 paths now share one `applyNextDraftPick` helper
  for the roll → apply → reroll loop, differing only in time
  validation. The ordered event-journal path is unchanged. Pure
  refactor — all replay compatibility tests pass; no rules-version
  bump.

## [0.47.7] - 2026-12-23

### Added

- `docs/RELEASE.md`: the release routine (gates, fetch, code + docs
  commits, version bump, push/tag/rebuild/GitHub release) and who
  cuts releases.

## [0.47.6] - 2026-12-23

### Added

- Perf regression guard in `tests/perf.test.ts`: `collide()` and
  `interceptShots()` are timed against a dense field (32 enemies,
  128+128 bullets, fresh world per run) with budgets of 2 ms and
  1 ms — ~40× / ~8× above local baselines, so they catch algorithmic
  blowups without flaking on slow CI runners. Both run inside the
  existing `test:coverage` gate.

## [0.47.5] - 2026-12-23

### Changed

- ESLint upgraded from `recommended` to `strict`, with
  `complexity` (20), `max-lines` (500), and `max-params` (6) as
  warnings for visibility. `strict-type-checked` was evaluated
  (312 errors, mostly mechanical) and deferred — tracked in
  BACKLOG with the measured breakdown.

## [0.47.4] - 2026-12-23

### Changed

- Production bundle code-split: three.js now ships as its own
  `three-*.js` chunk (574 kB, 141 kB gzip) instead of being fused
  into the 832 kB entry bundle (now 258 kB, 75 kB gzip), so the
  rarely-changing engine can be cached independently of app code.
  `chunkSizeWarningLimit` is raised to 1000 kB for the vendor chunk
  — its size is three.js itself, not bloat.

## [0.47.3] - 2026-12-23

### Changed

- Deployment hardening: nginx now sends a strict
  Content-Security-Policy (the base page style moved to `src/base.css`
  so no inline styles are needed), `X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options`, and `Permissions-Policy`;
  `server_tokens` is off and request bodies are capped at 1 MiB.
  The `/ws` proxy read/send timeouts rise from 60 s to 3600 s — the
  relay's 30 s heartbeat enforces liveness itself.
- The relay gains a per-socket token-bucket rate limit (120 msg/s
  refill, 240 burst; floods get `RATE_LIMITED`) and a 1000-client
  cap (new connections close with 1013). Both limits are injectable
  for tests, with coverage in `tests/relay.test.mjs`.

## [0.47.2] - 2026-12-23

### Fixed

- Replay traces recorded at rules versions 8 (shooter attribution)
  and 9 (segment-aware AoE) were rejected by the replay validator:
  both versions were missing from its `supportedRules` set, despite
  the documented policy that every released ruleset stays replayable.
  The "round-trips every released simulation rules version" test now
  covers 8 and 9 as well.

### Added

- `docs/DETERMINISM.md`: architecture note and ADR for the
  fixed-timestep determinism policy and the `SIM_RULES_VERSION`
  bump/preserve rules.

## [0.47.1] - 2026-12-23

### Changed

- `src/sim/combat.ts` (1276 lines) split by responsibility:
  `bullets.ts` (lifecycle, interception, compaction), `damage.ts`
  (direct hits, kills, segments, props, boss), `detonations.ts`
  (shared AoE resolver, mines, flak, projectile bombs, vulcan and
  cryo hit effects), `loot.ts` (drop tables, weapon drops, pickup
  magnetism), and `collision.ts`, where `collide()` now routes to
  per-behavior handlers (mine, orbit, bomb, flak, standard,
  enemy-bullet, contact). Pure reorganization: same tests, same
  assertions, same coverage floors.

## [0.47.0] - 2026-12-23

### Changed

- `Game` (984 lines) split into focused modules: `persistence.ts`
  (localStorage concerns, 10 tests), `hashTracker.ts` (online desync
  detection, 5 tests), `onlineController.ts` (relay session, lockstep,
  arbitration, 16 tests), and `shopDraft.ts` (shop/draft application
  plus the online-action legality matrix, 12 tests). `game.ts` is now
  804 lines and stays the loop/presentation shell; no behavior change.
- Enabled `noUncheckedIndexedAccess` (620 errors at the start) and
  `exactOptionalPropertyTypes` (9 errors) in `tsconfig.json`. Indexed
  accesses now carry explicit guards or assertions where bounds are
  loop-guaranteed, and optional fields that receive explicit
  `undefined` declare `| undefined`. Type-only change: the canonical
  hash already drops `undefined` values, so replay verification is
  unaffected.

## [0.46.3] - 2026-12-23

### Changed

- Supply-chain pinning: GitHub Actions are pinned by commit SHA
  (checkout/setup-node v4), the `check` job now caches `npm ci`
  via setup-node, and all Docker base images (`node:26-slim`,
  `nginx:alpine`) are pinned by digest.

## [0.46.2] - 2026-12-23

### Changed

- `tests/sim.test.ts` (2301 lines, 124 tests) split into nine
  feature suites (`sim-smoke`, `sim-weapons`, `sim-powerups`,
  `sim-drafts`, `sim-cover`, `sim-aoe`, `sim-projectiles`,
  `sim-modes`, `sim-coop`) sharing one `tests/helpers.ts`. Pure
  reorganization: same tests, same assertions, same coverage.

## [0.46.1] - 2026-12-23

### Added

- `docs/RELAY.md`: the online co-op wire protocol — room lifecycle,
  relay envelopes and error codes, `start`/`input`/`action`/`hash`
  payloads, and host arbitration — previously only in
  `server/relay.mjs` and `src/game/online.ts`.

## [0.46.0] - 2026-12-23

### Changed

- UI and audio now have test coverage: jsdom tests for HUD, shop,
  screens, online lobby, and button-key handling; pure sequencer
  helpers extracted from `AudioEngine` (chord/arp/bass/hat shapes,
  step timing) plus pre-unlock no-op safety. Coverage floors raised
  (global 65/60/70/66; new `src/ui` floor 85/65/85/85). Audio's
  WebAudio paths remain smoke-test-only.

## [0.45.3] - 2026-12-23

### Changed

- Enemy/boss firing and boss movement deduplicated: boss phases now
  move through a shared `moveBoss` in `movement.ts` (entry glide,
  spline sampling, sine weave), and enemy bodies, segment guns, and
  bosses all fire through shared `fireAimedVolley`/`stepBurst`
  helpers. Pure refactor: no behavior or rules-version change.

## [0.45.2] - 2026-12-22

### Changed

- The four AoE blast loops (mine, flak, projectile bomb, Explosive
  Rounds) now share one `detonateBlast` helper parameterized by side,
  hit-event anchor, positive-only reporting, boss scope, and segment
  handling. Pure refactor: no behavior or rules-version change, and
  all replay rulesets 0–10 still verify.

## [0.45.1] - 2026-12-22

### Changed

- Co-op weapon drops now exclude only weapons every living seat
  already carries, instead of filtering against the first living
  seat. Solo play is unchanged. Simulation rules version 10; rules
  0–9 keep the first-seat filter and remain replayable.
- Relay robustness is now tested: dead-peer heartbeat termination
  (with seat reuse), ponging-peer survival, the room limit and its
  freeing on host leave, oversized-payload disconnects, malformed
  floods, and out-of-state actions. Room/heartbeat/payload limits
  are injectable in `createRelayServer` for tests; production
  defaults are unchanged.

## [0.45.0] - 2026-12-22

### Added

- Accessibility toggles on the title screen: screen shake (`H`) and
  reduced flashes (`F`), persisted in localStorage like hangar prefs.
  Shake off stops trauma from accumulating; reduced flashes dim
  point-light flashes to a quarter and shockwave rings to just over a
  third.

## [0.44.4] - 2026-12-22

### Changed

- Removed dead exports (`randRange`, `getWeapon`, `patternOf`) and
  orphaned imports. Added a release-process guard (`npm run
version:check`, run in CI with full history) that fails when
  `package.json`, the latest CHANGELOG heading, and the latest git
  tag disagree.

## [0.44.3] - 2026-12-22

### Fixed

- `InputManager` hardening: unknown seat ids read neutral instead of
  silently driving P1's bindings; `digit()` is consume-once and accepts
  numpad digits (title difficulty and shop/draft hotkeys); `onBlur`
  clears pending key/pad edges and snapshots pad buttons so nothing
  sticks or re-fires on refocus. Keyboard paths now have test coverage
  (keydown/keyup, consume-once, co-op binding swap, blur).

## [0.44.2] - 2026-12-22

### Fixed

- Online lockstep can no longer stall forever or grow without bound:
  `LockstepInputs` caps buffered remote inputs and outstanding sends at
  64 steps (earliest steps win), `Game` stops banking more than one
  frame of steps while waiting, and a peer that stops answering for
  10 seconds ends the run with a "PEER UNRESPONSIVE" notice instead of
  hanging the field.

## [0.44.1] - 2026-12-22

### Changed

- Ram damage is data-driven: `PropSchema` carries `ramDamage` (rock:
  25, other props default to 0), replacing the hardcoded `id === 'rock'`
  check and `ROCK_DAMAGE` constant. No behavior change; no rules bump.
- Content guardrails: every mesh key in the registries (plus pickup
  kinds) is tested to render a real model, not the fallback prism;
  enemy/segment/boss guns may not be `kind: 'beam'`; `credits` ranges
  must run min to max; shield/pierce/poison drafts require `per2`.
  `movePatterned` and `computeStats` now fail the build on an unhandled
  pattern/stat instead of silently doing nothing.

## [0.44.0] - 2026-12-22

### Fixed

- Piercing rounds now damage the boss once per round instead of once per
  tick while overlapping its hitbox; finite pierce charges are spent on
  boss hits as they are on enemy hits.
- Hit effects (poison, freeze, cryo) now use the firing seat's draft
  stats in co-op instead of the first living seat's. Player bullets
  record their shooter under simulation rules version 8; earlier
  traces keep the first-living-seat behavior and remain replayable.
- Mines and flak shells now arm and detonate on the living segment
  nearest the blast (rules 9+), instead of testing only the mob's
  head and hitting its first living segment. Explosive Rounds blasts
  also damage the boss, like every other AoE; props stay excluded.
  Rules 0–8 keep the head-only behavior and remain replayable.

### Changed

- Coverage floors raised (global 55–56%, stricter per-directory floors
  for `sim/`, `content/` and `core/`); ESLint now errors on `any` in
  `src/` and enforces the `sim/`/`content/`/`core/` purity boundary;
  CI runs `npm audit`.
- Docs: added `docs/CONTENT.md`; corrected README controls and quality
  gates; ROADMAP now records shipped milestones; `package.json`
  version synced to v0.44.0.

## [0.43.0] - 2026-12-22

### Changed

- Reworked the HUD, title and online lobby, refit shop, and draft screens into
  a responsive cockpit-style interface with clearer hierarchy, typography,
  spacing, and keyboard focus states.
- Added pointer and keyboard activation for shop and draft cards while
  preserving existing shortcuts, online actions, simulation, and replay behavior.

### Fixed

- Kept focused online lobby controls and pause transitions from interfering
  with room launch and shop actions.
- Prevented boss and weapon HUD panels from overlapping at narrow widths.

## [0.42.0] - 2026-12-22

### Added

- Added Timed Bomb Missiles, a shop-unlockable slow, straight-flying projectile
  with a destructible body and a fixed fuse. Timer expiry, target contact, and
  opposing-fire interception share the same owner-aware full blast.
- Added simulation rules version 7 for projectile bombs while preserving
  released replay rules 0–6. The instant-use Concussion Bomb is unchanged.

## [0.41.0] - 2026-12-22

### Changed

- Rockets now render as solid, velocity-aligned missile bodies with short
  fading trails for both player and enemy fire. Simulation and replay state
  are unchanged.

## [0.40.0] - 2026-12-22

### Added

- Added Reactive Armor, a three-tier roguelite draft that reduces incoming
  damage by 10% per tier before shield absorption.
- Preserved legacy replay behavior and draft rolls for rules versions 0–5;
  Reactive Armor uses simulation rules version 6.

## [0.39.0] - 2026-12-22

### Changed

- Cryo Rounds now slow boss movement and firing instead of stopping them;
  normal mobs retain their movement freeze.
- Preserved replay behavior for rules versions 0–4; boss Cryo slowing uses
  simulation rules version 5.

## [0.38.0] - 2026-12-22

### Fixed

- Wrapped online co-op game messages in the relay envelope required by the
  self-hosted WebSocket relay while keeping room creation and joining unchanged.

## [0.37.0] - 2026-12-22

### Changed

- Replaced flat planet and nebula disks with deterministic, camera-facing
  procedural textures, shaded planetary bodies, rings, and atmospheric haze.
  The presentation remains separate from simulation state and replay behavior.

## [0.36.0] - 2026-12-22

### Added

- Added self-hosted online two-player co-op with room-code joining, a host/guest
  lobby, deterministic lockstep inputs, shared session commands, and disconnect
  or desynchronization handling.
- Added the Docker Compose relay service and same-origin WebSocket proxying for
  production nginx and the Vite development server.

## [0.35.0] - 2026-12-21

### Fixed

- Applied Vulcan poison and explosive kill effects to segmented enemies in
  the corrected simulation rules.
- Applied player damage multipliers to equipped beams and the Prism Lance
  power-up beam.
- Preserved replay behavior for rules versions 0–3; corrected behavior uses
  simulation rules version 4.

## [0.34.0] - 2026-12-21

### Changed

- Tuned player and drone missiles as energy rounds with reduced homing,
  while keeping rockets and enemy Stingers shoot-downable.
- Tightened rocket spread and shortened its range; homing now uses forward
  acquisition and difficulty scaling only affects enemy missiles in the new
  ruleset.
- Energy rounds pass through one another without misleading deflection
  effects.

### Fixed

- Preserved replay behavior for rules versions 0–2 with legacy weapon stats,
  homing, and interception behavior; tuned behavior uses rules version 3.

## [0.33.1] - 2026-12-21

### Fixed

- Preserved the exported `worldHash` boolean compatibility arguments alongside
  numeric replay rules versions.
- Culled dead enemies before hangar launch capacity accounting so direct
  launch passes cannot temporarily exceed the on-screen enemy cap.

## [0.33.0] - 2026-12-21

### Added

- Added destroyable Bastion Hangar segments that dock in the mission field
  and launch deterministic wasp fighter waves when destroyed.
- Added mutation-safe, on-screen-capped launch handling and preserved legacy
  replay behavior with simulation rules version 2.

## [0.32.0] - 2026-12-21

### Added

- Added per-seat Prism Laser energy drain, recharge, and lockout, plus
  shield piercing for the Lance, Prism Laser, and Railgun and tiered
  Piercing Rounds drafts.
- Added rechargeable enemy and boss shield pools, shared across segmented
  enemies, with blue translucent shield and immunity bubbles and impact VFX.

### Fixed

- Preserved legacy v1 and v2 replay behavior with explicit simulation rules
  versions and compatibility hashing for traces without the new fields.

## [0.31.1] - 2026-12-21

### Fixed

- Allocated a free Chrome debugging port for smoke runs and allowed more
  startup time, avoiding intermittent hosted-runner target discovery failures.

## [0.31.0] - 2026-12-21

### Added

- Added deterministic starfields, nebula haze, and ringed planets to every
  biome with biome-specific palettes and parallax.

## [0.30.0] - 2026-12-21

### Added

- Expanded every hangar and enemy spacecraft with reusable layered armor,
  canopy frames, wingtip weapons, and detailed engine nacelles.

## [0.29.0] - 2026-12-21

### Fixed

- Corrected the primary HUD wallet selector so co-op seat two no longer
  overwrites the visible player-one credits.

### Added

- Gave each power-up a unique HUD abbreviation and pickup silhouette while
  retaining the generic canister as a fallback.

## [0.28.1] - 2026-12-21

### Fixed

- Made the headless smoke run deterministic: it now uses a shared synthetic
  clock and explicit CDP frame pumping, disables background throttling, and
  handles retries and chained draft picks.
- Replay v2 traces now order spawn/draft events at the same simulation time
  and reject unconsumed events, missing inputs, and steps after termination.
- Terminal hit-stop decays in wall-clock time and is cleared on retry; armed
  flak airbursts on its final lifetime tick, and cover intercepts fire from
  both sides before ships or structures.

## [0.28.0] - 2026-12-20

### Fixed

- Replay traces capture complete launch/run state and exact canonical
  simulation hashes, including fixed-step hit-stop and combo state. New v2
  traces record frame-scoped draft checkpoints; legacy v1 timing remains
  supported.
- Drafts with no remaining upgrades no longer leave replay pending, terminal
  steps do not roll drafts, and boss phases use the new phase's movement and
  weapon on the transition tick.
- Destructible cover honors `blocksBullets` for player and enemy fire, mines,
  drones and flak; enemy cover intercepts before player hits, and piercing
  rounds record prop hits instead of damaging the same cover repeatedly.
- Player views use the selected ship mesh, and enemy projectiles use their
  weapon's presentation behavior.

### Added

- Coverage thresholds and a CI coverage gate, plus deterministic smoke
  gameplay-progress checks.
- Content validation for boss movement patterns, props, hangar loadouts and
  challenge modifiers.

## [0.27.0] - 2026-12-20

### Added

- Meta progression — the hangar:
  - **Ship choice** — three flyable hulls now: the HT-3 "Hornet" Striker
    (fast, fragile), the RT-7 "Talon" Interceptor and the BS-9 "Bastion"
    Gunship (slow, armored). Cycle with **V** on the title; the pick is
    remembered between sessions.
  - **Starting loadouts** — Standard, Scavenger (+250 credits) and
    Ironhide (+30 hull). Cycle with **B**; also remembered.
  - **Challenge modes** — cycle with **X**: Standard, Iron Wing (enemies
    +30% hull, kills pay ×1.5) and Bounty Run (tougher hulls, double
    pay). The game-over screen shows the challenge flown; the replay
    trace carries it too.

## [0.26.0] - 2026-12-20

### Added

- Local 2-player co-op: press **C** on the title to arm seat two. P1
  keeps WASD, P2 takes the arrows plus numpad (or ,/./;) — or a second
  gamepad on pad 1. Shared fixed camera, spawn protection and the draft
  flow carry over untouched.
- Friendly fire is off: fuel blasts still light up in co-op, but they
  never scorch a seat.
- Split credit wallets: each seat keeps what it collects; the shop is
  operated (and paid) by seat one, and the HUD shows both hulls and both
  wallets. Wallets ride along in the replay trace.

## [0.25.0] - 2026-12-20

### Added

- Difficulty memory: the title screen now remembers the difficulty chosen
  in the last session (localStorage) and re-highlights it on boot, and the
  game-over screen shows the difficulty alongside the score and sector.

## [0.24.0] - 2026-12-20

### Added

- Combo/chain scoring: kills inside a 2.5s window chain — each chained
  kill stacks the score multiplier (+0.5× per link, capped at ×4), and the
  HUD shows the live streak under the score while it burns. The chain dies
  with the sortie: it resets between missions.

## [0.23.0] - 2026-12-20

### Added

- Sustained beam hum: while the Prism Laser corridor (or a Prism Lance
  power-up) is actually cutting, a low detuned drone holds under the mix
  and fades out when it stops — silent while paused, drafting, or wrapping
  the run. Projectile-vs-projectile deflections now carry the metallic
  tink too.

## [0.22.0] - 2026-12-20

### Added

- Freeze/intercept feedback polish:
  - **Deflection sparks** — when two destructible rounds trade hits
    mid-air and both survive, a metallic spark burst marks the exchange.
  - **Frost particles** — a cryo-frozen target sheds frost puffs while it
    holds station (on top of its icy tint).
  - **Boss freeze** — Cryo Rounds can now hold a boss for a beat: heavy
    frames, short grip — its movement and guns pause while the ice holds.

## [0.21.0] - 2026-12-20

### Added

- Alt-fire flavour per weapon: while the shared tank is engaged, every
  player gun now surges in its own way instead of the uniform rate/width
  surge — Vulcan shreds (faster, wider stream), Scatter opens a wide cone,
  Lance runs fatter piercing rounds, Swarm doubles its rack, Hornet Mines
  are thrown twice as fast, Hunter missiles overcharge (slower, fatter),
  Rocket Salvo becomes a twelve-rocket big salvo, Wisp Torpedoes flood,
  Tidal Wave's wall grows, the Prism corridor runs wide, Railgun cycles a
  fatter lance, Flak bursts six shells, Boomerang Plasma throws twins,
  Ricochet's fan opens up, and the Orbiting Drones double to a six-drone
  guard. The weapon schema gains an optional `alt` pattern (rate / count /
  spread / size); a gun without one falls back to the old uniform surge.

## [0.20.0] - 2026-12-20

### Changed

- Vulcan specialization tuning:
  - **Venom Rounds** poison 8 → 10 dmg/s per tier (max 30): poison cannot
    touch bosses, so the spec has to earn its pick against elite traffic —
    the higher tick makes a full venom chain melt a Sidewinder.
  - **Explosive Rounds** blast 18 → 16 per tier: trims the self-reinforcing
    kill-chain in dense hives while still tearing swarm clusters apart.
- Reviewed and kept: pierce tiers (+1 per tier, max 3 — higher turns the
  vulcan into a screen-clear) and the 8% weapon drop roll (roughly two
  drops per mission with a full unlock pool; the rarity reads right).

## [0.19.0] - 2026-12-20

### Changed

- Balance pass over the run economy:
  - **Draft XP curve** — the first draft is still the fast early hook
    (300 XP, three wasp kills), but the ladder after it now steps a smooth
    +250 per level (500, 750, 1000, …) instead of spiking +400 then
    settling, so drafts keep arriving at an even pace through a run.
  - **Flak Burst** repriced 800 → 900: its airburst AoE clears swarm
    waves wholesale, which earns it a mid-late price alongside the
    Lance and Boomerang Plasma.
- Reviewed and kept as-is: rock-collision damage (25 with a 0.6s grace
  window), power-up drop rates and the field → bomb → cloak → ray
  activation priority, and the alt-fire tank/cooldown values (the
  per-weapon alt-fire rework supersedes them).

## [0.18.0] - 2026-12-20

### Added

- Two new multi-phase bosses, each with its own spline lane, attack
  cadence and silhouette — the run now fields three distinct bosses:
  - **Vesper Crown — Spore Matriarch** (Hive Assault): a fast, lightly-armoured
    queen that drifts on wide loops, raining spores, then braiding fan sprays
    with rings, and finally an enraged stinger storm.
  - **Obsidian Pinnacle — Siege Monolith** (Void Vigil): a tankier four-sided
    spire that sweeps slow arcs with deliberate aimed volleys, patrols an
    ellipse dropping torpedoes, and ends with a furious crossing fan-and-ring
    barrage.

## [0.17.0] - 2026-12-20

### Added

- Five wild weapons, each unlockable in the shop and entering play as a
  field drop like any other unlock:
  - **Railgun** — a slow energy lance that cannot be shot down and punches
    through everything in its lane.
  - **Flak Burst** — a trio of shells that airburst over the first target
    they close with, scorching everything in the blast.
  - **Boomerang Plasma** — hurls up-field, turns at the top of its arc and
    sweeps back through whatever it passed on the way out.
  - **Ricochet Laser** — rebounds off the field's side walls instead of
    dying on them, so you can angle shots around cover.
  - **Orbiting Drones** — a guarding trio that takes up an orbit around
    your ship and grinds whatever touches it.

## [0.16.0] - 2026-12-20

### Added

- Three new biomes, each with its own palette, scroll speed, scenery,
  destructible-cover mix and music mood — and a mission that stages it:
  - **Ice Ring** — glacial shard fields under a cold blue haze; fast,
    skittish traffic. Crystal scenery, slower scroll, cooler generative score.
  - **Toxic Hive** — organic mounds and spore-light in sickly green murk;
    overwhelming swarm waves. Dune scenery, mine-and-poison pressure.
  - **Void Sector** — dead wrecks tumbling through a violet void; sparse,
    elite, unforgiving contacts. Wreck scenery, the fastest scroll, a deep
    and minimal score.
- The run now cycles five missions across four worlds before the sector loop
  scales them up, so consecutive sorties no longer share one backdrop.

## [0.15.0] - 2026-12-20

### Added

- Two new segmented-mob trains, both staged in a brand-new second mission:
  - **Twinfang** — a fast brawler carrying twin fan-spray gun pods up front,
    a detonating fuel tank mid-train and an engine pod at the back.
  - **Magmarail** — a slow siege carrier that lobs heavy Wisp Torpedoes from
    twin tubes; break its radar pod and it wanders off its firing lane.
- **Ember Fall**, the second mission: its own wave schedule puts the train
  families centre-stage — Twinfang vanguard early, Magmarail batteries by
  mid-mission, and a closing pair of rails. The run now cycles both missions
  before the sector loop scales them up.
- Role-tinted segment visuals: every mob piece is now coloured by what it
  does — red gun pods, amber fuel, cyan engines, violet radar — so a train's
  threat layout reads at a glance before a single shot is fired.

## [0.14.0] - 2026-12-20

### Added

- Render-interpolated fixed timestep: the sim still ticks at a hard 60 Hz,
  but every mover now carries its previous-tick position and the renderer
  lerps it toward the current one between steps — motion stays smooth on
  displays that don't run at exactly 60 Hz (120/144 Hz no longer judder).
- Deterministic replays: each mission is traced as a compact, attachable
  record — seed, run-state snapshot, RNG stream position, RLE-encoded
  per-seat inputs, mid-mission draft picks and any out-of-band spawns.
  Press **R** on the title screen to re-simulate the stored replay headless
  and verify it by world hash. A bug report is now "paste the JSON, replay,
  compare hashes."
- Gamepad support via the Gamepad API, mapped into the same per-seat input
  structure as the keyboard: left stick / d-pad to move, A / right trigger /
  right bumper to fire, left bumper / left trigger for alternate fire, X for
  power-ups, Start to confirm and Select to pause.
- Object-pool stress test: 1k bullets and 500 particles are integrated and
  render-synced headless, and a saturated field is proven deterministic.
- CI hardening: `lint` and `format:check` now gate every push alongside
  typecheck / test / build, and a new smoke job boots the built bundle in
  headless Chrome on the runner and asserts a clean boot-and-play.

### Changed

- TypeScript is aliased to the TS 6 compat package so typescript-eslint has
  an API to bind (TS 7 ships none yet); `@typescript/native` keeps the 7.x
  `tsc` binary. Pure tooling — no runtime or sim change.

## [0.13.0] - 2026-12-19

### Added

- Alternate fire mode: hold the alt key (K / left Shift) to overrun every
  equipped gun at once — vulcan and the bonus weapon together, plus a
  widened beam corridor. It runs on a shared tank: 3s of engage time, and
  spending it all forces a 5s cooldown before the tank refills in full.
  Releasing early keeps whatever is left. The HUD carries an ALT meter
  (tank level, or recharge progress while cooling).
- Ramming destructible cover now bites: colliding with a basalt rock hurts
  the hull (25, difficulty-scaled) and shatters the rock with a short
  grace window; supply crates burst harmlessly and spill their contents.
- On-screen ceilings for the field: waves stop spawning past a difficulty-
  scaled enemy cap, and cover seeding/replenishment respects a difficulty-
  scaled prop cap — Recruit runs a thinner, calmer field than Ace.

### Changed

- The difficulty knob-set grows an `hp` multiplier: it scales enemy hulls,
  every segment of a segmented mob, and boss hulls (Recruit 0.8×, Pilot 1×,
  Ace 1.3×).

## [0.12.0] - 2026-12-19

### Added

- Power-up system: collectable charges for four triggerable systems —
  Aegis Field (a force-field bubble that absorbs all damage for 5s),
  Concussion Bomb (instant detonation, enemy fire swept), Cloaking Suite
  (4s: enemies hold their aimed fire and missiles lose their seeker lock)
  and Prism Lance (a 6s sustained laser corridor). Charges cap at three
  per type; the power key (Space) looses the highest-priority charge the
  ship carries — field → bomb → cloak → ray.
- New pickup kinds: XP cells (+100 draft XP) and power-up canisters with
  a hot band tinted per system. Enemy drop tables rebalanced around them
  (sidewinder/sentry drop cloaks, warden/centipede drop fields,
  hellstorm/lancer drop lances, hornet keeps dropping bombs).
- Difficulty levels chosen on the title screen (← → or 1–3): Recruit,
  Pilot and Ace. Each knob-set governs enemy speed and fire rate, damage
  taken from enemies, wave density, aimed-shot accuracy, homing-missile
  seeker sharpness and drop frequency. The chosen difficulty rides along
  on the mission briefing.
- HUD: an Aegis shield-pool bar over the hull bar, buff indicators for
  field/cloak/ray/overdrive, and power-up charge pips in activation
  priority order.
- A pulsing force-field bubble around the fighter while Aegis Field
  burns, per-system activation sounds, and a shockwave ring in the
  system's colour when a charge is loosed.

### Changed

- Bombs are now power-up charges: the B key is gone (the fire binding
  moved to J — guns were always autofire), and the old bomb pickup kind
  is replaced by power-up canisters.
- The shield pickup no longer raises a bubble: it tops up the Aegis
  pool, capped at the drafted max — or a flat 30-point scrap allowance
  without the draft (which does not regenerate).
- Shields split into two types: the auto-regenerating Aegis pool is
  "extra HP" (damage soaks the pool first, then the hull; the Aegis
  Matrix draft scales it), while the old bubble mechanic survives only
  as the Aegis Field power-up.

## [0.11.0] - 2026-12-19

### Added

- Destructible projectiles, both ways: every round now carries hit points.
  Energy weapons (Vulcan, Lance, Prism Laser, Tidal Wave, and the enemy
  pulse/spit/fan) cannot be shot down at all; rockets, torpedoes and
  scatter pop in a single hit; Hornet Mines soak three. The CPU shoots
  down the player's rockets, and the player can knock incoming Stinger
  missiles out of the air — energy rounds simply carry on.
- New rogue-lite draft: Cryo Rounds — +12% chance per tier to freeze a
  target's movement for 1.5s on hit. Frozen enemies hold station and flash
  an icy tint.
- Four new enemies armed with player-grade ordnance: Hellstorm (a
  figure-8 weaving frigate lobbing rocket salvos), Hornet (a zigzag
  mine-layer dropping proximity mines), Lancer (a slow platform sniping
  with aimed piercing lances) and the Ash Centipede — a multi-segment mob.
- Multi-segment mobs: pieces trail the head and the mob dies only when
  every piece is gone. Gun pods loose volleys on their own cadence, fuel
  tanks detonate when they fall (scorching nearby ships), dead engine pods
  drag the mob down, and a dead radar pod throws its guidance into
  erratic wanderings.
- Two new movement patterns: zigzag (sharp sawtooth weave) and figure-8
  (Lissajous trace while drifting down-field).

### Changed

- Base rate of fire is far more modest: the Vulcan cannon went from 9 to
  5 rounds per second. Overdrive Emitter is what ramps it back up.
- Venom Rounds reworked: tiers now also govern the chance a hit applies
  its poison (+25% per tier, on top of +8 dmg/s per tier) instead of
  poisoning unconditionally.

## [0.10.0] - 2026-12-19

### Added

- Destructible cover rework: rocks are lighter (220 → 90 hull) and scarcer,
  drift slowly down-field while new pieces enter from the top edge, tumble
  on all three axes, and show the same overhead energy bar as enemies once
  they have been hit.
- Four new rogue-lite drafts: Piercing Rounds (vulcan rounds punch through
  extra targets), Tractor Magnet (wider pickup attraction radius), Venom
  Rounds (vulcan hits poison for damage over time) and Explosive Rounds
  (vulcan kills detonate, hurting everything nearby).
- Weapon unlocks now behave like unlocks: buying a weapon in the shop no
  longer equips it — the gun starts dropping from kills as a rare glowing
  pickup. Picking one up equips it, and the ship carries at most ONE bonus
  weapon: a fresh drop replaces the previous bonus gun. Shop cards read
  UNLOCKED once bought.

### Changed

- Vulcan Cannon has finite range again (it was de-facto infinite): the
  Range Finder draft is what stretches its reach.
- Background scenery rocks are lowered ground features: they stream past
  below the action plane instead of levitating above it.

## [0.9.1] - 2026-12-19

### Added

- Repo-resident headless smoke harness (`tools/smoke/smoke.mjs`, `npm run smoke`): builds in
  Docker, serves `dist/` from Node, drives headless Chrome over CDP and asserts boot,
  title→playing, the rogue-lite draft pick when one appears, and zero page errors.

## [0.9.0] - 2026-12-19

### Added

- Autofire: the guns stay hot without holding the trigger — cooldowns are
  the only firing gate.
- Six new player weapons, all sold as shop cards: Prism Laser (a true
  sustained beam that cuts a damaging corridor), Hornet Mines (thrown,
  hover, proximity-detonate for AoE), Hunter Missiles (heavy single-shot
  homing), Rocket Salvo (six rockets per volley), Wisp Torpedoes (shimmering
  energy torpedoes that vanish mid-flight) and Tidal Wave (a wide piercing
  wall of energy).
- Temporary power-up drops, each with its own hull and sound: shield
  (5s damage-absorbing bubble), speed (6s overdrive) and bombs (carried,
  cap 3, detonated with the new B key for a field-clearing white-out).
  Enemies now drop them; the HUD shows buff dots and bomb pips.
- Rogue-lite draft progression: kills feed an XP bar; every level-up
  freezes the field and offers a pick-1-of-3 from a tiered pool —
  Overdrive Emitter (fire rate), Range Finder (projectile range),
  Missile Drones (orbiting homing-missile companions), Reinforced Plating
  (max hull) and Aegis Matrix (regenerating shield pool). Drafted tiers
  are permanent for the run and survive missions and retries.

### Changed

- `hit` events, mine blasts, shield ripples and bomb detonations all have
  their own VFX/audio language; the bullet pool renders mines pulsing,
  waves as sweeping arcs and torpedoes dissolving.

## [0.8.0] - 2026-12-19

### Added

- Impact-VFX overhaul: damaging hits now throw a hot spark burst with a
  white-hot core, a tight impact ring and micro screen-shake; cover
  (rock/crate) impacts read as an absorbed dust puff in the cover's own
  colour; armour/i-frame hits ricochet with metallic sparks — three distinct
  impact languages instead of one.
- Armour mechanic: enemies can carry spawn armour (`armor` seconds in the
  enemy registry) and the boss gains a brief ricochet-only window on every
  phase transition. Hits inside a window deal no damage, spark off a pulsing
  shield shell and play a distinct metallic tink.
- Overhead mini health bars: pooled billboard bars light up over an enemy
  after it has been hit and slowly fade out once it stops being hit.
- Two new enemy types — Sentry (orbiting patrol robot) and Warden (armored
  war mech that deploys behind spawn armour) — plus mechanical redesigns of
  the existing hulls: attack drone, swept-wing enemy fighter, armored turret.
- Atmosphere layer: semi-transparent smoke/cloud puffs drift above the
  action, while the ambient dust/debris layer now stays below the action
  plane.

### Changed

- `hit` game events carry `target` + `dealt` so the presentation layer can
  pick the right impact language (damaging / cover / ricochet). Enemy
  bullets hitting cover and body-contact rams now emit hit events too.

## [0.7.0] - 2026-12-19

### Added

- Production deployment: multi-stage `Dockerfile.prod` (Node build →
  nginx:alpine serve, gzip + immutable asset caching) as the `game`
  compose service. Default port 8787 (chosen free of collisions —
  voxel-strike holds 5173), overridable via `RT_GAME_PORT`.
- Deploy verified: HTTP 200 + headless Chrome boots the deployed bundle
  with zero JS errors.

## [0.6.0] - 2026-12-19

### Added

- Headless verification: production bundle boots in headless Chrome with
  zero JS errors — WebGL context, bloom chain, HUD/shop/screens all mount
  and render frames (manual smoke; CI automation is backlog'd).
- `RT_PORT` override for the compose dev-server mapping.

### Notes

- Vertical slice complete: 1 biome (Cinder Reach), 1 ship + 7 shop upgrades,
  3 enemy types, 1 three-phase boss, destructible cover, bloom/lighting
  VFX, minimal HUD. See ROADMAP.md for next milestones.

## [0.5.0] - 2026-12-19

### Added — playable vertical slice

- Game orchestrator (`game/game.ts`): fixed-timestep 60 Hz loop decoupled
  from rendering, hit-stop freezing, state machine
  (title → mission → shop → next sortie / game over), auto-pause on tab
  blur, per-frame event draining with audio throttling.
- Per-player input (`game/input.ts`): bindings keyed by `player_id`,
  edge-triggered global actions, co-op-ready structure.
- Procedural Web Audio (`audio/audio.ts`): synth SFX per weapon kind,
  explosion/pickup/hurt recipes, lookahead-scheduled generative music
  (biome tempo/root, boss mode opens the filter).
- DOM UI: HUD (hull/score/credits/weapons/boss bar/messages/vignette),
  between-mission refit shop (click + 1..9 hotkeys), title/pause/game-over
  screens, stylesheet.
- `main.ts` boot; production build verified (bundle ~184 kB gzip).

## [0.4.0] - 2026-12-19

### Added

- Three.js presentation layer (`src/render/`), strictly read-only over sim:
  - scene rig: ACES tone mapping, UnrealBloom post chain, camera shake hook
  - procedural mesh factory (interceptor, 3 enemy hulls, boss, props,
    pickups) — zero binary assets
  - instanced pools: bullets (one draw call), 2k additive sparks, 320
    tumbling debris chunks with gravity + ground bounce
  - scrolling biome background: procedural ground texture, recycled
    instanced scenery, parallax ember layer
  - event-driven VFX: dynamic point-light pool, shockwave rings,
    trauma-based screen shake, hit flashes

## [0.3.0] - 2026-12-19

### Added

- Headless simulation (`src/sim/`), pure TS — no DOM, no three.js:
  - fixed-step `stepSim` entry point (60 Hz) with a mission director
    (wave schedule, prop seeding, boss trigger, sector scaling)
  - parametric movement patterns incl. Catmull-Rom spline followers
  - volley/ring weapon spawners with pierce + homing missiles
  - cylinder-hitbox collisions, burst fire, contact damage, i-frames
  - destructible cover that blocks bullets both ways, loot + magnet pickups
  - pure economy module (cost curves, stat derivation, purchases)
- Integration smoke tests: wave scheduling, boss phases, mission complete,
  game over, seed determinism; economy unit tests. 35 tests total.

## [0.2.0] - 2026-12-19

### Added

- Contract-first content layer: Zod schemas for weapons, ships, enemies,
  bosses, props, biomes, upgrades and missions (`content/schemas`).
- Vertical-slice roster data: 8 weapons, 1 ship, 3 enemy types, 1 three-phase
  boss, 2 destructible props, 1 biome ("Cinder Reach"), 7 shop upgrades,
  1 six-wave mission.
- Validated registry (`content/registry`) with unique-id + cross-reference
  checks that fail fast at load time.
- Contract tests pinning registry invariants and schema guards.

## [0.1.0] - 2026-12-19

### Added

- Project scaffold: Vite + TypeScript (strict) + Three.js + Vitest.
- Containerized toolchain: Dockerfile, docker-compose (named volume for
  `node_modules`), devcontainer config — the host machine stays clean.
- Core utilities: seeded RNG (`core/rng`), 2D math + cylinder hitbox helpers
  (`core/math`).
- CI workflow: typecheck + tests + production build on every push.
- Repo hygiene: CHANGELOG, persistent BACKLOG, ROADMAP.

### Tests

- Unit tests for RNG determinism and 2D math helpers.
