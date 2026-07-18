/**
 * Typed configuration for the `.agc/release.ts` and `.agc/test.ts` project
 * config files consumed by `agc release run` / `agc test run`.
 *
 * Import the `define*` helpers for autocomplete + type-checking:
 *
 * ```ts
 * // .agc/release.ts
 * import { defineRelease } from '@byterm/agc-cli';
 * export default defineRelease({ packageName: 'com.example.app', file: './entry.app' });
 * ```
 */

/** Compile-wait tuning (all times in seconds). */
export interface CompileWaitConfig {
  /** Wait for the package to finish compiling before submit. Default `true`. */
  wait?: boolean;
  /** Delay before the first poll (AGC advises ~120s). Default `0`. */
  initialDelay?: number;
  /** Seconds between polls. Default `15`. */
  pollInterval?: number;
  /** Give up after this many seconds. Default `600`. */
  timeout?: number;
}

/**
 * Localized, per-device material files. Keyed by language, then by numeric
 * `deviceType` (e.g. `4` = phone, `5` = tablet). Values are file paths that the
 * CLI uploads and binds.
 */
export type LangDeviceFiles<T extends string | string[]> = Record<string, Record<number | string, T>>;

export interface ReleaseMaterials {
  /** One icon file per language/device. */
  icon?: LangDeviceFiles<string>;
  /** One or more screenshots per language/device (order preserved). */
  screenshots?: LangDeviceFiles<string | string[]>;
}

/** Update notes: a single string (see `notesLang`) or per-language strings. */
export type ReleaseNotes = string | Record<string, string>;

/**
 * Localized listing fields for one language, updated via `app-language-info`
 * before the compile wait. Field names match the AGC API.
 */
export interface ReleaseLanguageInfo {
  /** Localized app name (`appName`). */
  appName?: string;
  /** Full store description (`appDesc`). */
  appDesc?: string;
  /** Short tagline (`briefInfo`). */
  briefInfo?: string;
  /** Update notes for this release (`newFeatures`). Wins over {@link ReleaseConfig.notes} for the same language. */
  newFeatures?: string;
}

/**
 * Review-support info, applied via `app-info` before the compile wait so the
 * review team sees it. Field names map to the AGC `appRemark` /
 * `testUserName` / `testUserPassword` fields.
 */
export interface ReleaseReviewInfo {
  /** Notes to reviewers — test guide, special instructions (`appRemark`). */
  remark?: string;
  /** Demo account username for reviewers (`testUserName`). */
  testUserName?: string;
  /** Demo account password for reviewers (`testUserPassword`). */
  testUserPassword?: string;
}

export interface ReleaseConfig {
  /** Target app id. Provide this or {@link ReleaseConfig.packageName}. */
  appId?: string;
  /** Package name — resolved to an appId when `appId` is absent. */
  packageName?: string;
  /** Path to the package file to upload (e.g. `./build/entry.app`). */
  file: string;
  /** Override the file name sent to AGC (defaults to the file's basename). */
  fileName?: string;
  /** `chineseMainlandFlag` — required when the developer is registered outside mainland China. */
  cnMainland?: 0 | 1;
  /** Update notes (`newFeatures`). Shorthand for `languages.<lang>.newFeatures`; `languages` wins for the same language. */
  notes?: ReleaseNotes;
  /** Language for `notes` when it is a plain string (defaults to the app's default language). */
  notesLang?: string;
  /** Localized listing info per language, e.g. `{ 'zh-CN': { appDesc, newFeatures } }`. */
  languages?: Record<string, ReleaseLanguageInfo>;
  /** Review-support info (remark / demo account) set before the compile wait. */
  review?: ReleaseReviewInfo;
  /** Icons / screenshots to upload and bind before submit. */
  materials?: ReleaseMaterials;
  /** Scheduled release time, UTC `yyyy-MM-ddTHH:mm:ssZZ`. Omit to release on approval. */
  releaseTime?: string;
  /** Extra fields merged into the submit request body. */
  submitBody?: Record<string, unknown>;
  /** Submit for review at the end. Default `false` (prepare only). */
  submit?: boolean;
  /** Compile-wait tuning. */
  compile?: CompileWaitConfig;
  /** Region site override (`CN` default). The `--site` flag still wins. */
  site?: string;
}

export interface TestConfig {
  appId?: string;
  packageName?: string;
  file: string;
  fileName?: string;
  cnMainland?: 0 | 1;
  /** Release type. Default `6` (HarmonyOS test). */
  releaseType?: number;
  /** Test type (e.g. `3`). */
  testType?: number;
  /** Version description. */
  desc?: string;
  /** Package distribution mode. Default `1`. */
  distributeMode?: number;
  /** Submit the test version for review at the end. Default `false`. */
  submit?: boolean;
  /** Region site override. The `--site` flag still wins. */
  site?: string;
}

/** Identity helper that types a release config. */
export function defineRelease(config: ReleaseConfig): ReleaseConfig {
  return config;
}

/** Identity helper that types a test config. */
export function defineTest(config: TestConfig): TestConfig {
  return config;
}
