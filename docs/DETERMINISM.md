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
   `SIM_RULES_VERSION` is the single constant in `src/sim/world.ts`
   (currently 10). A change is behavior-changing if it alters any
   world state, event, spawn, drop, damage, movement, or hash output
   for any input sequence. Content-only edits (new weapons, missions)
   that do not change existing behavior do not bump it; balance edits
   to existing content do. A bump **drops the previous ruleset**
   (see rule 4).

3. **Only the current rules version is implemented.** There are no
   `rulesVersion` branches in the sim: every guard that once kept an
   older behavior alive was removed in the current-only sunset
   (v0.48.0). The canonical hash is computed over the current field
   set for every world, so a behavior change must bump
   `SIM_RULES_VERSION` and drop the old behavior outright.

4. **Only the current rules version is replayable.** The replay
   validator (`src/sim/replay.ts`) accepts traces only when
   `rulesVersion === SIM_RULES_VERSION`, `version === 2`,
   `hashVersion === 2`, and an event journal is present; older or
   journal-less traces are rejected (`ok: false`), never mis-replayed.
   `tests/replay-compatibility.test.ts` round-trips the current rules
   version and asserts every superseded version is rejected. A
   `SIM_RULES_VERSION` bump therefore drops the previous ruleset as
   part of the same change — the owner decision that ended the
   keep-every-ruleset policy was taken for v0.48.0, when the single
   localStorage replay slot (overwritten every mission) made stored
   traces from superseded rulesets effectively nonexistent. Bumping
   must still be deliberate: never drop a ruleset as a side effect
   of a refactor.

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
- There are no legacy branches to consolidate: the sim implements
  exactly one rules version. New behavior changes bump the version
  and replace the old behavior.

## What this is not

- Not a promise that two different browsers produce identical
  floating-point results in principle — the game runs the same build
  on both peers, and the hash check catches divergence instead of
  assuming it away.
- Not a freeze on balance tuning: tune freely, but bump the version
  and drop the old behavior.
