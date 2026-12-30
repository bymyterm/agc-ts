import { BaseResource } from './base';
import { AgcApiError } from '../errors';
import type { AgcResponse } from '../types';

/**
 * `app-test/v1/*` endpoints report failures as a non-zero `rtnCode` (documented
 * as a string, shown as a number) instead of the `ret` envelope that
 * `HttpClient` checks, so raise those as {@link AgcApiError} here.
 */
async function checked<T extends AgcResponse>(method: string, path: string, request: Promise<T>): Promise<T> {
  const res = await request;
  const { rtnCode, rtnDesc, businessCode } = res as { rtnCode?: unknown; rtnDesc?: unknown; businessCode?: unknown };
  if (rtnCode !== undefined && rtnCode !== null && Number(rtnCode) !== 0) {
    const business = businessCode ? `, businessCode ${businessCode}` : '';
    throw new AgcApiError(
      `Testing API error ${rtnCode}${business}: ${rtnDesc ?? 'unknown error'} (${method} ${path})`,
      Number(rtnCode),
      method,
      path,
      res,
    );
  }
  return res;
}

/**
 * Testing API — closed/open test versions, test groups, members and
 * invitation codes.
 *
 * `appId` placement follows the endpoint path: `publish/v2/test/*` version
 * endpoints take it as a **query** param, while `app-test/v1/*` and the group
 * member endpoints take it as an **`appId` header**. Every method takes `appId`
 * as its first argument and routes it correctly.
 */
export class TestingResource extends BaseResource {
  // ---- Test versions (appId → query) -------------------------------------

  /** POST /publish/v2/test/app/version — create a test version. Returns `versionId`. */
  createVersion(appId: string, body: CreateTestVersionBody & Record<string, unknown>): Promise<CreateTestVersionResponse> {
    return this.http.post<CreateTestVersionResponse>('/publish/v2/test/app/version', { query: { appId }, body });
  }

  /** PUT /publish/v2/test/app/version — update a (non-live) test version. */
  updateVersion(appId: string, body: UpdateTestVersionBody): Promise<AgcResponse> {
    return this.http.put('/publish/v2/test/app/version', { query: { appId }, body });
  }

  /** DELETE /publish/v2/test/app/version — delete a test version (`versionId` is a query param). */
  deleteVersion(appId: string, params: { versionId: string }): Promise<AgcResponse> {
    return this.http.delete('/publish/v2/test/app/version', { query: { appId, versionId: params.versionId } });
  }

  /** POST /publish/v2/test/app/version/submit — submit a test version for review. */
  submitVersion(appId: string, versionId: string): Promise<AgcResponse> {
    return this.http.post('/publish/v2/test/app/version/submit', { query: { appId }, body: { versionId } });
  }

  /** POST /publish/v2/test/version/stop — stop a test version. */
  stopVersion(appId: string, body: StopTestVersionBody): Promise<AgcResponse> {
    return this.http.post('/publish/v2/test/version/stop', { query: { appId }, body });
  }

  /** POST /publish/v2/test/version/pkg — add an uploaded package; bind the returned id with {@link updateVersion}. */
  addPackage(appId: string, body: AddTestPackageBody & Record<string, unknown>): Promise<AddTestPackageResponse> {
    return this.http.post<AddTestPackageResponse>('/publish/v2/test/version/pkg', { query: { appId }, body });
  }

  /**
   * PUT /publish/v2/test/version/release — promote the active test version to
   * a full (`releaseType` 1) or phased (`releaseType` 2) release.
   */
  updateEffectiveVersion(appId: string, body: UpdateEffectiveVersionBody): Promise<AgcResponse> {
    return this.http.put('/publish/v2/test/version/release', { query: { appId }, body });
  }

  /** PUT /publish/v2/test/version/open-test — update open-test window/quota/group bindings. */
  updateOpenTest(appId: string, body: UpdateOpenTestBody): Promise<AgcResponse> {
    return this.http.put('/publish/v2/test/version/open-test', { query: { appId }, body });
  }

  /** GET /publish/v2/test/app/version/detect-report — query self-check (listing) report. */
  getDetectReport(appId: string, params: { versionId: string }): Promise<DetectReportResponse> {
    return this.http.get<DetectReportResponse>('/publish/v2/test/app/version/detect-report', {
      query: { appId, versionId: params.versionId },
    });
  }

  // ---- Test groups (appId → header) --------------------------------------

  /** POST /app-test/v1/test-group — create a test group. */
  createGroup(appId: string, body: CreateTestGroupBody): Promise<CreateTestGroupResponse> {
    return checked('POST', '/app-test/v1/test-group', this.http.post<CreateTestGroupResponse>('/app-test/v1/test-group', { body, headers: { appId } }));
  }

  /** GET /app-test/v1/test-group/list — list test groups (paged). */
  listGroups(appId: string, params: ListTestGroupsParams = {}): Promise<ListTestGroupsResponse> {
    return checked('GET', '/app-test/v1/test-group/list', this.http.get<ListTestGroupsResponse>('/app-test/v1/test-group/list', { query: params, headers: { appId } }));
  }

  /** PUT /app-test/v2/test-group — rename a test group (the name is all AGC lets you edit). */
  updateGroup(appId: string, body: UpdateTestGroupBody): Promise<AgcResponse> {
    const path = '/app-test/v2/test-group';
    return checked('PUT', path, this.http.put(path, { body, headers: { appId } }));
  }

  /** DELETE /app-test/v1/publish-api/test-group — delete a test group (`groupId` is a query param). */
  deleteGroup(appId: string, params: { groupId: string }): Promise<AgcResponse> {
    return checked('DELETE', '/app-test/v1/publish-api/test-group', this.http.delete('/app-test/v1/publish-api/test-group', { query: { groupId: params.groupId }, headers: { appId } }));
  }

  // ---- Group members (appId → header) ------------------------------------

  /** POST /publish/v2/test/user — add a member to a test group. */
  addMembers(appId: string, body: AddTestMembersBody): Promise<AgcResponse> {
    return this.http.post('/publish/v2/test/user', { body, headers: { appId } });
  }

  /** DELETE /publish/v2/test/user — remove members from a test group (ids in the body). */
  deleteMembers(appId: string, body: DeleteTestMembersBody): Promise<AgcResponse> {
    return this.http.delete('/publish/v2/test/user', { body, headers: { appId } });
  }

  /** GET /publish/v2/test/group — query test group members (paged). */
  listMembers(appId: string, params: ListTestMembersParams): Promise<ListTestMembersResponse> {
    return this.http.get<ListTestMembersResponse>('/publish/v2/test/group', { query: params, headers: { appId } });
  }

  /** POST /publish/v2/test/user/action/notify — send test invitation notifications. */
  notifyMembers(appId: string, body: NotifyTestMembersBody): Promise<AgcResponse> {
    return this.http.post('/publish/v2/test/user/action/notify', { body, headers: { appId } });
  }

  // ---- Invitation codes (appId → header) ---------------------------------

  /** POST /app-test/v1/invitation-code — generate an invitation code. */
  generateInvitationCode(appId: string, body: GenerateInvitationCodeBody): Promise<GenerateInvitationCodeResponse> {
    return checked('POST', '/app-test/v1/invitation-code', this.http.post<GenerateInvitationCodeResponse>('/app-test/v1/invitation-code', { body, headers: { appId } }));
  }

  /** POST /app-test/v1/invitation-code/action/stop — stop an invitation code. */
  stopInvitationCode(appId: string, body: StopInvitationCodeBody): Promise<AgcResponse> {
    return checked('POST', '/app-test/v1/invitation-code/action/stop', this.http.post('/app-test/v1/invitation-code/action/stop', { body, headers: { appId } }));
  }

  /**
   * DELETE /app-test/v1/invitation-code — delete an invitation code. Not
   * available to apps moved to AppTest, which use public links instead.
   */
  deleteInvitationCode(appId: string, params: { invitationCodeId: string }): Promise<AgcResponse> {
    const path = '/app-test/v1/invitation-code';
    return checked(
      'DELETE',
      path,
      this.http.delete(path, { query: { invitationCodeId: params.invitationCodeId }, headers: { appId } }),
    );
  }

  /** GET /app-test/v1/test-group/invitation-code — query a group's invitation code(s). */
  getGroupInvitationCode(appId: string, params: { groupId: string }): Promise<GroupInvitationCodeResponse> {
    return checked('GET', '/app-test/v1/test-group/invitation-code', this.http.get<GroupInvitationCodeResponse>('/app-test/v1/test-group/invitation-code', {
      query: { groupId: params.groupId },
      headers: { appId },
    }));
  }

  // ---- Tester feedback (appId → header) ----------------------------------

  /** POST /app-test/v1/mgmt/tester-feedback/action/query — list tester feedback (last year by default). */
  listFeedback(appId: string, body: ListFeedbackBody = {}): Promise<ListFeedbackResponse> {
    const path = '/app-test/v1/mgmt/tester-feedback/action/query';
    return checked('POST', path, this.http.post<ListFeedbackResponse>(path, { body, headers: { appId } }));
  }

  /** POST /app-test/v1/mgmt/tester-feedback-dimension/action/query — values feedback can be filtered by. */
  listFeedbackFilters(appId: string, body: FeedbackFilter = {}): Promise<FeedbackFiltersResponse> {
    const path = '/app-test/v1/mgmt/tester-feedback-dimension/action/query';
    return checked('POST', path, this.http.post<FeedbackFiltersResponse>(path, { body, headers: { appId } }));
  }

  /** DELETE /app-test/v1/mgmt/tester-feedback — delete feedback, optionally with its testers. */
  deleteFeedback(appId: string, body: DeleteFeedbackBody): Promise<AgcResponse> {
    const path = '/app-test/v1/mgmt/tester-feedback';
    return checked('DELETE', path, this.http.delete(path, { body, headers: { appId } }));
  }
}

// ---- Test versions -----------------------------------------------------------

export interface CreateTestVersionBody {
  /** Release type; `6` = HarmonyOS test. */
  releaseType?: number;
  /** `3` = invitation test, `4` = public test. */
  testType?: number;
  /** Human-readable version description. */
  testDesc?: string;
  /** Whether to run listing self-detection (`1` = yes). */
  onshelfSelfDetect?: number;
}

export interface CreateTestVersionResponse extends AgcResponse {
  versionId?: string;
  [key: string]: unknown;
}

/** Per-device listing material (objectIds from previous uploads). */
export interface TestDeviceMaterial {
  deviceType: number;
  appIcon?: string;
  screenShots?: string[];
  /** Orientation (`showType`): 0 portrait, 1 landscape. */
  showType?: number;
  promoGraphics?: string[];
  [key: string]: unknown;
}

/** Localized listing info for a test version (`languages` entries). */
export interface TestAppLanguage {
  /** Language code, e.g. `zh-CN`. */
  language: string;
  /** Full store description. */
  appDesc: string;
  /** Update notes for this version. */
  newFeatures: string;
  appName?: string;
  briefInfo?: string;
  formalVersionNewFeatures?: string;
  deviceMaterials?: TestDeviceMaterial[];
  [key: string]: unknown;
}

/** Device type the version supports. */
export interface TestDeviceTypeInfo {
  deviceType: number;
  appAdapters?: string;
  [key: string]: unknown;
}

/** Test group reference (inside {@link TestTaskInfo}). */
export interface TestGroupInfo {
  groupId?: string;
  [key: string]: unknown;
}

/** Test distribution settings (inside {@link OpenTestInfo}). */
export interface TestTaskInfo {
  /** Groups the test is distributed to (not editable for open tests). */
  groupInfos: TestGroupInfo[];
  needShareLink?: number;
  publicTestInstallLimit?: number;
  displayArea?: string;
  needNotify?: number;
  [key: string]: unknown;
}

/** Open-test window and description (inside {@link UpdateTestVersionBody}). */
export interface OpenTestInfo {
  /** Test start time, epoch milliseconds. */
  startTime: number;
  /** Test end time, epoch milliseconds. */
  endTime: number;
  testDesc?: string;
  testTaskInfo?: TestTaskInfo;
  [key: string]: unknown;
}

/** Extended version info (privacy/consent URLs, reviewer demo account, …). */
export interface VersionExtInfo {
  testUserName?: string;
  testUserPassword?: string;
  appRemark?: string;
  isSignedCommitment?: number;
  registeredIdType?: number;
  registeredIdNumber?: string;
  privacyAgreementId?: string;
  userAgreementUrl?: string;
  userAgreementIds?: string[];
  privacyPolicy?: string;
  privacyRightsUrl?: string;
  encrypted?: number;
  isAiGenerate?: number;
  aiTypes?: string;
  [key: string]: unknown;
}

/** Permission-usage explanation video for a package. */
export interface PackagePermissionIntroVideo {
  lang: string;
  permissionName: string;
  deviceType: number;
  objectId: string;
  [key: string]: unknown;
}

/** Reference to a resolved user-feedback (VOC) ticket. */
export interface VersionVocReq {
  versionId: string;
  packageId: string;
  vocId: string;
  [key: string]: unknown;
}

/** Body for `updateVersion`. */
export interface UpdateTestVersionBody {
  /** Test version to update (must not be live). */
  versionId: string;
  pkgId?: string;
  languages?: TestAppLanguage[];
  deviceTypes?: TestDeviceTypeInfo[];
  /** Comma-separated country codes (open tests only), e.g. `"CN,DE"`. */
  distCountryList?: string;
  extInfo?: VersionExtInfo;
  openTestInfo?: OpenTestInfo;
  packagePermissionIntroVideoList?: PackagePermissionIntroVideo[];
  versionVocReq?: VersionVocReq[];
  [key: string]: unknown;
}

/** Body for `stopVersion`. */
export interface StopTestVersionBody {
  versionId: string;
  [key: string]: unknown;
}

/** Phased-release schedule (required when promoting with `releaseType` 2). Times are epoch-millisecond strings. */
export interface PhasedReleaseInfo {
  phasedReleaseStartTime: string;
  phasedReleaseEndTime: string;
  /** Percentage of users per phase. */
  phasedReleasePercent: string;
  phasedReleaseDescription: string;
  [key: string]: unknown;
}

/** Body for `updateEffectiveVersion` (promote a test version). */
export interface UpdateEffectiveVersionBody {
  versionId: string;
  /** 1 = full release, 2 = phased release. Default 1. */
  releaseType: number;
  /** Epoch milliseconds; `0` = release immediately (full release only). */
  releaseTime?: number;
  /** Required when `releaseType` is 2. */
  phasedReleaseInfo?: PhasedReleaseInfo;
  [key: string]: unknown;
}

/** Body for `updateOpenTest`. */
export interface UpdateOpenTestBody {
  /** Test version (must be in testing / awaiting-effect state). */
  versionId: string;
  /** Test start time, epoch milliseconds. */
  startTime?: number;
  /** Test end time, epoch milliseconds. */
  endTime?: number;
  /** Open-test install cap (default 100,000). */
  publicTestInstallLimit?: number;
  /** Test groups to bind to the version (max 1000). */
  newBindGroupIds?: string[];
  [key: string]: unknown;
}

export interface DetectReportResponse extends AgcResponse {
  /** Self-check task state: -1 invalid, 0 pending, 1 running, 2 passed, 3 failed. */
  state?: number;
  /** Report URL, only present when `state` is 3 (failed). */
  reportUrl?: string;
  [key: string]: unknown;
}

export interface AddTestPackageBody {
  /** `1` = test zone, `2` = app market. */
  distributeMode?: number;
  /** The uploaded file reference. */
  file: { fileName: string; objectId: string };
}

export interface AddTestPackageResponse extends AgcResponse {
  /** Package id (a single entry) — bind it via `updateVersion({ pkgId })` once compiled. */
  pkgVersion?: string[];
  [key: string]: unknown;
}

// ---- Groups / members / invitation codes -------------------------------------

/** Brief group record returned by the group list/member endpoints. */
export interface SimpleGroupInfo {
  groupId?: string;
  groupName?: string;
  addedTestersNum?: string | number;
  [key: string]: unknown;
}

/** Invitation-code record. */
export interface InvitationCodeInfo {
  id?: string;
  invitationCode?: string;
  startTime?: number;
  endTime?: number;
  /** 1 = active, 2 = no longer valid. */
  status?: number;
  invitedNum?: number;
  waitInviteNum?: number;
  [key: string]: unknown;
}

/** Test group member record. */
export interface TesterInfo {
  id?: string;
  hwAccount?: string;
  nickName?: string;
  /** How the member joined: 1 = added manually, 2 = via invitation code. */
  joinType?: number;
  joinTime?: number;
  latestInstallTime?: number;
  versionName?: string;
  versionCode?: number;
  [key: string]: unknown;
}

/** Pagination block returned by the list endpoints. */
export interface PageInfo {
  current: number;
  pageSize: number;
  totalRecord: number;
  totalPage: number;
  [key: string]: unknown;
}

/** Body for `createGroup`. */
export interface CreateTestGroupBody {
  groupName: string;
  [key: string]: unknown;
}

/** Body for `updateGroup`. */
export interface UpdateTestGroupBody {
  groupId: string;
  /** New name, max 50 characters. */
  groupName: string;
  [key: string]: unknown;
}

export interface CreateTestGroupResponse extends AgcResponse {
  rtnCode?: number | string;
  rtnDesc?: string;
  businessCode?: number | string;
  groupId?: string;
  [key: string]: unknown;
}

/** Query for `listGroups`. */
export interface ListTestGroupsParams {
  /** Page number (default 1). */
  current?: number;
  /** Page size (default 10). */
  pageSize?: number;
  [key: string]: string | number | boolean | null | undefined;
}

export interface ListTestGroupsResponse extends AgcResponse {
  rtnCode?: number | string;
  rtnDesc?: string;
  businessCode?: number | string;
  groups?: SimpleGroupInfo[];
  allAddedTestersNum?: number;
  pageInfo?: PageInfo;
  [key: string]: unknown;
}

/** Body for `addMembers` (one member per call). */
export interface AddTestMembersBody {
  groupId: string;
  /** Huawei account, email, or phone (`<country code>-<number>`). */
  hwAccount: string;
  nickName?: string;
  [key: string]: unknown;
}

/** Body for `deleteMembers` (sent as the DELETE body, per the API doc). */
export interface DeleteTestMembersBody {
  groupId: string;
  /** Tester ids to remove (max 100). */
  deleteTesterIds: string[];
  [key: string]: unknown;
}

/** Query for `listMembers`. */
export interface ListTestMembersParams {
  groupId: string;
  hwAccount?: string;
  nickName?: string;
  /** Filter by how members joined: 1 = manual, 2 = invitation code. */
  addWay?: number;
  /** Sort by join time: 1 = asc, 2 = desc (wins over orderByInstallTime). */
  orderByAddTime?: number;
  /** Sort by install time: 1 = asc, 2 = desc. */
  orderByInstallTime?: number;
  current?: number;
  pageSize?: number;
  [key: string]: string | number | boolean | null | undefined;
}

export interface ListTestMembersResponse extends AgcResponse {
  groupInfo?: SimpleGroupInfo;
  testerInfo?: TesterInfo[];
  invitationCodeInfo?: InvitationCodeInfo[];
  pageInfo?: PageInfo;
  [key: string]: unknown;
}

/** Body for `notifyMembers`. */
export interface NotifyTestMembersBody {
  groupId: string;
  /** Tester ids to notify (max 10,000). */
  testerIds: string[];
  [key: string]: unknown;
}

/** Body for `generateInvitationCode`. */
export interface GenerateInvitationCodeBody {
  groupId: string;
  /** Validity in days (max 30). */
  invitationCodeValidDays: number;
  /** Max invitees (max 10,000). */
  invitationCodeInviteLimit: number;
  [key: string]: unknown;
}

export interface GenerateInvitationCodeResponse extends AgcResponse {
  rtnCode?: number | string;
  rtnDesc?: string;
  businessCode?: number | string;
  invitationCode?: string;
  invitationCodeId?: string;
  [key: string]: unknown;
}

/** Body for `stopInvitationCode`. */
export interface StopInvitationCodeBody {
  invitationCodeId: string;
  [key: string]: unknown;
}

export interface GroupInvitationCodeResponse extends AgcResponse {
  rtnCode?: number | string;
  rtnDesc?: string;
  businessCode?: number | string;
  invitationCodes?: InvitationCodeInfo[];
  [key: string]: unknown;
}

// ---- Tester feedback -----------------------------------------------------------

/** Filters shared by the feedback endpoints. Times are timestamps in epoch milliseconds. */
export interface FeedbackFilter {
  startTime?: number;
  endTime?: number;
  appVersions?: string[];
  models?: string[];
  deviceVersions?: string[];
  machineTypes?: string[];
  [key: string]: unknown;
}

/** Body for `listFeedback`. */
export interface ListFeedbackBody extends FeedbackFilter {
  currentPage?: number;
  pageSize?: number;
}

/** One piece of tester feedback, with the device context it was sent from. */
export interface FeedbackInfo {
  problemId?: string;
  testerId?: string;
  problemDesc?: string;
  createTime?: number;
  appVersion?: string;
  model?: string;
  deviceVersion?: string;
  [key: string]: unknown;
}

export interface ListFeedbackResponse extends AgcResponse {
  rtnCode?: number | string;
  rtnDesc?: string;
  feedbackInfos?: FeedbackInfo[];
  pageInfo?: PageInfo;
  [key: string]: unknown;
}

export interface FeedbackFiltersResponse extends AgcResponse {
  rtnCode?: number | string;
  rtnDesc?: string;
  dimensionData?: Array<Pick<FeedbackFilter, 'appVersions' | 'models' | 'deviceVersions' | 'machineTypes'>>;
  [key: string]: unknown;
}

/** Body for `deleteFeedback`. */
export interface DeleteFeedbackBody {
  delFeedBackInfos: Array<{ problemId: string; testerId: string }>;
  /** 1 = delete the feedback only, 2 = also remove the testers. */
  deleteMode: number;
  [key: string]: unknown;
}
