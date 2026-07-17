#!/usr/bin/env node
/**
 * Lockstep version bump: set the same version on the workspace root and every
 * publishable package. The CLI depends on the SDK via `workspace:^`, so that
 * link needs no editing — pnpm rewrites it to `^<version>` at publish time.
 *
 * Guards:
 *  - the new version must be strictly greater than the current one (npm moves
 *    the `latest` dist-tag to whatever you publish — even an older version);
 *  - the new version must not already exist on npm (best-effort check,
 *    skipped when the registry is unreachable or the name is not yet used).
 *
 * Usage: node scripts/set-version.mjs <semver>
 *        pnpm version:set 0.2.0
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version ?? '')) {
  console.error('usage: node scripts/set-version.mjs <semver>   (e.g. 0.2.0 or 1.0.0-rc.1)');
  process.exit(1);
}

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const files = ['package.json', 'packages/sdk/package.json', 'packages/cli/package.json'];

/** Compare two semver strings per semver §11: -1 / 0 / 1. */
function compareSemver(a, b) {
  const parse = (v) => {
    const [core, pre] = v.split('+')[0].split('-');
    return { nums: core.split('.').map(Number), pre: pre?.split('.') ?? null };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    if (x.nums[i] !== y.nums[i]) return x.nums[i] < y.nums[i] ? -1 : 1;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1; // a release is greater than any of its prereleases
  if (!y.pre) return -1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const pn = /^\d+$/.test(p) ? Number(p) : NaN;
    const qn = /^\d+$/.test(q) ? Number(q) : NaN;
    if (!Number.isNaN(pn) && !Number.isNaN(qn)) {
      if (pn !== qn) return pn < qn ? -1 : 1;
    } else if (!Number.isNaN(pn)) {
      return -1; // numeric identifiers sort below alphanumeric ones
    } else if (!Number.isNaN(qn)) {
      return 1;
    } else if (p !== q) {
      return p < q ? -1 : 1;
    }
  }
  return 0;
}

/** Versions of `name` on npm, or null when that cannot be determined. */
function publishedVersions(name) {
  try {
    const out = execFileSync('npm', ['view', name, 'versions', '--json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 15000,
    });
    const parsed = JSON.parse(out);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return null; // offline, or the name has never been published
  }
}

const pkgs = files.map((rel) => {
  const path = join(root, rel);
  return { rel, path, pkg: JSON.parse(readFileSync(path, 'utf8')) };
});
const current = pkgs[0].pkg.version;

if (compareSemver(version, current) <= 0) {
  console.error(`error: new version ${version} must be greater than the current ${current}.`);
  process.exit(1);
}

for (const name of [pkgs[1].pkg.name, pkgs[2].pkg.name]) {
  const versions = publishedVersions(name);
  if (versions === null) {
    console.warn(`warn: could not check npm for existing versions of ${name} — skipping.`);
    continue;
  }
  if (versions.includes(version)) {
    console.error(`error: ${name}@${version} already exists on npm.`);
    process.exit(1);
  }
}

for (const { rel, path, pkg } of pkgs) {
  pkg.version = version;
  writeFileSync(path, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`${rel}: ${current} → ${version}`);
}

console.log('\nNext:');
console.log('  1. add a CHANGELOG.md entry');
console.log('  2. pnpm install && pnpm build && pnpm -r typecheck');
console.log(
  version.includes('-')
    ? '  3. pnpm build && pnpm -r publish --tag next   # prerelease — keep it off latest'
    : '  3. pnpm release',
);
