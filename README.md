# Raptor Tribute

A 3D top-down vertical shoot-'em-up in the spirit of _Raptor: Call of the
Shadows_ and _Tyrian_, running directly in the browser. Personal indie
project: snappy game feel, modern lighting/VFX, clean hackable code.

**Stack:** TypeScript (strict) · Vite · Three.js · Web Audio API · Vitest · Zod
**Sim model:** fixed 60 Hz headless simulation, fully decoupled from rendering.
Local and self-hosted online co-op use structured per-seat inputs and a fixed
60 Hz deterministic simulation.

## Deploy (production image)

A multi-stage production image builds the bundle in Node and serves it via
nginx — no dev server involved:

```sh
docker compose up -d game        # → http://localhost:8787
RT_GAME_PORT=9000 docker compose up -d game   # pick any free port
RT_RELAY_PORT=18080 docker compose up -d relay game  # alternate relay port
```

The game proxies `/ws` to the relay, so online co-op uses the same origin as
the production app. Set `RT_RELAY_PORT` if the default host port is occupied.

## Online co-op

Open the game and choose **Online co-op** (or press **O**). One player hosts a
room and shares the five-character code; the other joins from their browser.
The host presses **Enter** when the guest connects. Host controls P1 with WASD;
the guest controls P2 with the arrow keys and `, / . / ;`. Pause, drafts, shop
purchases, retries, and mission transitions are synchronized by the host.
Either pilot's credits can be spent in the shared refit shop.

For a local non-Docker relay, run `npm run relay` and use the Vite server's
same-origin `/ws` proxy. Set `VITE_RELAY_URL` to override the browser relay URL.

## Quickstart

Everything runs in Docker — the host machine stays clean (`node_modules`
lives in a named volume).

```sh
docker compose run --rm dev npm install   # one-time: populate the volume
docker compose up dev                     # play → http://localhost:5173
```

Port 5173 busy? `RT_PORT=5199 docker compose up dev`.

One-shot commands (tests, typecheck, build):

```sh
docker compose run --rm dev npm test
docker compose run --rm dev npm run typecheck
docker compose run --rm dev npm run build
```

VS Code / Codespaces: open the repo — the devcontainer in `.devcontainer/`
picks up the same Dockerfile.

## Controls

Guns are autofire — the fire binding exists for future trigger guns.
In local co-op, P1 keeps WASD only and P2 takes the arrows (see
`src/game/input.ts` for the full binding sets, including gamepads).

| Action       | Keys                       |
| ------------ | -------------------------- |
| Move         | `WASD` / arrow keys (solo) |
| Alt fire     | `K` / left `Shift` (hold)  |
| Ship ability | `Space`                    |
| Confirm      | `Enter`                    |
| Pause        | `P` / `Esc`                |
| Mute         | `M`                        |

The hangar describes each primary weapon's alternate fire. Hold the control
to spend up to three seconds of charge. An empty tank refills after five
seconds.

Title screen: difficulty `←` `→` / `1`–`3`, hull `V`,
challenge `X`, local co-op `C`, online co-op `O`, replay check `R`,
screen shake `H`, reduced flashes `F` (persisted).
Online guest: arrows + numpad `1`/`2`/`3` (or `,` / `.` / `;`) for
fire / alt fire / ship ability.

## Project layout

```
src/
  core/      seeded RNG, 2D math, hitboxes — no game logic, no DOM
  content/   data-driven registries (ships, weapons, enemies, bosses,
             biomes, props, upgrades, missions) + Zod schemas = the contract
  sim/       headless simulation: world state, fixed-step systems,
             AI patterns, destruction, economy — never imports three.js
  game/      orchestrator: fixed-timestep loop, state machine, per-player input
  render/    Three.js presentation: scene, instanced pools, VFX, background
  audio/     Web Audio synth SFX + generative music
  ui/        DOM HUD, shop, screens
tests/       Vitest: schema validation, economy math, sim smoke tests
docs/        deeper design notes
```

Boundaries are contractual: `sim/` and `content/` are pure TS (no DOM, no
three.js) so they run headless in tests; `render/`, `audio/`, `ui/` consume
sim state + an event queue and never mutate the simulation.

## Docs

- `ROADMAP.md` — next fun milestones (M1 slice → co-op → meta)
- `BACKLOG.md` — persistent parking lot with tags
- `CHANGELOG.md` — SemVer release history (tags on GitHub)
- `docs/CONTENT.md` — how to add biomes, ships, weapons, enemies, bosses
- `docs/RELAY.md` — the online co-op wire protocol and host arbitration
- `docs/DETERMINISM.md` — the fixed-timestep determinism policy and
  `SIM_RULES_VERSION` rules
- `docs/RELEASE.md` — how a batch becomes a tagged GitHub release
- `docs/ASSETS.md` — model sources, GLB exports, and the Blender editing workflow

## Quality gates

- `npm run typecheck` — strict TypeScript, no `any` in `src/` (lint-enforced)
- `npm run lint` / `npm run format:check` — ESLint + Prettier; ESLint also
  enforces the `sim/`/`content/`/`core/` purity boundary (no three.js,
  no presentation imports)
- `npm run test:coverage` — Vitest: unit (math/economy) → integration
  (sim smoke) → contract (schema + cross-reference validation of every
  registry); coverage floors are stricter for `sim/`/`content/`/`core/`
- `npm run build` — production bundle must compile
- `npm audit` and a headless-Chrome smoke test (`npm run smoke`) gate
  every push in CI (see `.github/workflows/`)
