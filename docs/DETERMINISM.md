# Determinism and the `SIM_RULES_VERSION` policy

**Status:** Accepted. **Applies to:** `src/sim/*`, `src/game/*`,
`tests/replay*.test.ts`.

The simulation is deterministic: the same seed and the same sequence of
inputs always produce the same world state. That property is the
foundation of three features — lockstep online co-op, replay traces for
bug reports, and hash-based desync detection — and it is what
`SIM_RULES_VERSION` protects.

## The rules

1. **The sim runs on a fixed timestep.** `STEP = 1/60` (`src/sim/sim.ts`).
   Rendering interpolates between steps; it never advances state.
   No `Math.random`, no wall-clock reads, no iteration order that
   depends on object key insertion — all randomness flows through the
   world's seeded RNG (`src/core/rng.ts`).

2. **Any behavior change to the sim bumps `SIM_RULES_VERSION`.**
   `SIM_RULES_VERSION` is the highest `*_RULES_VERSION` constant in
   `src/sim/world.ts` (currently 10, `DROP_POOL_RULES_VERSION`). A
   change is behavior-changing if it alters any world state, event,
   spawn, drop, damage, movement, or hash output for any input
   sequence. Content-only edits (new weapons, missions) that do not
   change existing behavior do not bump it; balance edits to existing
   content do.

3. **Old behavior is preserved behind a `rulesVersion` check.**
   When a change ships, the previous behavior stays reachable by
   comparing `world.rulesVersion` against the new version constant,
   e.g. `world.rulesVersion >= SHOOTER_RULES_VERSION`. New fields
   introduced by a change are omitted from the canonical hash
   (`omitVersionedField` in `src/sim/replay.ts`) for older rules
   versions, so traces recorded before the change still verify.

4. **Every released rules version stays replayable.** The replay
   validator's `supportedRules` set (`src/sim/replay.ts`) must list
   every version that has shipped, and the
   "round-trips every released simulation rules version" test in
   `tests/replay-compatibility.test.ts` must record and re-verify a
   trace at each one. Dropping a ruleset is a deliberate, separately
   reviewed decision — never a side effect of a refactor. (Rules 8
   and 9 were briefly missing from `supportedRules`; the omission was
   caught by extending that test.)

5. **The canonical hash is the arbiter.** `worldHash` (`src/sim/replay.ts`)
   serializes world state canonically: sorted keys, exact round-trip
   number formatting, presentation fields and drained events excluded,
   and versioned fields filtered per rule 3. Online peers compare
   hashes every 60 ticks (`src/game/onlineController.ts`); a mismatch
   abandons the session rather than drifting. Tests assert that small
   state changes (e.g. a cooldown nudge) change the hash.

## Consequences

- Refactors of sim code are safe only if the gates pass, including
  `tests/replay-compatibility.test.ts` and the full coverage run —
  the hash tests are the guard against silent behavior drift.
- A behavior change without a version bump is a bug even if all
  tests pass, because old traces will silently mis-replay.
- `rulesVersion` branches are load-bearing history, not dead code.
  Consolidating them is fine; removing a branch requires the sunset
  decision in rule 4.

## What this is not

- Not a promise that two different browsers produce identical
  floating-point results in principle — the game runs the same build
  on both peers, and the hash check catches divergence instead of
  assuming it away.
- Not a freeze on balance tuning: tune freely, but bump the version
  and keep the old branch.
