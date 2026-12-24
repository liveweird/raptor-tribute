# Backlog

Persistent parking lot so nothing gets forgotten. Tags: `[next]` `[todo]` `[new]` `[parked]` `[blocked]`.

Agent-added items are always `[new]`; only the owner promotes or parks them.
Done items get removed (history lives in CHANGELOG / git tags).

## Fun milestones

- [new] Remove loadouts. Ships now carry distinct primaries and abilities, so the standard/scavenger/ironhide kits are redundant. Rip out `LOADOUTS`, `LoadoutSchema`, the title loadout row and B-key cycle, `hangarLoadout` persistence, and `loadoutId` from `OnlineConfig` (host/guest run the same build, so no wire compat needed). Saved hangars naming a kit just drop it.
- [new] Planet-surface level backgrounds. Add `surface` biomes (no `space` backdrop): ground textures painted with craters and a winding periodic river, forests rendered as upright multi-colour trees, tinted cloud layers. Suggested set: verdant world (water river, green/teal/violet trees), ember world (lava river, charred/ember trees), acid moor (acid/plasma river, magenta/cyan trees), frost world (cyan river, white/blue/pink trees). Wire new missions to them; keep it presentation-only (sim never sees backgrounds).
- [new] Enemy weapons — missing half of the arsenal. Already have: aimed single/burst (pulse/spit), fan volleys (fan), destructible homing (stinger). Still to build, enemy-side: flak/airburst shells (behavior exists, player-only today), bouncing energy orbs (bounce behavior exists, player-only), rotating spiral/pinwheel emitters (boss rings exist but are static-offset bursts), telegraphed laser beams (warning line locks, then a thick deadly beam for 1–2s — beams are player-only today), shockwave rings (expanding hollow energy circles to time/weave through). Each needs data + sim + render + tests; bump `SIM_RULES_VERSION` if behaviour changes.
- [new] Light/swarm enemies. Popcorn fighters: weak low-HP drones in tight sine waves, V-formations and curving loops that feed the combo meter (wasp/drone + sine exist; add formation/loops). Kamikaze interceptors: edge-of-screen flash indicator, then dive at the player's last known position (charge pattern exists; add the telegraph). Mine-layers: drifting haulers dropping stationary/slowly-descending proximity mines (enemy mines exist via hornet; add a dedicated hauler).
- [new] Medium/tactical enemies. Strafers/flankers: enter from the sides, slide horizontally across mid-screen, burst, retreat (new movement pattern). Shielded cruisers: directional front energy shield — frontal shots bounce, flank/pierce/wait for shield drop while firing (entity shields exist but are omnidirectional). Turret barges: slow armored hull with 2–4 destructible rotating turrets (segmented gun pieces + turret mesh exist; make a dedicated barge). Sniper frigates: hover near the top, paint a thin red targeting laser, fire a fast railgun shot a second later (telegraphed laser beam work, shared with enemy weapons).
- [new] Support & heavy enemies. Repair drones: tether a visible green beam to a nearby heavy ship and slowly restore its health (high-priority target). Carrier/spawner: large slow ship releasing waves of light fighters until destroyed (hangar segments already release fighters; add a dedicated carrier). Mid-boss gunships: multi-part armored vessels with distinct attack phases and destructible weapon pods dropping rare loot (segmented mobs exist; add phase/pod-loot behaviour).
- [new] Power-ups — defensive & utility. Regenerating energy shield (absorbs 1–3 hits, recharges after a few seconds untouched; Aegis Matrix draft + shield pickups exist — this is a power-up grant). Phase dash/blink: brief invulnerability to slip through bullet walls. EMP pulse/smart bomb: screen-clearing shockwave that vaporizes enemy projectiles into score gems/coins (concussion bomb exists but just sweeps fire). Magnet field: dramatically widened pickup radius (tractor magnet draft exists; this is a timed power-up version). Repair nanobots: restore a portion of hull, or bonus points at full health (repair pickups exist; this is a power-up version).
- [new] Power-ups — risk/reward. Hyper-Core: temporary berserk, double fire rate and movement speed for 8s, glowing aura + louder audio cues. Bounty Multiplier: double score and credit drops for 15s, resets if you take a hit. Scrap-to-Shield Converter: while active, collecting currency restores a tiny sliver of shield energy.

## Tech

- [new] Revisit enemy-weapon and taxonomy additions for determinism: any new movement pattern, beam, shockwave or tether logic goes through `stepSim` only, uses `world.rng` (never `Math.random`), and bumps `SIM_RULES_VERSION` when behaviour changes. Replay traces from the old ruleset are rejected by design.

## Guardrails

## Docs

- [new] Reference doc (`docs/REFERENCE.md`): every weapon (kind, behavior, damage, fire rate, speed, life, hp, pierce/shieldPierce, homing/homingRange, burn/poison fields, beam energy, alt-fire, colour, how it works), every roguelite draft (stat, per/per2 per tier, maxTier, how `computeStats` applies it), and every power-up (duration, how it fires on pickup). Generate from the parsed registries so numbers can't drift; link it from `docs/CONTENT.md`.

## Parked

- [parked] (empty — owner parks items here)
