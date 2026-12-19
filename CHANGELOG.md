# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/), versions follow [SemVer](https://semver.org/).
Releases are tagged in git and on GitHub.

## [Unreleased]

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