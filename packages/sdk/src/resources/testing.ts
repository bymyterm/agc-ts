import { BaseResource } from './base';
import type { AgcResponse } from '../types';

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

  /** PUT /publish/v2/test/app/version — update a test version. */
  updateVersion(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v2/test/app/version', { query: { appId }, body });
  }

  /** DELETE /publish/v2/test/app/version — delete a test version. */
  deleteVersion(appId: string, query: Record<string, string> = {}): Promise<AgcResponse> {
    return this.http.delete('/publish/v2/test/app/version', { query: { appId, ...query } });
  }

  /** POST /publish/v2/test/app/version/submit — submit a test version for review. */
  submitVersion(appId: string, versionId: string): Promise<AgcResponse> {
    return this.http.post('/publish/v2/test/app/version/submit', { query: { appId }, body: { versionId } });
  }

  /** POST /publish/v2/test/version/stop — stop a test version. */
  stopVersion(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/test/version/stop', { query: { appId }, body });
  }

  /** POST /publish/v2/test/version/pkg — add a package to the app's draft test version. */
  addPackage(appId: string, body: AddTestPackageBody & Record<string, unknown>): Promise<AddTestPackageResponse> {
    return this.http.post<AddTestPackageResponse>('/publish/v2/test/version/pkg', { query: { appId }, body });
  }

  /** PUT /publish/v2/test/version/release — update the active (effective) test version. */
  updateEffectiveVersion(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v2/test/version/release', { query: { appId }, body });
  }

  /** PUT /publish/v2/test/version/open-test — update open-test window/quota. */
  updateOpenTest(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v2/test/version/open-test', { query: { appId }, body });
  }

  /** GET /publish/v2/test/app/version/detect-report — query self-check (listing) report. */
  getDetectReport(appId: string, query: Record<string, string> = {}): Promise<AgcResponse> {
    return this.http.get('/publish/v2/test/app/version/detect-report', { query: { appId, ...query } });
  }

  // ---- Test groups (appId → header) --------------------------------------

  /** POST /app-test/v1/test-group — create a test group. */
  createGroup(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/app-test/v1/test-group', { body, headers: { appId } });
  }

  /** GET /app-test/v1/test-group/list — list test groups. */
  listGroups(appId: string, query: Record<string, string> = {}): Promise<AgcResponse> {
    return this.http.get('/app-test/v1/test-group/list', { query, headers: { appId } });
  }

  /** DELETE /app-test/v1/publish-api/test-group — delete a test group. */
  deleteGroup(appId: string, query: Record<string, string>): Promise<AgcResponse> {
    return this.http.delete('/app-test/v1/publish-api/test-group', { query, headers: { appId } });
  }

  // ---- Group members (appId → header) ------------------------------------

  /** POST /publish/v2/test/user — add members to a test group. */
  addMembers(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/test/user', { body, headers: { appId } });
  }

  /** DELETE /publish/v2/test/user — remove members from a test group. */
  deleteMembers(appId: string, query: Record<string, string>): Promise<AgcResponse> {
    return this.http.delete('/publish/v2/test/user', { query, headers: { appId } });
  }

  /** GET /publish/v2/test/group — query test group members. */
  listMembers(appId: string, query: Record<string, string>): Promise<AgcResponse> {
    return this.http.get('/publish/v2/test/group', { query, headers: { appId } });
  }

  /** POST /publish/v2/test/user/action/notify — send test invitation notifications. */
  notifyMembers(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/test/user/action/notify', { body, headers: { appId } });
  }

  // ---- Invitation codes (appId → header) ---------------------------------

  /** POST /app-test/v1/invitation-code — generate an invitation code. */
  generateInvitationCode(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/app-test/v1/invitation-code', { body, headers: { appId } });
  }

  /** POST /app-test/v1/invitation-code/action/stop — stop an invitation code. */
  stopInvitationCode(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/app-test/v1/invitation-code/action/stop', { body, headers: { appId } });
  }

  /** GET /app-test/v1/test-group/invitation-code — query a group's invitation code. */
  getGroupInvitationCode(appId: string, query: Record<string, string>): Promise<AgcResponse> {
    return this.http.get('/app-test/v1/test-group/invitation-code', { query, headers: { appId } });
  }
}

export interface CreateTestVersionBody {
  /** Release type; `6` = HarmonyOS test. */
  releaseType?: number;
  /** Test type (e.g. `3`). */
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

export interface AddTestPackageBody {
  /** Distribution mode (e.g. `1`). */
  distributeMode?: number;
  /** The uploaded file reference. */
  file: { fileName: string; objectId: string };
}

export interface AddTestPackageResponse extends AgcResponse {
  pkgVersion?: string[];
  [key: string]: unknown;
}
