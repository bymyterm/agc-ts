# Changelog

All notable changes to `@byterm/agc-sdk` and `@byterm/agc-cli`, which are
versioned in lockstep (one version covers both). Format follows
[Keep a Changelog](https://keepachangelog.com/); pre-1.0, minor bumps may
include breaking changes.

## [0.4.1] - 2026-08-06

### Fixed

- Material orientation validation no longer covers `rcmdVideo` / `rcmdPics`:
  recommendation material is inherently 4:3 landscape, so holding it to the
  screenshots/intro-videos rule wrongly rejected valid configs. The check now
  applies only to `screenshots` + `introVideos`, the two lists AGC's rule
  names.
- Schema docs: `rcmdVideo` spec corrected (4:3, 1600×1200 or 1200×900; poster
  ≥960×720) with a note that it is only served for apps in Huawei's
  joint-operation (联运) programs.

## [0.4.0] - 2026-08-05

### Added

- Release config `materials` video support: `introVideos` (store listing
  videos, ≤3 per language/device) and `rcmdVideo` (recommendation video, 1) as
  `{ video, poster }` pairs — uploaded video-first and interleaved as AGC
  requires — plus `rcmdPics` (recommendation images).
- Material orientation: any material value may be wrapped as
  `{ files: …, landscape: true }` (AGC `showType`); screenshots/videos updated
  together for one language/device are validated to share an orientation
  before upload.

## [0.3.0] - 2026-07-25

### Added

- `--envelope` global flag: wraps `--json` output in a stable `{ ok, data }` on
  success / `{ ok, error }` on failure, so an agent can branch on one field
  regardless of which command ran. Default `--json` keeps the raw contract (the
  API response as the top-level document).

### Changed

- **Breaking:** CLI exit codes are now granular — `2` usage error, `3`
  authentication error (missing/invalid credentials, HTTP `401`/`403`), `4`
  network/transport error, `5` AGC business error (`ret.code != 0`); other
  failures remain `1`. Success is still `0` and every failure is still
  non-zero, so `$? -ne 0` checks are unaffected — only code that branched on the
  literal `1` needs updating.
- JSON error payloads (`response`/`body`) are now redacted by default like all
  other output; pass `--no-mask` for the raw values.
- JSON error `error` field now reports the specific `Agc*Error` name (e.g.
  `AgcCredentialsError`) instead of a generic `Error`.

## [0.2.0] - 2026-07-18

### Added

- Release config `languages` block: per-language listing fields (`appName`,
  `appDesc`, `briefInfo`, `newFeatures`) updated via `app-language-info` during
  `release run`. Merged with `notes`; for the same language, `languages` wins.
- Release config `review` block: review-support info (`remark`,
  `testUserName`, `testUserPassword`) applied via `app-info` before the compile
  wait, so the review team sees the test guide / demo account.

### Changed

- `ReleaseSummary.notesLangs` renamed to `languages` (now covers all
  language-info updates, not just notes), and a `reviewUpdated` flag was added
  (lib API).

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
