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
 * A material value per language/device: either the bare file(s), or an object
 * wrapping them with `landscape: true` (AGC `showType` 1; default is portrait).
 * Screenshots and videos updated together for the same language/device must
 * share one orientation — AGC rejects mixed orientations.
 */
export type MaterialValue<T> = T | { files: T; landscape?: boolean };

/**
 * Localized, per-device material files. Keyed by language, then by numeric
 * `deviceType` (e.g. `4` = phone, `5` = tablet). Values are file paths that the
 * CLI uploads and binds.
 */
export type LangDeviceFiles<T extends string | string[]> = Record<string, Record<number | string, MaterialValue<T>>>;

/**
 * One video with its poster image. AGC requires the video and poster uploaded
 * as an adjacent, video-first pair — the CLI handles the interleaving.
 */
export interface VideoPair {
  /** Video file (MOV/MP4, ≤500MB, 15s–2min; dimensions depend on the material type). */
  video: string;
  /** Poster image (PNG/JPG ≤2MB, WEBP ≤100KB; dimensions depend on the material type). */
  poster: string;
}

/** Localized, per-device videos: an array of {@link VideoPair}s, optionally wrapped with `landscape`. */
export type LangDeviceVideos = Record<string, Record<number | string, MaterialValue<VideoPair[]>>>;

export interface ReleaseMaterials {
  /** One icon file per language/device. */
  icon?: LangDeviceFiles<string>;
  /** One or more screenshots per language/device (order preserved). */
  screenshots?: LangDeviceFiles<string | string[]>;
  /**
   * Store listing (intro) videos with posters — max 3 pairs per
   * language/device. Phone portrait 720×1280 or 1080×1920, landscape
   * 1280×720 or 1920×1080; poster 450×800 portrait / 800×450 landscape.
   */
  introVideos?: LangDeviceVideos;
  /**
   * Recommendation (featured-banner) video with poster — exactly 1 pair per
   * language/device. Shown at the top of the store details page, but only
   * served for apps in Huawei's joint-operation (联运) programs. Inherently
   * 4:3 landscape: 1600×1200 or 1200×900; poster ≥960×720, 4:3.
   */
  rcmdVideo?: LangDeviceVideos;
  /** Recommendation (featured) images per language/device. */
  rcmdPics?: LangDeviceFiles<string | string[]>;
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
 * Review-support info, so the review team sees it. Releases apply it via
 * `app-info` before the compile wait; tests set it on the test version
 * (`extInfo`) before submitting. Field names map to the AGC `appRemark` /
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
  /** Release in phases over 7 days; the value is the phased-release description (max 500 characters). */
  phased?: string;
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
  /** Kind of test: `invitation` (testers in your groups) or `public`. Default `invitation`. */
  type?: 'invitation' | 'public';
  /** Raw AGC test type (`3` = invitation, `4` = public). Prefer {@link TestConfig.type}. */
  testType?: number;
  /** Version description. Required by AGC, max 50 characters. */
  desc: string;
  /** Package distribution mode (`1` = test zone, `2` = app market). Default `1`. */
  distributeMode?: number;
  /** Test start: epoch milliseconds or an ISO 8601 date. Set together with `endTime`. */
  startTime?: string | number;
  /** Test end: epoch milliseconds or an ISO 8601 date. */
  endTime?: string | number;
  /** Test groups to distribute to (invitation tests). Requires `startTime`/`endTime`. */
  groupIds?: string[];
  /** Notify testers when the test goes live (AGC default: yes). Requires `startTime`/`endTime`. */
  notify?: boolean;
  /** Also run the store-listing self-check (invitation tests). Default `true`. */
  selfCheck?: boolean;
  /** Distribution country codes, e.g. `['CN', 'DE']` (public tests). */
  countries?: string[];
  /** Install cap (public tests; AGC default 100,000). Requires `startTime`/`endTime`. */
  installLimit?: number;
  /** Review-support info (remark / demo account) set on the test version before submitting. */
  review?: ReleaseReviewInfo;
  /** Compile-wait tuning. The package can only be bound once compiled. */
  compile?: CompileWaitConfig;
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
