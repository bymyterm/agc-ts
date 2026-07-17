# Releasing

`@byterm/agc-sdk` and `@byterm/agc-cli` are versioned **in lockstep** — they
always share one version and are published together. The CLI depends on the SDK
via `@byterm/agc-sdk: workspace:^`, which pnpm rewrites to `^<version>` at
publish time.

Both are published as **public, scoped** npm packages under the `byterm` org.

## Prerequisites

- npm auth with publish rights: `npm whoami`, or a **granular access token
  with 2FA-bypass** configured in `~/.npmrc` (required when the account
  enforces 2FA for publish — the interactive OTP prompt breaks
  `pnpm -r publish`).
- Your npm account must be a member of the **`byterm` org** with publish
  permission (both packages publish under the `@byterm` scope).
- A clean working tree on the release commit.

## Steps

1. **Bump the version** (root and both packages, together), and document it:

   ```bash
   pnpm version:set 0.2.0        # or 1.0.0-rc.1, etc.
   pnpm install                  # refresh the lockfile
   ```

   `version:set` refuses versions `<=` the current one and versions that
   already exist on npm. Add a `CHANGELOG.md` entry under the new version.

2. **Build and sanity-check:**

   ```bash
   pnpm build
   pnpm -r typecheck
   node packages/cli/dist/index.js --version
   ```

3. **Preview the tarballs** (verify contents and that the workspace link is
   rewritten to a real range):

   ```bash
   pnpm --filter @byterm/agc-sdk pack --pack-destination /tmp
   pnpm --filter @byterm/agc-cli pack --pack-destination /tmp
   # inspect: @byterm/agc-cli's package.json should show  "@byterm/agc-sdk": "^0.2.0"
   ```

4. **Publish** (pnpm publishes in dependency order — SDK first, then CLI):

   ```bash
   pnpm release            # = pnpm build && pnpm -r publish
   # prerelease (1.0.0-rc.1, …): keep it off `latest` —
   pnpm build && pnpm -r publish --tag next
   # to bypass git cleanliness checks:    pnpm -r publish --no-git-checks
   ```

5. **Tag and push.** Publish deliberately happens *before* the commit/tag, so
   a failed publish never leaves a version tag pointing at unpublished code:

   ```bash
   git commit -am "Release v0.2.0"
   git tag -a v0.2.0 -m "Release v0.2.0"   # annotated — lightweight tags are NOT pushed by --follow-tags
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
- Stable releases publish to the `latest` dist-tag; prereleases (`-rc.N`, …)
  publish to `next` so `npm i` never installs them by default.
- The `prepublishOnly` hook in each package runs `clean && build`, so `dist/`
  is always fresh in the published tarball.
- `dist/` and `node_modules/` are gitignored; each package publishes only
  `dist`, `README.md`, and `LICENSE` (see its `files` field).
