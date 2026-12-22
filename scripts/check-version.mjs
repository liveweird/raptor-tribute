/* global console, process */
/**
 * Release-process guard: package.json, CHANGELOG.md, and the latest git
 * tag must all name the same version. The version is bumped in the same
 * commit as its CHANGELOG heading, so this holds between releases too —
 * a mismatch means a release step was skipped.
 *
 * The tag check is skipped when no tags are fetched locally (e.g. a
 * shallow checkout); CI uses fetch-depth: 0 so it always runs there.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
const heading = changelog.match(/^## \[(\d+\.\d+\.\d+)\]/m)?.[1];

let failed = false;
if (heading !== pkgVersion) {
  console.error(
    `version drift: package.json is ${pkgVersion} but the latest CHANGELOG heading is ${heading ?? '(none)'}`,
  );
  failed = true;
}

let tags = [];
try {
  tags = execFileSync('git', ['tag', '--list', 'v*'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
} catch {
  // Not a git checkout: skip the tag check.
}
if (tags.length > 0) {
  const latestTag = tags
    .map((t) => t.slice(1))
    .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
  if (latestTag && latestTag !== pkgVersion) {
    console.error(
      `version drift: package.json is ${pkgVersion} but the latest tag is v${latestTag}`,
    );
    failed = true;
  }
}

if (failed) process.exit(1);
console.log(`version check ok: ${pkgVersion}`);
