# Releasing

`@byterm/agc-sdk` and `@byterm/agc-cli` are versioned **in lockstep** — they
always share one version and are published together. The CLI depends on the SDK
via `@byterm/agc-sdk: workspace:^`, which pnpm rewrites to `^<version>` at
publish time.

Both are published as **public, scoped** npm packages under the `byterm` org.

Publishing runs in GitHub Actions
([`publish.yml`](.github/workflows/publish.yml)) when a `v*` tag is pushed. It
uses npm **trusted publishing** (OIDC), so there is no npm token to store or
rotate.

## One-time setup

Each package must trust the workflow. Someone with publish rights to the
`byterm` org and 2FA enabled runs this once per package (needs npm >= 11.15):

```bash
npm login
npx npm@latest trust github @byterm/agc-sdk --repo bymyterm/agc-ts --file publish.yml --allow-publish
npx npm@latest trust github @byterm/agc-cli --repo bymyterm/agc-ts --file publish.yml --allow-publish
```

Or on npmjs.com: package → Settings → Trusted publishing. npm drops a new
configuration that hasn't published within 2 days. The workflow's file name and
each package's `repository.url` must keep matching, or publishing fails.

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
   pnpm typecheck
   pnpm test
   node packages/cli/dist/index.js --version
   ```

3. **Preview the tarballs** (verify contents and that the workspace link is
   rewritten to a real range):

   ```bash
   pnpm --filter @byterm/agc-sdk pack --pack-destination /tmp
   pnpm --filter @byterm/agc-cli pack --pack-destination /tmp
   # inspect: @byterm/agc-cli's package.json should show  "@byterm/agc-sdk": "^0.2.0"
   ```

4. **Commit, tag and push.** The tag starts the publish workflow:

   ```bash
   git commit -am "Release v0.2.0"
   git tag -a v0.2.0 -m "Release v0.2.0"   # annotated — lightweight tags are NOT pushed by --follow-tags
   git push --follow-tags
   gh run watch                            # follow the publish
   ```

   The workflow checks that the tag matches all three versions, builds, tests, and
   publishes the SDK, then the CLI. If it fails partway, fix the cause and re-run
   it: versions already on npm are skipped.

### Publishing by hand

Only if Actions is unavailable. Needs npm auth with publish rights to `byterm`:

```bash
pnpm release            # = pnpm build && pnpm -r publish
# prerelease (1.0.0-rc.1, …): pnpm build && pnpm -r publish --tag next
```

## ⚠️ Never run `npm publish` in a package directory

The `workspace:^` dependency is only understood by pnpm. **`pnpm publish` /
`pnpm pack` rewrite it** to a real semver range (`^0.2.0`); plain
`npm publish` / `npm pack` leave the literal string `workspace:^` in the
tarball, producing a broken package that cannot be installed. (The workflow runs
`npm publish` on tarballs that pnpm has already packed, which is safe.)

## Versioning policy

- Pre-1.0: minor bumps (`0.x`) may include breaking changes; patch bumps are
  fixes.
- Stable releases publish to the `latest` dist-tag; prereleases (`-rc.N`, …)
  publish to `next` so `npm i` never installs them by default.
- The `prepublishOnly` hook in each package runs `clean && build`, so `dist/`
  is always fresh in the published tarball.
- `dist/` and `node_modules/` are gitignored; each package publishes only
  `dist`, `README.md`, and `LICENSE` (see its `files` field).
