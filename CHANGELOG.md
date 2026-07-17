# Changelog

All notable changes to `@byterm/agc-sdk` and `@byterm/agc-cli`, which are
versioned in lockstep (one version covers both). Format follows
[Keep a Changelog](https://keepachangelog.com/); pre-1.0, minor bumps may
include breaking changes.

## [0.1.2] - 2026-07-17

### Fixed

- Docs only: removed real app identifiers from the CLI README examples. The
  short-lived 0.1.0/0.1.1 releases were unpublished; code is identical to
  0.1.1.

## [0.1.1] - 2026-07-17

### Added

- Confirmation guards (`-y, --yes`) on destructive commands: `app submit`,
  `app cancel-review`, `app off-shelf`, `test submit`, `test stop`.
  **Note:** non-interactive/scripted use of these commands now requires
  `--yes`.
- `release run` compile-wait overrides: `--no-wait`, `--poll-interval`,
  `--wait-timeout`, `--initial-delay`.
- Uniform `-d, --data` help documenting inline / `@file` / stdin input forms.

### Fixed

- Config-file `site` was dead code — the `--site` flag default shadowed it.
- `agc --version` now reads the version from package.json (no drift).
- Integer flags are validated (NaN / out-of-range rejected with usage errors).
- `test invite`, `cert apply`, `profile apply` show their results in human mode.
- `auth token --json` masks the sub-account PII.
- Windows file-name handling in `test add-package`.

## [0.1.0] - 2026-07-17

First public release.

- `@byterm/agc-sdk`: typed AppGallery Connect API client with Service Account
  auth (PS256 JWT, automatic caching/refresh), covering the Publishing,
  Provisioning, Testing, Reports, Upload Management and Domain Management API
  groups.
- `@byterm/agc-cli`: `agc` command-line tool — formatted tables or
  single-document `--json` output, secret/PII masking on by default,
  config-file release/test workflows (`.agc/release.ts`, `.agc/test.ts`), and
  confirmation guards on destructive commands.
