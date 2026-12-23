# Backlog

Persistent parking lot so nothing gets forgotten. Tags: `[next]` `[todo]` `[new]` `[parked]` `[blocked]`.

Agent-added items are always `[new]`; only the owner promotes or parks them.
Done items get removed (history lives in CHANGELOG / git tags).

## Fun milestones

## Tech

- [new] Decide a legacy-replay sunset (47 `rulesVersion` branches today) — needs an owner decision on dropping old rulesets. The draft-handler consolidation shipped in v0.47.8 without the sunset; the `fallbackOrder` retry remains for journal-less v2 traces.

- [new] Test online arbitration end-to-end at the `Game` level (host-arbitrated pause/draft/buy/continue/retry) and lockstep hash-desync handling, beyond the fake-socket `OnlineSession` tests. Blocker assessed 2026-12-23: `Game` constructs a real `THREE.WebGLRenderer` (jsdom has no WebGL), so this needs a render/audio module-mock harness plus a session-factory seam in `Game`'s constructor. The arbitration logic itself is covered by `onlineController.test.ts` (16 tests) and the `decideOnlineAction` matrix in `shopDraft.test.ts`.

## Guardrails

- [new] Adopt `typescript-eslint` `strict-type-checked` (evaluated 2026-12-23: 312 errors — 93 `no-unnecessary-type-assertion`, 44 `restrict-template-expressions`, 34 `unbound-method`, 30 `no-unnecessary-condition`, 26 `no-confusing-void-expression`, 13 `no-unsafe-*`, 8 `no-deprecated`; ~120 auto-fixable). `strict` + complexity/max-lines/max-params warnings shipped instead.

## Docs

## Parked

- [parked] (empty — owner parks items here)
