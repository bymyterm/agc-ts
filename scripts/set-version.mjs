#!/usr/bin/env node
/**
 * Lockstep version bump: set the same version on the workspace root and every
 * publishable package. The CLI depends on the SDK via `workspace:^`, so that
 * link needs no editing — pnpm rewrites it to `^<version>` at publish time.
 *
 * Usage: node scripts/set-version.mjs <semver>
 *        pnpm version:set 0.2.0
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version ?? '')) {
  console.error('usage: node scripts/set-version.mjs <semver>   (e.g. 0.2.0 or 1.0.0-rc.1)');
  process.exit(1);
}

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const files = ['package.json', 'packages/sdk/package.json', 'packages/cli/package.json'];

for (const rel of files) {
  const path = join(root, rel);
  const pkg = JSON.parse(readFileSync(path, 'utf8'));
  const prev = pkg.version;
  pkg.version = version;
  writeFileSync(path, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`${rel}: ${prev} → ${version}`);
}

console.log('\nNext: pnpm install && pnpm build && pnpm -r publish');
