# Workflows

The `agc` CLI wraps the individual AppGallery Connect API calls into two
end-to-end **workflows** for the tasks you run most often:

- [`release create`](#release-workflow) — publish a production release
- [`test create`](#test-workflow) — create a test (beta) version

Each workflow can be driven two ways:

- **Config file** (recommended for a project) — a typed
  [`.agc/release.ts` / `.agc/test.ts`](#config-files-agcreleasets--agctestts) run
  with `agc release run` / `agc test run`.
- **Imperative flags** — `agc release create <appId> <file> [flags]`, handy for
  one-offs and CI scripts.

Both are thin choreography over the same primitives you can call by hand
(`upload`, `app update-package`, `app submit`, `test new-version`, …). They exist
so you don't have to script the ordering, the ID plumbing, and the
wait-for-compile polling yourself.

## Design principles

- **Prepare by default, submit explicitly.** Submitting sends the build to
  Huawei review — an outward-facing action you'd otherwise undo with
  `cancel-review`. So a bare `create` runs every step *except* submit; you add
  `--submit` to actually submit.
- **stdout is for the result, stderr is for progress.** Step-by-step progress
  streams to **stderr**; the final summary object goes to **stdout**. With
  `--json` you therefore still get exactly one parseable JSON document on
  stdout, and progress lines are suppressed.
- **Each step prints the ID it produced.** If a run fails partway, the summary
  (or the last progress line) tells you the `objectId` / `packageId` /
  `versionId` reached, so you can resume with the low-level commands.
- **Non-zero exit on failure**, including a compile failure or a wait timeout.

## Prerequisites

1. A Service Account credential file, resolvable by the CLI (see the
   [CLI README](packages/cli/README.md#authentication)).
2. The **app already exists** in AGC — neither workflow creates the app. Use
   `agc create-appid` or the AGC console first, and note the `appId`
   (`agc app appid <packageName>` resolves a package name to its id).
3. For a production release, the app's **content rating** must already be set
   (in the AGC console, or via the SDK's `publishing.applyAgeRating`) or submit
   will be rejected.
4. The Service Account's **role must grant the relevant API group**. Publishing
   and Testing are separate permissions; a Testing call with a Publishing-only
   account returns `205524993 "client token auth failed"`.

---

## Config files (`.agc/release.ts` / `.agc/test.ts`)

Instead of passing many flags, a project keeps its release/test definition as a
typed config file. Import the `define*` helper from `@byterm/agc-cli` for full
autocomplete and type-checking:

```ts
// .agc/release.ts
import { defineRelease } from '@byterm/agc-cli';

export default defineRelease({
  packageName: 'com.example.app',        // or appId
  file: './build/entry.app',
  languages: {                            // listing text + update notes per language
    'zh-CN': { newFeatures: '修复若干已知问题，提升稳定性。' },
    'en-US': { newFeatures: 'Bug fixes and stability improvements.', appDesc: '…' },
  },
  review: {                               // test guide / demo account for the review team
    remark: 'Test guide: open Settings, tap Version 3 times, …',
    // testUserName / testUserPassword — if the app requires a login
  },
  materials: {
    icon: { 'zh-CN': { 4: './store/icon.png' } },
    screenshots: {
      'zh-CN': { 4: ['./store/zh/1.png', './store/zh/2.png'] },
      'en-US': { 4: ['./store/en/1.png', './store/en/2.png'] },
    },
    introVideos: {                          // store videos: ≤3 pairs, video+poster interleaved
      'zh-CN': { 4: [{ video: './store/v1.mp4', poster: './store/v1.png' }] },
    },
  },
  compile: { initialDelay: 120 },
  submit: false,                          // safe default; --submit overrides
});
```

```ts
// .agc/test.ts
import { defineTest } from '@byterm/agc-cli';

export default defineTest({
  packageName: 'com.example.app',
  file: './build/entry.app',
  type: 'invitation',                     // or 'public'
  desc: 'beta build',                     // required, max 50 characters
  startTime: '2026-08-01T00:00:00+08:00', // epoch ms or ISO 8601
  endTime: '2026-08-31T00:00:00+08:00',
  groupIds: ['761e…08'],                  // invitation tests; see `agc test groups`
  review: { remark: 'Tap Start to …' },   // note / demo account for the review team
  submit: false,
});
```

Run them:

```bash
agc release run                 # loads .agc/release.ts (or .mjs/.js/.json)
agc release run --submit        # override: submit for review
agc release run --config .agc/staging.release.ts
agc test run --submit
```

Details:

- **Formats & lookup.** `agc release run` searches `.agc/release.{ts,mts,cts,mjs,cjs,js,json}`
  (first match wins), or use `--config <path>`. TypeScript is loaded directly
  via [jiti](https://github.com/unjs/jiti) — no build step. The file must
  `export default` the config.
- **`appId` vs `packageName`.** Give either; a `packageName` is resolved to its
  appId automatically.
- **File paths** (`file`, `materials`) are resolved relative to the current
  working directory (run from the project root).
- **Flag overrides.** `--submit` / `--skip-submit`, the compile-wait flags
  (`--no-wait`, `--poll-interval`, `--wait-timeout`, `--initial-delay`),
  `--release-time` / `--phased` (release) and `--desc` / `--start` / `--end` (test) override
  the config; `--site` overrides `config.site`.
- **Materials.** Each path under `materials.icon` / `materials.screenshots` /
  `materials.rcmdPics` is uploaded and bound via `app-file-info`, keyed by
  language → numeric `deviceType` (e.g. `4` = phone). `screenshots` values may
  be a single path or an ordered array. `materials.introVideos` (≤3 per
  language/device) and `materials.rcmdVideo` (exactly 1) take
  `{ video, poster }` pairs — AGC requires each video immediately followed by
  its poster, which the CLI interleaves for you. Wrap any value as
  `{ files: …, landscape: true }` to switch orientation (AGC `showType`);
  materials updated together for one language/device must share an
  orientation, which the CLI validates before uploading. Videos are read into
  memory for upload — keep them under AGC's 500MB limit.
- **Languages & notes.** `languages` updates per-language listing fields
  (`appName`, `appDesc`, `briefInfo`, `newFeatures`) via `app-language-info`
  before the compile wait. `notes` remains as a `newFeatures`-only shorthand (a
  plain string uses `notesLang`, else the app's default language); when both
  target the same language, the `languages` fields win.
- **Review info.** `review.remark` / `testUserName` / `testUserPassword` are
  written via `app-info` (AGC `appRemark`, …) so the review team has the test
  guide and demo account. Applied even with `submit: false`, so a later manual
  submit is ready to go. Test configs take the same block, saved on the test
  version itself (`extInfo`). AGC documents it for public tests only, but also
  stores the remark on invitation tests. Self-test videos (功能自测视频) have no
  documented API for tests: add them on the AGC website.
- **Config = flags.** `release run` and `release create` share one engine, so
  the [steps](#release-workflow) and [safety model](#design-principles) are
  identical; the config file just supplies the same values.

### Config reference

`ReleaseConfig`: `appId?` · `packageName?` · `file` · `fileName?` ·
`cnMainland?` · `notes?` (string or `{ [lang]: string }`) · `notesLang?` ·
`languages?` (`{ [lang]: { appName?, appDesc?, briefInfo?, newFeatures? } }`) ·
`review?` (`{ remark?, testUserName?, testUserPassword? }`) ·
`materials?` (`{ icon?, screenshots?, introVideos?, rcmdVideo?, rcmdPics? }`) ·
`releaseTime?` · `phased?` (phased-release description) · `submitBody?` ·
`submit?` · `compile?` (`{ wait?, initialDelay?, pollInterval?, timeout? }`) ·
`site?`

`TestConfig`: `appId?` · `packageName?` · `file` · `fileName?` · `cnMainland?` ·
`type?` (`'invitation' | 'public'`) · `desc` · `startTime?` · `endTime?` ·
`groupIds?` · `notify?` · `selfCheck?` · `countries?` · `installLimit?` ·
`review?` (`{ remark?, testUserName?, testUserPassword? }`) ·
`compile?` · `releaseType?` · `testType?` · `distributeMode?` · `submit?` · `site?`

---

## Release workflow

```
agc release create <appId> <file> [--submit]
```

### What it does

| Step | Action | Underlying call |
| --- | --- | --- |
| 1 | Upload the package file, computing its SHA-256 | `GET publish/v2/upload-url/for-obs` + PUT to the returned URL |
| 2 | Bind the uploaded file to the app → `packageId` | `PUT publish/v3/app-package-info?appId=` |
| 3 | *(if `languages`/`notes`)* Update per-language listing text / update notes | `PUT publish/v3/app-language-info?appId=` |
| 4 | *(if `review`)* Set review-support info (`appRemark`, demo account) | `PUT publish/v3/app-info?appId=` |
| 5 | *(if `materials`)* Upload + bind icons/screenshots | `GET publish/v2/upload-url/for-obs` + `PUT publish/v3/app-file-info?appId=` |
| 6 | Wait until the package finishes compiling/parsing | poll `GET publish/v3/package/compile/status` |
| 7 | *(with `--submit`)* Submit the app for review | `POST publish/v3/app-submit?appId=` |

AGC parses uploaded packages asynchronously and advises waiting ~2 minutes
before submitting. Step 6 polls the package's `successStatus` until it is
**ready**:

| `successStatus` | Meaning | Workflow behavior |
| --- | --- | --- |
| `1` | parsing | keep polling |
| `0` | ready | proceed |
| `2` | failed | abort with a non-zero exit |

### Options

| Option | Default | Description |
| --- | --- | --- |
| `--submit` | off | Submit for review after compile (otherwise stop) |
| `--release-time <t>` | — | Scheduled release time, UTC `yyyy-MM-ddTHH:mm:ssZZ` (omit = release immediately on approval) |
| `--phased <description>` | — | Release in phases over 7 days; control it afterwards with `agc app phased` |
| `--name <fileName>` | file's basename | Override the file name sent to AGC |
| `--cn-mainland <0\|1>` | — | `chineseMainlandFlag` (required if the developer is registered outside mainland China) |
| `--no-wait` | waits | Skip step 3 entirely |
| `--initial-delay <s>` | `0` | Delay before the first compile poll — set `~120` to match AGC's advice |
| `--poll-interval <s>` | `15` | Seconds between compile polls |
| `--wait-timeout <s>` | `600` | Give up (non-zero exit) after this long |
| `-d, --data <json>` | — | Extra fields merged into the submit body |

### Examples

```bash
# Prepare a release: upload, bind, wait for compile — but do NOT submit.
agc release create 1234567890 ./entry.app --initial-delay 120

# Full release, submitted immediately on approval.
agc release create 1234567890 ./entry.app --submit

# Full release, scheduled for a specific time.
agc release create 1234567890 ./entry.app --submit \
  --release-time 2026-08-01T00:00:00+0800

# Machine-readable: one JSON summary on stdout, progress on stderr.
agc release create 1234567890 ./entry.app --submit --json
```

### Output

Human mode streams progress to stderr and prints a summary table on stdout:

```
→ Uploading ./entry.app…
→ Binding package (objectId CN/2026…/entry.app)…
→ Waiting for package to compile…
→   …15s: 5678…=parsing
→   …30s: 5678…=ready
→ Submitting for review…
┌──────────────┬───────────────────────────┐
│ appId        │ 1234567890       │
│ objectId     │ CN/2026…/entry.app        │
│ packageId    │ 5678…                     │
│ compileState │ ready                     │
│ submitted    │ true                      │
└──────────────┴───────────────────────────┘
✓ Release submitted for review.
```

With `--json`, stdout is just:

```json
{
  "appId": "1234567890",
  "objectId": "CN/2026…/entry.app",
  "packageId": "5678…",
  "compileState": "ready",
  "releaseTime": null,
  "submitted": true
}
```

### Equivalent manual steps

```bash
oid=$(agc upload 1234567890 ./entry.app --json | jq -r .objectId)
pkg=$(agc app update-package 1234567890 -d "{\"fileName\":\"entry.app\",\"objectId\":\"$oid\"}" --json | jq -r .packageId)
# wait ~2 min, then poll until successStatus = 0
agc app compile-status 1234567890 "$pkg"
agc app submit 1234567890 --release-time 2026-08-01T00:00:00+0800
```

---

## Test workflow

```
agc test create <appId> <file> --desc <text> [--type invitation|public] [--submit]
```

### What it does

| Step | Action | Underlying call |
| --- | --- | --- |
| 1 | Create a draft test version → `versionId` | `POST publish/v2/test/app/version?appId=` |
| 2 | Upload the package file | upload URL + PUT (as in the release flow) |
| 3 | Add the package → `packageId` | `POST publish/v2/test/version/pkg?appId=` |
| 4 | Wait for the package to compile | `GET publish/v3/package/compile/status` (polled) |
| 5 | Bind the package, test settings and *(if `review`)* reviewer note to the version | `PUT publish/v2/test/app/version?appId=` |
| 6 | *(with `--submit`)* Submit the test version | `POST publish/v2/test/app/version/submit?appId=` |

Settings are checked before the first call, so a bad flag never leaves a draft
behind. Listing info is inherited from the live or most recent test version.

**Invitation tests** go to the members of the groups in `--group-ids`. Set those
up first with `test create-group` and `test add-members` (see the
[CLI README](packages/cli/README.md#test-testing)). **Public tests** take
`--countries` and `--install-limit` instead.

### Options

| Option | Default | Description |
| --- | --- | --- |
| `--submit` | off | Submit the test version after binding (otherwise stop) |
| `--release-type <n>` | `6` | Release type (`6` = HarmonyOS test) |
| `--type <type>` | `invitation` | `invitation` or `public` |
| `--test-type <n>` | — | Raw AGC test type (`3` = invitation, `4` = public); prefer `--type` |
| `--desc <text>` | *required* | Version description (max 50 characters) |
| `--start <time>` / `--end <time>` | — | Test window, epoch ms or ISO 8601; set both |
| `--group-ids a,b` | — | Invitation: groups to distribute to (needs a window) |
| `--no-notify` | notify | Don't notify testers (needs a window) |
| `--no-self-check` | check | Invitation: skip the store-listing self-check |
| `--countries CN,DE` | — | Public: distribution countries |
| `--install-limit <n>` | AGC: 100000 | Public: install cap (needs a window) |
| `--no-wait` | wait | Skip the compile wait; the package stays unbound, so not with `--submit` |
| `--poll-interval` / `--wait-timeout` / `--initial-delay <s>` | `15` / `600` / `0` | Compile-wait tuning |
| `--distribute-mode <n>` | `1` | Package distribution mode |
| `--name <fileName>` | file's basename | Override the uploaded file name |
| `--cn-mainland <0\|1>` | — | `chineseMainlandFlag` |

### Examples

```bash
# Prepare a test version (everything but submit).
agc test create 1234567890 ./entry.app --desc "beta build"

# Invitation test for one group, submitted for review.
agc test create 1234567890 ./entry.app --desc "beta build" --group-ids 761e…08 \
  --start 2026-08-01T00:00:00+08:00 --end 2026-08-31T00:00:00+08:00 --submit

# Public test in two countries, capped at 5000 installs.
agc test create 1234567890 ./entry.app --type public --desc "open beta" \
  --countries CN,DE --install-limit 5000 \
  --start 2026-08-01T00:00:00+08:00 --end 2026-08-31T00:00:00+08:00 --submit
```

### Output

`--json` summary on stdout:

```json
{
  "appId": "1234567890",
  "versionId": "1991…",
  "testType": 3,
  "objectId": "CN/2026…/entry.app",
  "packageId": "1426…",
  "compileState": "ready",
  "packageBound": true,
  "submitted": false
}
```

To check what AGC stored (state, package, window, groups):

```bash
agc test info 1234567890 1991…
```

### Equivalent manual steps

```bash
vid=$(agc test new-version 1234567890 -d '{"releaseType":6,"testType":3,"testDesc":"beta"}' --json | jq -r .versionId)
pkg=$(agc test add-package 1234567890 ./entry.app --json | jq -r '.pkgVersion[0]')
agc app compile-status 1234567890 "$pkg"     # repeat until successStatus is 0
agc test update 1234567890 --version-id "$vid" --pkg-id "$pkg"
agc test submit 1234567890 "$vid"
```

---

## Using the workflows from the SDK

The CLI orchestration is intentionally thin — you can reproduce it with the SDK.
The one reusable helper is `waitForPackageCompile`:

```ts
import { AgcClient, PackageCompileState } from '@byterm/agc-sdk';

const agc = AgcClient.fromFile('./key.private.json');

// Release: upload → bind → wait → submit
const { objectId } = await agc.upload.uploadFile({ appId, filePath: './entry.app' });
const { packageId } = await agc.publishing.updatePackageInfo(appId, {
  fileName: 'entry.app',
  objectId,
});
await agc.publishing.waitForPackageCompile(
  { appId, pkgIds: packageId! },
  { initialDelayMs: 120_000, pollIntervalMs: 15_000, timeoutMs: 600_000,
    onPoll: (states) => console.log(states.map((s) => s.successStatus)) },
);
await agc.publishing.submitPublish({ appId });

// Test: create → upload → add package → wait → bind → submit
const { versionId } = await agc.testing.createVersion(appId, {
  releaseType: 6, testType: 3, testDesc: 'beta', onshelfSelfDetect: 1,
});
const { pkgVersion } = await agc.testing.addPackage(appId, { distributeMode: 1, file: { fileName: 'entry.app', objectId } });
const pkgId = pkgVersion![0];
await agc.publishing.waitForPackageCompile({ appId, pkgIds: pkgId });
await agc.testing.updateVersion(appId, { versionId: versionId!, pkgId });
await agc.testing.submitVersion(appId, versionId!);
```

`waitForPackageCompile` resolves with the final package states, throws on a
`PackageCompileState.Failed` package, and throws on timeout.

---

## Troubleshooting

| Symptom | Cause & fix |
| --- | --- |
| `205524993 client token auth failed` | The Service Account's role doesn't cover that API group (e.g. Testing). Grant the role in AGC, or use an account that has it. |
| `Timed out … waiting for package compile` | Large package or slow parsing. Raise `--wait-timeout`, or add `--initial-delay 120` so the first poll happens after AGC has started parsing. |
| `Package compile failed …` | AGC rejected the package (bad signing, wrong bundle, etc.). Inspect it in the AGC console; fix and re-run. |
| Submit rejected for a fresh app | Content rating / required app info not set. Complete it in the console (or via the API) before `--submit`. |
| `AGC did not return a versionId …` (test) | The create-version response had no `versionId`; run `test new-version` and inspect `--json` to see the raw response. |
