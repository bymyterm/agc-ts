# Releasing

`agc-sdk` and `agc-cli` are versioned **in lockstep** — they always share one
version and are published together. The CLI depends on the SDK via
`agc-sdk: workspace:^`, which pnpm rewrites to `^<version>` at publish time.

Both are published as **public, unscoped** npm packages.

## Prerequisites

- Logged in to npm with publish rights: `npm whoami` (else `npm login`).
- The names `agc-sdk` and `agc-cli` must be available (or already yours) on npm.
- A clean working tree on the release commit.

## Steps

1. **Bump the version** (root and both packages, together):

   ```bash
   pnpm version:set 0.2.0        # or 1.0.0-rc.1, etc.
   pnpm install                  # refresh the lockfile
   ```

2. **Build and sanity-check:**

   ```bash
   pnpm build
   pnpm -r typecheck
   node packages/cli/dist/index.js --version
   ```

3. **Preview the tarballs** (verify contents and that the workspace link is
   rewritten to a real range):

   ```bash
   pnpm --filter agc-sdk pack --pack-destination /tmp
   pnpm --filter agc-cli pack --pack-destination /tmp
   # inspect: agc-cli's package.json should show  "agc-sdk": "^0.2.0"
   ```

4. **Publish** (pnpm publishes in dependency order — SDK first, then CLI):

   ```bash
   pnpm release            # = pnpm build && pnpm -r publish
   # first release of a package may need: pnpm -r publish --access public
   # to bypass git cleanliness checks:    pnpm -r publish --no-git-checks
   ```

5. **Tag and push:**

   ```bash
   git commit -am "Release v0.2.0"
   git tag v0.2.0
   git push --follow-tags
   ```

## ⚠️ Always publish with pnpm, never `npm publish`

The `workspace:^` dependency is only understood by pnpm. **`pnpm publish` /
`pnpm pack` rewrite it** to a real semver range (`^0.2.0`); plain
`npm publish` / `npm pack` leave the literal string `workspace:^` in the
tarball, producing a broken package that cannot be installed.

## Versioning policy

- Pre-1.0: minor bumps (`0.x`) may include breaking changes; patch bumps are
  fixes.
- The `prepublishOnly` hook in each package runs `clean && build`, so `dist/`
  is always fresh in the published tarball.
- `dist/` and `node_modules/` are gitignored; each package publishes only
  `dist`, `README.md`, and `LICENSE` (see its `files` field).

## TODO before first publish

- Set a `repository` (and `homepage`/`bugs`) field in both `package.json` files
  once the code has a git remote — npm shows a warning without it.
