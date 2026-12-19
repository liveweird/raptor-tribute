# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/), versions follow [SemVer](https://semver.org/).
Releases are tagged in git and on GitHub.

## [Unreleased]

## [0.2.0] - 2026-12-19

### Added
- Contract-first content layer: Zod schemas for weapons, ships, enemies,
  bosses, props, biomes, upgrades and missions (`content/schemas`).
- Vertical-slice roster data: 8 weapons, 1 ship, 3 enemy types, 1 three-phase
  boss, 2 destructible props, 1 biome ("Cinder Reach"), 7 shop upgrades,
  1 six-wave mission.
- Validated registry (`content/registry`) with unique-id + cross-reference
  checks that fail fast at load time.
- Contract tests pinning registry invariants and schema guards.

## [0.1.0] - 2026-12-19

### Added
- Project scaffold: Vite + TypeScript (strict) + Three.js + Vitest.
- Containerized toolchain: Dockerfile, docker-compose (named volume for
  `node_modules`), devcontainer config — the host machine stays clean.
- Core utilities: seeded RNG (`core/rng`), 2D math + cylinder hitbox helpers
  (`core/math`).
- CI workflow: typecheck + tests + production build on every push.
- Repo hygiene: CHANGELOG, persistent BACKLOG, ROADMAP.

### Tests
- Unit tests for RNG determinism and 2D math helpers.