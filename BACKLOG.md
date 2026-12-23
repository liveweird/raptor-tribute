# Backlog

Persistent parking lot so nothing gets forgotten. Tags: `[next]` `[todo]` `[new]` `[parked]` `[blocked]`.

Agent-added items are always `[new]`; only the owner promotes or parks them.
Done items get removed (history lives in CHANGELOG / git tags).

## Fun milestones

## Tech

- [new] Consolidate the three replay draft handlers and the `fallbackOrder` retry in `replayMissionWithFallbackOrder` (1064 lines); decide a legacy-replay sunset (47 `rulesVersion` branches today) — needs an owner decision on dropping old rulesets.

- [new] Test online arbitration end-to-end at the `Game` level (host-arbitrated pause/draft/buy/continue/retry) and lockstep hash-desync handling, beyond the fake-socket `OnlineSession` tests.
- [new] Perf budget in CI for `collide()` / `interceptShots()` (currently O(bullets × enemies)); spatial hash only if profiling shows it matters.

## Guardrails

- [new] Adopt `typescript-eslint` `strict-type-checked` (evaluated 2026-12-23: 312 errors — 93 `no-unnecessary-type-assertion`, 44 `restrict-template-expressions`, 34 `unbound-method`, 30 `no-unnecessary-condition`, 26 `no-confusing-void-expression`, 13 `no-unsafe-*`, 8 `no-deprecated`; ~120 auto-fixable). `strict` + complexity/max-lines/max-params warnings shipped instead.

## Docs

- [new] Release process doc: version bump, CHANGELOG entry, git tag — and who does it.

## Parked

- [parked] (empty — owner parks items here)
