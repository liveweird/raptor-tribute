# Backlog

Persistent parking lot so nothing gets forgotten. Tags: `[next]` `[todo]` `[new]` `[parked]` `[blocked]`.

Agent-added items are always `[new]`; only the owner promotes or parks them.
Done items get removed (history lives in CHANGELOG / git tags).

## Fun milestones

- [new] Accessibility toggles: screen-shake and flash reduction, persisted like hangar prefs (ROADMAP M5, still open).

## Tech

- [new] Make ram damage data-driven: `stepPropCollisions` hardcodes `prop.def.id === 'rock'` instead of a schema flag (e.g. `ramDamage`) on `PropSchema`.
- [new] `maybeDropWeapon` picks the drop pool from the first living seat; decide whether the killer/collector seat should matter in co-op, then fix or document.
- [new] Bound lockstep state under a stalled peer: `LockstepInputs.remote`/`sent` grow without eviction and `Game.stepPlaying` lets `acc` accumulate while waiting for a peer — cap buffers and define a stall/desync timeout.
- [new] Harden `InputManager`: unknown seat ids silently fall back to P1 bindings; `digit()` doesn't consume and ignores numpad digits; `onBlur` clears `down` but not `pressed`/`padPrev`.
- [new] Split `Game` (984 lines) into loop / persistence / online-controller / shop-draft application; add state-machine tests for the extracted pieces.
- [new] `noUncheckedIndexedAccess` pass (604 errors today, mostly in `game.ts` / `audio.ts`) — do it with the `Game` split, not before; evaluate `exactOptionalPropertyTypes` in the same pass.
- [new] Split `combat.ts` (1185 lines) by responsibility (bullets / damage / loot / detonations) and `collide()` by bullet behavior instead of one long function.
- [new] Deduplicate the four AoE blast loops (mine, flak, projectile bomb, `vulcanBlast`) into one helper parameterized by radius, owner side and segment handling.
- [new] Deduplicate enemy/boss burst firing and boss sine/spline movement — reuse `movement.ts`/`movePatterned` for bosses instead of re-implementing them in `systems.ts`.
- [new] Consolidate the three replay draft handlers and the `fallbackOrder` retry in `replayMissionWithFallbackOrder` (1064 lines); decide a legacy-replay sunset (47 `rulesVersion` branches today) — needs an owner decision on dropping old rulesets.
- [new] Remove dead exports: `randRange` (`core/math.ts`), `getWeapon` (`sim/weapons.ts`), `patternOf` (`sim/world.ts`).
- [new] Close stringly-typed gaps: every content `mesh` key must render non-fallback in `buildActorVisual` (test currently covers only ships + 3 keys); enemy/segment guns must not be `kind: 'beam'`; `credits` tuples must have `min <= max`; drafts needing `per2` (shield/pierce/poison) must require it; `movePatterned` and `computeStats` switches need exhaustive `default`/`never` handling.
- [new] UI/audio test coverage: HUD/shop/screens are 0% today; extract pure helpers or add jsdom tests, then raise the global coverage floor.
- [new] Split the 1958-line `tests/sim.test.ts` by feature and share the duplicated helpers (`NO_INPUT`, `bulletAt`, `tick`, `freshWorld`, `disarm`) across test files.
- [new] Test `InputManager` keyboard paths (keydown/consume/`digit`/`arrow`/co-op swap) — only `padState` is covered today.
- [new] Test online arbitration end-to-end at the `Game` level (host-arbitrated pause/draft/buy/continue/retry) and lockstep hash-desync handling, beyond the fake-socket `OnlineSession` tests.
- [new] Relay tests beyond the current 4: heartbeat/dead-peer cleanup, `MAX_ROOMS` limit, oversized/malformed flood handling.
- [new] Perf budget in CI for `collide()` / `interceptShots()` (currently O(bullets × enemies)); spatial hash only if profiling shows it matters.

## Guardrails

- [new] Evaluate type-aware ESLint (`typescript-eslint` strict-type-checked) and complexity/max-lines rules; today only `recommended` runs.
- [new] Pin GitHub Actions by SHA (not major version), cache `npm ci` in the `check` job, and pin Docker base images by digest.
- [new] Code-split the production bundle (827 kB, Vite >500 kB warning) or set a justified `chunkSizeWarningLimit`.
- [new] Harden deployment: nginx security headers, relay per-socket rate limit and total-client cap, and review `proxy_read_timeout 60s` against the relay heartbeat.
- [new] Release-process guard: CI check that `package.json` version matches the latest tag / CHANGELOG heading (it drifted to `0.1.0` while the tree was at v0.43.0).

## Docs

- [new] Architecture note + ADR for the determinism / `SIM_RULES_VERSION` policy (why behavior changes bump the version, what legacy traces must keep replaying).
- [new] Document the relay wire protocol (create/join/relay envelopes, host arbitration) instead of leaving it only in `server/relay.mjs` and `src/game/online.ts`.
- [new] Release process doc: version bump, CHANGELOG entry, git tag — and who does it.

## Parked

- [parked] (empty — owner parks items here)
