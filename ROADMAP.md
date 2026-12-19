# Roadmap — next fun milestones

Short, opinionated order of work. Each milestone should leave the game
more playable than the last. Mirrored into `BACKLOG.md` as `[new]` items.

## M1 — Playable vertical slice (current target, v0.x series)

- 1 biome ("Cinder Reach"): scrolling 3D background, destructible rock cover.
- 1 ship (Raptor-style interceptor) with 3 weapon types and a between-mission shop.
- 3 enemy types (diver, weaver, bulwark turret) + 1 multi-phase boss.
- Juice pass: bloom, dynamic explosion lights, hit-stop, screen shake, instanced pools.
- Minimal HUD (hull, credits, score, boss bar) + title/pause/game-over screens.

## M2 — More world, more weapons

- 2–3 new biomes with their own palette, prop sets, scroll speed and music mood.
- Wild weapons: railgun (pierce), flak burst, orbiting drones, wall-bouncing plasma.
- Destructible terrain chunks with bigger debris cascades and drop tables.

## M3 — Boss rush & variety

- 3+ distinct multi-phase bosses, unique movement splines and attack cadences.
- Phase-transition VFX (shockwaves, light flashes, brief invulnerability windows).
- Boss Select / practice mode from the hangar.

## M4 — Local 2-player co-op

- Second binding set wired through the same `player_id` input structure.
- Shared camera framing both ships, split credit wallet, no friendly fire.
- Co-op-only drop tables and a two-seat HUD layout.

## M5 — Meta & polish

- Persistent hangar: ship choice, starting loadout, challenge modes.
- Combo scoring chains, daily seed challenges, ghost/replay for bug reports.
- Gamepad support, accessibility options (screen shake / flash toggles).
