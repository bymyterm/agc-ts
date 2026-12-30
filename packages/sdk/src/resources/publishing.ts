import { BaseResource } from './base';
import type { OpenTestInfo } from './testing';
import { AgcError } from '../errors';
import type { AgcResponse } from '../types';

/** Package parse/compile summary state (`successStatus`). */
export enum PackageCompileState {
  Ready = 0,
  Parsing = 1,
  Failed = 2,
}

export interface WaitForCompileOptions {
  /** Delay before the first poll (AGC advises ~2 min after upload). Default 0. */
  initialDelayMs?: number;
  /** Interval between polls. Default 15_000. */
  pollIntervalMs?: number;
  /** Give up after this long. Default 600_000 (10 min). */
  timeoutMs?: number;
  /** Called after each poll with the current package states. */
  onPoll?: (states: PackageState[], elapsedMs: number) => void;
}

export interface PackageState {
  pkgId?: string;
  successStatus?: number;
  [key: string]: unknown;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Publishing API — manage HarmonyOS app / atomic-service metadata, packages,
 * agreements and the release lifecycle.
 *
 * Note: AGC is inconsistent about where `appId` goes — some endpoints take it
 * as a query parameter, others as an `appId` request header. Each method below
 * follows its own endpoint's documented convention.
 */
export class PublishingResource extends BaseResource {
  // ---- App info -----------------------------------------------------------

  /** GET /publish/v3/app-info — query app details by appId (and optional lang/version). */
  getAppInfo(params: {
    appId: string;
    lang?: string;
    releaseType?: number;
    versionId?: string;
  }): Promise<AppInfoResponse> {
    return this.http.get<AppInfoResponse>('/publish/v3/app-info', { query: { ...params } });
  }

  /** PUT /publish/v3/app-info — update basic app info. `body` carries the fields to change. */
  updateAppInfo(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v3/app-info', { query: { appId }, body });
  }

  /** GET /publish/v2/appid-list — resolve package name(s) to appId. */
  getAppIdByPackage(params: { packageName: string; packageTypes?: string }): Promise<AppIdListResponse> {
    return this.http.get<AppIdListResponse>('/publish/v2/appid-list', { query: { ...params } });
  }

  // ---- Language / file / package info ------------------------------------

  /** PUT /publish/v3/app-language-info — update localized app info. */
  updateLanguageInfo(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v3/app-language-info', { query: { appId }, body });
  }

  /** DELETE /publish/v2/app-language-info — remove a localized language entry. */
  deleteLanguageInfo(params: { appId: string; lang: string }): Promise<AgcResponse> {
    return this.http.delete('/publish/v2/app-language-info', { query: { ...params } });
  }

  /** PUT /publish/v3/app-file-info — update app material/file info (icons, screenshots…). */
  updateFileInfo(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v3/app-file-info', { query: { appId }, body });
  }

  /** GET /publish/v2/app-package-info — query a package by id (appId sent as header). */
  getPackageInfo(params: { appId: string; packageId: string }): Promise<AgcResponse> {
    return this.http.get('/publish/v2/app-package-info', {
      query: { packageId: params.packageId },
      headers: { appId: params.appId },
    });
  }

  /** PUT /publish/v3/app-package-info — bind an uploaded package file to the app version. */
  updatePackageInfo(appId: string, body: Record<string, unknown>): Promise<UpdatePackageResponse> {
    return this.http.put<UpdatePackageResponse>('/publish/v3/app-package-info', { query: { appId }, body });
  }

  /** GET /publish/v3/package/compile/status — poll compile status for package ids. */
  getCompileStatus(params: { appId: string; pkgIds: string }): Promise<CompileStatusResponse> {
    return this.http.get<CompileStatusResponse>('/publish/v3/package/compile/status', { query: { ...params } });
  }

  /**
   * Poll {@link getCompileStatus} until every package is {@link PackageCompileState.Ready}.
   *
   * Resolves with the final package states. Throws {@link AgcError} if any
   * package reports {@link PackageCompileState.Failed} or the timeout elapses
   * while packages are still parsing.
   */
  async waitForPackageCompile(
    params: { appId: string; pkgIds: string },
    options: WaitForCompileOptions = {},
  ): Promise<PackageState[]> {
    const pollIntervalMs = options.pollIntervalMs ?? 15_000;
    const timeoutMs = options.timeoutMs ?? 600_000;
    const start = Date.now();
    if (options.initialDelayMs) await sleep(options.initialDelayMs);

    for (;;) {
      const res = await this.getCompileStatus(params);
      const states = (res.pkgStateList ?? []) as PackageState[];
      options.onPoll?.(states, Date.now() - start);

      const failed = states.filter((s) => s.successStatus === PackageCompileState.Failed);
      if (failed.length) {
        throw new AgcError(
          `Package compile failed for: ${failed.map((s) => s.pkgId ?? '?').join(', ')}`,
        );
      }
      const allReady =
        states.length > 0 && states.every((s) => s.successStatus === PackageCompileState.Ready);
      if (allReady) return states;

      if (Date.now() - start + pollIntervalMs > timeoutMs) {
        throw new AgcError(
          `Timed out after ${Math.round((Date.now() - start) / 1000)}s waiting for package compile (${params.pkgIds}).`,
        );
      }
      await sleep(pollIntervalMs);
    }
  }

  // ---- Versions -----------------------------------------------------------

  /** POST /publish/v3/version/brief-info/list — list versions across types (appId header). */
  listVersions(params: { appId?: string; packageName?: string; state?: string }): Promise<VersionListResponse> {
    const { appId, ...body } = params;
    return this.http.post<VersionListResponse>('/publish/v3/version/brief-info/list', {
      body,
      headers: appId ? { appId } : undefined,
    });
  }

  /** PUT /publish/v2/on-shelf-time — update a version's on-shelf time. */
  updateOnShelfTime(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v2/on-shelf-time', { query: { appId }, body });
  }

  /** PUT /publish/v2/version/phased-release — pause, resume, speed up or complete a phased release (appId header). */
  updatePhasedRelease(appId: string, body: UpdatePhasedReleaseBody): Promise<AgcResponse> {
    return this.http.put('/publish/v2/version/phased-release', { body, headers: { appId } });
  }

  // ---- Release lifecycle --------------------------------------------------

  /** POST /publish/v3/app-submit — submit the app for review/publishing. */
  submitPublish(
    params: {
      appId: string;
      releaseTime?: string;
      /** 0 = full release (default), 3 = phased release over 7 days. */
      releasePhase?: number;
      /** Required when `releasePhase` is 3. */
      phasedReleaseDescription?: string;
    } & Record<string, unknown>,
  ): Promise<AgcResponse> {
    const { appId, ...body } = params;
    return this.http.post('/publish/v3/app-submit', { query: { appId }, body });
  }

  /** PUT /publish/v3/version/on-shelf/cancel — withdraw a version from review (appId header). */
  cancelReview(params: { appId: string; versionId: string }): Promise<AgcResponse> {
    return this.http.put('/publish/v3/version/on-shelf/cancel', {
      body: { versionId: params.versionId },
      headers: { appId: params.appId },
    });
  }

  /** POST /publish/v2/app-shelf-off — take a published app off the shelf. */
  offShelf(params: { appId: string; reason?: string; releaseType?: number }): Promise<AgcResponse> {
    return this.http.post('/publish/v2/app-shelf-off', { query: { ...params } });
  }

  /** POST /publish/v2/app-age-rating — apply an age rating from questionnaire feedback. */
  applyAgeRating(
    appId: string,
    body: Record<string, unknown>,
    params: { releaseType?: number; releasePhase?: number } = {},
  ): Promise<AgcResponse> {
    return this.http.post('/publish/v2/app-age-rating', { query: { ...params }, body, headers: { appId } });
  }

  // ---- Agreements ---------------------------------------------------------

  /** POST /publish/v2/agreement/list — list user or privacy-policy agreements. */
  listAgreements(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/agreement/list', { body, headers: { appId } });
  }

  /** POST /publish/v2/agreement — create an agreement. */
  createAgreement(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/agreement', { body, headers: { appId } });
  }

  /** PUT /publish/v2/agreement — update an agreement. */
  updateAgreement(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v2/agreement', { body, headers: { appId } });
  }

  /** PUT /publish/v2/agreement/submit — submit a privacy-policy agreement. */
  submitAgreement(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v2/agreement/submit', { body, headers: { appId } });
  }

  // ---- Qualification review ----------------------------------------------

  /** GET /publish/v2/qualification-review-task — query a qualification review task. */
  getQualificationTask(appId: string, params: { tagIds: string }): Promise<AgcResponse> {
    return this.http.get('/publish/v2/qualification-review-task', { query: { ...params }, headers: { appId } });
  }

  /** POST /publish/v2/qualification-review-task — submit a qualification review task. */
  submitQualificationTask(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/qualification-review-task', { body, headers: { appId } });
  }

  /** POST /publish/v1/app-voc/version-voc — open issue tickets for the app version. */
  listVersionVocs(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v1/app-voc/version-voc', { body, headers: { appId } });
  }
}

/** Body for `updatePhasedRelease`. */
export interface UpdatePhasedReleaseBody {
  versionId: string;
  /** 3 = stay phased, 4 = turn into a full release. */
  releasePhase?: number;
  state?: 'SUSPEND' | 'RELEASE';
  description?: string;
  /** Jump to day 2–7 of the rollout: 2%, 5%, 10%, 20%, 50%, 100% of users. */
  phaseDay?: number;
  [key: string]: unknown;
}

// ---- Response types (partial; full models documented in the API reference) --

export interface AppInfoResponse extends AgcResponse {
  appInfo?: AppInfo;
  auditInfo?: { auditOpinion?: string };
  languages?: LanguageInfo[];
  phasedReleaseInfo?: Record<string, unknown>;
  /** Test window, groups and share link; returned for test versions (`releaseType` 6). */
  openTestInfo?: OpenTestInfo;
}

export interface AppInfo {
  releaseState?: number;
  defaultLang?: string;
  versionNumber?: string;
  versionCode?: number;
  versionId?: string;
  onShelfVersionNumber?: string;
  onShelfVersionId?: string;
  publishCountry?: string;
  updateTime?: string;
  reviewState?: number;
  releaseTime?: string;
  [key: string]: unknown;
}

export interface LanguageInfo {
  lang?: string;
  appName?: string;
  appDesc?: string;
  briefInfo?: string;
  newFeatures?: string;
  [key: string]: unknown;
}

export interface AppIdListResponse extends AgcResponse {
  /** Results as `{ key: appName, value: appId }` pairs (one per matched package). */
  appids?: Array<{ key?: string; value?: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface CompileStatusResponse extends AgcResponse {
  pkgStateList?: Array<{ pkgId?: string; state?: number | string; [key: string]: unknown }>;
}

export interface VersionListResponse extends AgcResponse {
  versionList?: Array<Record<string, unknown>>;
}

export interface UpdatePackageResponse extends AgcResponse {
  packageId?: string;
  [key: string]: unknown;
}
