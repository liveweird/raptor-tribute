# Raptor Tribute

A 3D top-down vertical shoot-'em-up in the spirit of _Raptor: Call of the
Shadows_ and _Tyrian_, running directly in the browser. Personal indie
project: snappy game feel, modern lighting/VFX, clean hackable code.

**Stack:** TypeScript (strict) · Vite · Three.js · Web Audio API · Vitest · Zod
**Sim model:** fixed 60 Hz headless simulation, fully decoupled from rendering.
Single-player first; inputs are structured by `player_id` so local co-op drops in later.

## Deploy (production image)

A multi-stage production image builds the bundle in Node and serves it via
nginx — no dev server involved:

```sh
docker compose up -d game        # → http://localhost:8787
RT_GAME_PORT=9000 docker compose up -d game   # pick any free port
```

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

## Controls (player 1)

| Action      | Keys                |
| ----------- | ------------------- |
| Move        | `WASD` / arrow keys |
| Fire (hold) | `Space` / `J`       |
| Confirm     | `Enter`             |
| Pause       | `P` / `Esc`         |
| Mute        | `M`                 |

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

## Quality gates

- `npm run typecheck` — strict TypeScript, zero `any` in module boundaries
- `npm test` — Vitest pyramid: unit (math/economy) → integration (sim smoke)
  → contract (schema + cross-reference validation of every registry)
- `npm run build` — production bundle must compile
- CI runs all three on every push (containerized, see `.github/workflows/`)
