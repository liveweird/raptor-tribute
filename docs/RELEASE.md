# Release process

Releases are cut by the main session (the one holding the
conversation and making judgement calls) — never by subagents.
Each batch of work ships as its own release:

1. **Verify the gates** — `npm run typecheck`, `npm run lint`,
   `npm run format:check`, `npm run test:coverage`, `npm run build`.
   (`npm run smoke` needs Docker + Chrome and is not run locally.)
2. **Fetch first** — `git fetch origin`. If `origin/master` has
   moved, merge it before committing the batch.
3. **Code commit, then docs commit** — the change itself first
   (`feat:`/`fix:`/`refactor:`/`test:`/`ci:`/`security:`/`docs:`),
   then a `docs: changelog for X.Y.Z` commit carrying the version
   bump and CHANGELOG promotion.
4. **Version bump** — patch for fixes/chores, minor for features or
   new dependencies. Bump `package.json` and promote the
   `[Unreleased]` CHANGELOG section to `## [X.Y.Z] - YYYY-MM-DD`.
5. **Push, tag, rebuild, publish** — `git push origin master`,
   annotated tag `vX.Y.Z`, `docker compose build`, then
   `gh release create vX.Y.Z` with notes extracted from the
   CHANGELOG section for that version.
6. **Confirm** — `npm run version:check` passes (it verifies
   `package.json`, CHANGELOG, and the latest tag agree; it correctly
   fails between the docs commit and the tag), and the GitHub Actions
   CI run on the tag is green.

Rules that make the above safe:

- **Behavior changes to the sim bump `SIM_RULES_VERSION`** and keep
  old behavior behind a `rulesVersion` check — see
  `docs/DETERMINISM.md`.
- Backlog items added by an agent are always `[new]`; only the
  owner promotes them to `[todo]`/`[next]`. Done items are removed;
  history lives in the CHANGELOG and git tags.
- `npm run version:check` runs in CI with `fetch-depth: 0` so the
  guard sees tags.
