# Changelog

All notable changes to `@byterm/agc-sdk` and `@byterm/agc-cli`, which are
versioned in lockstep (one version covers both). Format follows
[Keep a Changelog](https://keepachangelog.com/); pre-1.0, minor bumps may
include breaking changes.

## [0.11.0] - 2026-12-31

### Added

- `.agc/test.*` takes a `review` block (`remark`, `testUserName`,
  `testUserPassword`), saved on the test version before it is submitted.
- `agc app release-time` reschedules a version, or releases it on approval.
- `agc app delete-language` removes a language from the store listing.
- `agc app update-info --privacy-url` sets the privacy policy URL.
- `agc device delete`.
- `agc agreement list | create | update | submit` for privacy policies and user
  agreements hosted by Huawei. It refuses data copied from masked output.
- SDK: types for the on-shelf-time, agreement and device-delete calls.
- An automated test suite (`pnpm test`), run in CI and before publishing.

### Fixed

- The root `pnpm clean` script failed with pnpm 11.

## [0.10.0] - 2026-12-30

### Added

- `agc test info <appId> <versionId>` shows a test version's state, package,
  test window, groups and share link, plus a ready-to-send invitation link
  (share link + invitation code) for each usable code of its groups. SDK: `AppInfoResponse` now types
  `openTestInfo`.
- `agc test rename-group` and `agc test delete-code` (SDK: `testing.updateGroup`
  and `testing.deleteInvitationCode`).
- Plain options for commands that only took JSON: `test create-group --name`,
  `test invite --group --days --limit`, `test groups --page --page-size`.

### Changed

- `test create-group` prints the new group's id, and `test invite-code` shows a
  table with status, validity and invitations left.

## [0.9.0] - 2026-12-30

### Added

- `agc test create` / `agc test run` support invitation and public tests:
  `--type invitation|public`, test window (`--start`/`--end`), `--group-ids`,
  `--no-notify`, `--no-self-check`, `--countries`, `--install-limit`, and the
  compile-wait flags, with matching `.agc/test.*` keys. Settings are validated
  before the first API call, and by `agc test validate`.
- Phased releases: `--phased <description>` on `agc app submit` and
  `agc release create / run` (config key `phased`), and `agc app phased` to
  pause, resume, speed up or complete one.
- Tester feedback: `agc test feedback / feedback-filters / delete-feedback`,
  and SDK `testing.listFeedback` / `listFeedbackFilters` / `deleteFeedback`.

### Changed

- The test workflow requires a description (`--desc` / `desc`), as AGC does, and
  defaults to an invitation test.
- **Breaking (CLI):** `report analytics`, `report export` and all `domain`
  commands take `<appId>` as an argument; `domain get / set` require
  `--category server|business`.
- **Breaking (SDK):** `appId` is now the first argument of the analytics
  `reports` methods, all `domain` methods, and the agreement, qualification,
  VoC, fingerprint and ACL methods. `addFingerprint` / `deleteFingerprint` are
  now `addFingerprints` / `deleteFingerprints`; `getVerifyFile` returns the
  file's text; the multipart upload methods take their query parameters.

### Fixed

- The test workflow now waits for the package to compile and binds it to the
  test version. Previously it was uploaded but never bound, so the version
  had no package when submitted.
- Test group and invitation-code calls now fail on a non-zero `rtnCode` instead
  of reporting success.
- The calls listed as breaking above did not send the app id (or, for
  multipart uploads, the upload ids) where the AGC docs require it.
  `applyAgeRating` now sends `appId` as a header instead of a query parameter.
- `app versions` and `app info --release-type 6` label test versions with test
  states (state 0 is "testing", not "released"), and all documented states now
  have labels.

## [0.8.1] - 2026-09-17

### Added

- Store comments support: `agc comments list / ratings / detail / reply`.
  `list` filters by time window (capped at the API's 180-day limit), country,
  star rating, app version, reply state, language and keyword, with
  pagination; `ratings` shows per-country stats (average, distribution) plus
  rating-only entries; `detail` shows one review with its reply thread;
  `reply` publishes a public store reply (confirmation-guarded, `--yes` to
  skip). All endpoints use API Client auth — this also explains the earlier
  `205524993 client token auth failed` when calling them with a Service
  Account JWT. SDK: new `CommentsResource` with typed models (`ReviewInfo`,
  `AppRating`, `RatingStat`, `ReplyInfo`) and a `rtnCode`-envelope assertion.

### Fixed

- Masking no longer redacts device-model fields (`phoneType` et al.) — only
  actual phone/contact fields are treated as PII.

## [0.8.0] - 2026-09-17

### Added

- PMS (IAP product management) API support: `agc pms` with 21 subcommands
  covering subscription groups, products and promotions CRUD, plus
  activate/deactivate and review submission. The PMS gateway rejects Service
  Account JWTs, so the CLI/SDK gained a second auth scheme — **API Client**
  credentials (OAuth2 `client_credentials` exchange with a cached ~48h access
  token), resolved independently via `--api-client`, `$AGC_API_CLIENT`,
  `./api-client.json` or `~/.agc/api-client.json`. The API Client must be
  team-level (project = N/A) with an administrator role.

### Fixed

- `report crash` / `report freeze` now actually work: the APM metric endpoints
  accept API Client auth only (Service Account JWTs get 401), so the commands
  now load API Client credentials (`--api-client`, `$AGC_API_CLIENT`, or
  `~/.agc/api-client.json`) and send `client_id` + Bearer token. They also
  send the mandatory `packageName` request header via a new required
  `--package-name` option (SDK: `getCrashMetric` / `getAppFreezeMetric` now
  take a single `MetricParams` object with `appId` + `packageName`).

### Removed

- `report crash` / `report freeze`: the `--start-version` / `--end-version`
  flags (they mapped to body fields the API documents don't have; version
  filtering is done via `filters.appVersions` in `--data`).

## [0.7.0] - 2026-08-23

### Added

- The CLI now exposes the full Testing API surface: `test update`,
  `test delete-version`, `test detect-report`, `test open-test`,
  `test promote` (open test → full/phased release), `test delete-group`,
  `test members`, `test add-members`, `test remove-members`, `test notify`,
  `test invite-code` and `test stop-code`. All take typed flags with a
  mutually-exclusive `-d, --data` escape hatch; the destructive ones
  (`delete-version`, `promote`, `delete-group`, `remove-members`, `stop-code`)
  are guarded by the confirmation prompt (`--yes` to skip).
- SDK: the Testing resource methods are now fully typed with request/response
  interfaces derived from the API docs (`UpdateTestVersionBody`,
  `UpdateEffectiveVersionBody`, `UpdateOpenTestBody`, `DetectReportResponse`,
  `CreateTestGroupBody`/`Response`, `ListTestGroupsParams`/`Response`,
  `AddTestMembersBody`, `DeleteTestMembersBody`,
  `ListTestMembersParams`/`Response`, `NotifyTestMembersBody`,
  `GenerateInvitationCodeBody`/`Response`, `StopInvitationCodeBody`,
  `GroupInvitationCodeResponse`, plus the data models `OpenTestInfo`,
  `TestTaskInfo`, `PhasedReleaseInfo`, `VersionExtInfo`, `SimpleGroupInfo`,
  `InvitationCodeInfo`, `TesterInfo`, `PageInfo`, …).

### Fixed

- SDK `deleteMembers` now sends `groupId`/`deleteTesterIds` in the DELETE
  **body** as the API doc specifies (they were previously sent as query
  params); `deleteVersion` sends `versionId` as a query param per the doc.

## [0.6.0] - 2026-08-20

### Added

- `agc release validate` / `agc test validate`: local-only validation of the
  `.agc/release.*` / `.agc/test.*` config files — no AGC calls, no credentials.
  Errors (unknown keys, wrong types, malformed materials, mixed
  screenshot/intro-video orientations, bad `releaseTime`, missing
  `appId`/`packageName`) fail the command; warnings (missing files on disk,
  unknown device types, `submit` without notes, both `appId` and
  `packageName` set) fail it only under `--strict`. Keys starting with `_` are
  exempt from unknown-key checks. `--json` prints
  `{ ok, errors, warnings }` with JSON paths per issue.

## [0.5.0] - 2026-08-20

### Added

- `agc key gen`: local EC key pair (.p12 keystore) + CSR generation via
  `keytool` (PATH or `$JAVA_HOME`), with password from `--password`,
  `$AGC_KEY_PASSWORD`, or a hidden TTY prompt. Runs entirely locally — no AGC
  credentials needed.
- Typed flags for the signing-material commands: `cert apply`
  (`--name`/`--type`/`--csr`/`--out`), `cert list` (`--type`/`--ids`),
  `profile apply` (`--name`/`--type`/`--app-id`/`--cert-id`/`--device-ids`/
  `--acl`/`--out`), `profile list` (`--app-id`/`--id`/`--from`/`--max`).
  `--type` maps `debug`→1 / `release`→2; `-d, --data` remains as a raw escape
  hatch and is mutually exclusive with the typed flags.
- `cert apply --out` / `profile apply --out`: download the issued `.cer` /
  `.p7b` from the returned signed URL (never printed unmasked).
- New destructive commands `cert delete --ids` and `profile delete --id`, both
  guarded by the confirmation prompt (`--yes` to skip), plus
  `profile devices --id --device-ids` to update a profile's test devices.
- SDK: typed cert/profile interfaces (`CertInfo`, `ApplyCertParams`,
  `ApplyCertResponse`, `ListCertsParams`, `ListCertsResponse`,
  `ProvisionInfo`, `ApplyProfileParams`, `ApplyProfileResponse`,
  `ListProfilesParams`, `ListProfilesResponse`, `UpdateProfileDevicesParams`,
  `UpdateProfileDevicesResponse`) — the provisioning methods are now fully
  typed instead of `Record<string, unknown>`.

### Fixed

- `listProfiles` now sends `appId`/`provisionId` as HTTP headers as the API
  requires (they were previously — wrongly — sent as query parameters); only
  pagination stays in the query string.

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
