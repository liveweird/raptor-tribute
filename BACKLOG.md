# Backlog

Persistent parking lot so nothing gets forgotten. Tags: `[next]` `[todo]` `[new]` `[parked]` `[blocked]`.

Agent-added items are always `[new]`; only the owner promotes or parks them.
Done items get removed (history lives in CHANGELOG / git tags).

## Fun milestones

- [new] More segmented-mob variety: extra trains (double gun pods, torpedo
  carriers), role-tinted segment visuals, spawn schedules for the second
  mission.
- [new] Freeze/intercept feedback polish: deflection sparks on
  projectile-vs-projectile exchanges, frost particles on frozen targets,
  boss freeze interaction.
- [new] Balance pass after playtest: draft XP curve, new-weapon shop costs,
  power-up drop rates and activation priority, alt-fire tank/cooldown values,
  rock-collision damage.
- [new] Alt-fire flavour per weapon (distinct alternate attack patterns
  instead of the uniform rate/width surge) once the shared tank feels right.
- [new] Tune vulcan specialization drafts + weapon drop chance after playtest
  (pierce tiers, poison dps, blast damage, 8% drop roll).
- [new] Sustained-beam audio hum while the Prism Laser is cutting.
- [new] More biomes (ice ring, toxic hive, void sector) with distinct palettes, scroll speed, props, music mood.
- [new] Wild weapons pool: railgun pierce, orbiting drones, flak, boomerang plasma, laser bounce off walls.
- [new] Remember the last-chosen difficulty between sessions and show it
  on the game-over screen alongside the run stats.
- [new] Local 2-player co-op: second input binding set, shared camera, friendly fire off, split credits wallet.
- [new] Boss variety: at least 3 distinct multi-phase bosses with unique splines and attack cadences.
- [new] Meta progression: persistent hangar between runs (ship choice, starting loadout), challenge modes.
- [new] Combo/chain scoring multiplier with on-screen feedback (Raptor-style kill chains).

## Tech

- [new] Wire `npm run smoke` (tools/smoke — headless Chrome over CDP, repo-resident) into CI: boot the built bundle, assert no console errors + canvas mounted + title→playing. Harness exists and passes locally on macOS; add the workflow.
- [new] Render-interpolated fixed timestep (smooth motion at refresh rates ≠ 60 Hz).
- [new] Object-pool stress test: 1k bullets / 500 particles headless smoke.
- [new] ESLint + Prettier with CI gate.
- [new] Replay/ghost: record inputs per seed, deterministic re-simulation for bug reports.
- [new] Gamepad support via Gamepad API mapped into the same per-player input structure.

## Parked

- [parked] (empty — owner parks items here)
