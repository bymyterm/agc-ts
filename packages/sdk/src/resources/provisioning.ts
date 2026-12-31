import { BaseResource } from './base';
import type { AgcResponse } from '../types';

/**
 * Provisioning API — app ids, signing certificates, provisioning profiles,
 * test devices, certificate fingerprints and restricted ACL permissions.
 */
export class ProvisioningResource extends BaseResource {
  // ---- App id -------------------------------------------------------------

  /** POST /publish/v3/app — create an APP ID under a project. */
  createAppId(params: {
    projectId: string;
    appName: string;
    packageName?: string;
    parentType?: number;
    installationFree?: number;
  } & Record<string, unknown>): Promise<CreateAppIdResponse> {
    const { projectId, ...body } = params;
    return this.http.post<CreateAppIdResponse>('/publish/v3/app', { query: { projectId }, body });
  }

  // ---- Certificates -------------------------------------------------------

  /** POST /publish/v3/cert — apply for a signing certificate. */
  applyCert(params: ApplyCertParams): Promise<ApplyCertResponse> {
    return this.http.post('/publish/v3/cert', { body: params });
  }

  /** POST /publish/v3/cert/list — query certificates. */
  listCerts(params: ListCertsParams = {}): Promise<ListCertsResponse> {
    return this.http.post('/publish/v3/cert/list', { body: params });
  }

  /** POST /publish/v2/cert/delete — delete a certificate. */
  deleteCert(params: { certIds: string[] }): Promise<AgcResponse> {
    return this.http.post('/publish/v2/cert/delete', { body: params });
  }

  // ---- Certificate fingerprints ------------------------------------------

  /** GET /provision/v1/fingerprints — query certificate fingerprints. */
  listFingerprints(appId: string): Promise<AgcResponse> {
    return this.http.get('/provision/v1/fingerprints', { headers: { appId } });
  }

  /** POST /provision/v1/fingerprints — add certificate fingerprints (max 50). */
  addFingerprints(appId: string, body: { fingerprintList: string[] }): Promise<AgcResponse> {
    return this.http.post('/provision/v1/fingerprints', { body, headers: { appId } });
  }

  /** DELETE /provision/v1/fingerprints — delete certificate fingerprints (list in the body). */
  deleteFingerprints(appId: string, body: { fingerprintList: string[] }): Promise<AgcResponse> {
    return this.http.delete('/provision/v1/fingerprints', { body, headers: { appId } });
  }

  // ---- Provisioning profiles ---------------------------------------------

  /** POST /publish/v3/provision — apply for a provisioning profile. */
  applyProfile(params: ApplyProfileParams): Promise<ApplyProfileResponse> {
    return this.http.post('/publish/v3/provision', { body: params });
  }

  /**
   * GET /publish/v3/provision/list — list provisioning profiles.
   * `appId` (required) and `provisionId` travel as HTTP headers; pagination
   * (`fromRecCount`/`maxReqCount`) as query params.
   */
  listProfiles(params: ListProfilesParams): Promise<ListProfilesResponse> {
    const { appId, provisionId, fromRecCount, maxReqCount } = params;
    return this.http.get('/publish/v3/provision/list', {
      headers: {
        appId: String(appId),
        ...(provisionId !== undefined ? { provisionId: String(provisionId) } : {}),
      },
      query: { fromRecCount, maxReqCount },
    });
  }

  /** PUT /publish/v3/provision — update the devices bound to a profile. */
  updateProfileDevices(params: UpdateProfileDevicesParams): Promise<UpdateProfileDevicesResponse> {
    return this.http.put('/publish/v3/provision', { body: params });
  }

  /** DELETE /publish/v2/provision — delete a provisioning profile. */
  deleteProfile(params: { id: string }): Promise<AgcResponse> {
    return this.http.delete('/publish/v2/provision', { query: { id: params.id } });
  }

  // ---- Devices ------------------------------------------------------------

  /** GET /publish/v2/device/list — list registered test devices. */
  listDevices(query: {
    deviceName?: string;
    fromRecCount?: number;
    maxReqCount?: number;
    order?: number;
  } = {}): Promise<AgcResponse> {
    return this.http.get('/publish/v2/device/list', { query });
  }

  /** POST /publish/v2/device — batch add devices. */
  addDevices(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/device', { body });
  }

  /** POST /publish/v2/device/delete — delete devices (max 1000 ids). */
  deleteDevices(body: { deviceIdList: string[] }): Promise<AgcResponse> {
    return this.http.post('/publish/v2/device/delete', { body });
  }

  // ---- Restricted ACL permissions ----------------------------------------

  /** POST /provision/v1/user/permission/apply/list — list applicable ACL permissions. */
  listApplicableAclPermissions(appId: string, body: Record<string, unknown> = {}): Promise<AgcResponse> {
    return this.http.post('/provision/v1/user/permission/apply/list', { body, headers: { appId } });
  }

  /** POST /provision/v1/user/permission/apply — apply for restricted ACL permissions. */
  applyAclPermission(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/provision/v1/user/permission/apply', { body, headers: { appId } });
  }

  /** GET /provision/v1/user/permission/apply/status — query ACL application status. */
  getAclApplyStatus(appId: string): Promise<AgcResponse> {
    return this.http.get('/provision/v1/user/permission/apply/status', { headers: { appId } });
  }

  /** GET /provision/v1/user/permission — query already-applied restricted ACL permissions. */
  listAppliedAclPermissions(appId: string): Promise<AgcResponse> {
    return this.http.get('/provision/v1/user/permission', { headers: { appId } });
  }
}

export interface CreateAppIdResponse extends AgcResponse {
  appId?: string;
  [key: string]: unknown;
}

// ---- Signing certificates ---------------------------------------------------

/** A signing certificate record as returned by the cert list/apply endpoints. */
export interface CertInfo {
  id?: string;
  certName?: string;
  certType?: number;
  createTime?: string;
  expireTime?: string;
  certDownloadUrl?: string;
  [key: string]: unknown;
}

/** Body for `applyCert` — certType 1=debug, 2=release. */
export interface ApplyCertParams {
  csr: string;
  certName: string;
  certType: number;
  [key: string]: unknown;
}

export interface ApplyCertResponse extends AgcResponse {
  certInfo?: CertInfo;
  [key: string]: unknown;
}

/** Body for `listCerts`. */
export interface ListCertsParams {
  certType?: number;
  certIds?: string[];
  [key: string]: unknown;
}

export interface ListCertsResponse extends AgcResponse {
  /** Cert list (the docs table says `certInfo`, but responses carry `certList`). */
  certList?: CertInfo[];
  certInfo?: CertInfo[];
  [key: string]: unknown;
}

// ---- Provisioning profiles ---------------------------------------------------

/** A provisioning profile record as returned by the provision endpoints. */
export interface ProvisionInfo {
  id?: string;
  provisionName?: string;
  provisionType?: number;
  certName?: string;
  deviceList?: string[];
  provisionDownloadUrl?: string;
  updateTime?: string;
  expireTime?: string;
  appId?: string;
  [key: string]: unknown;
}

/** Body for `applyProfile` — provisionType 1=debug, 2=release. */
export interface ApplyProfileParams {
  provisionName: string;
  provisionType: number;
  certId: string;
  appId: string;
  deviceIdList?: string[];
  aclPermissionList?: string[];
  [key: string]: unknown;
}

export interface ApplyProfileResponse extends AgcResponse {
  provisionInfo?: ProvisionInfo;
  [key: string]: unknown;
}

/**
 * Params for `listProfiles`. `appId` (required) and `provisionId` are sent as
 * HTTP headers; pagination goes in the query string.
 */
export interface ListProfilesParams {
  appId: string;
  provisionId?: string;
  fromRecCount?: number;
  maxReqCount?: number;
}

export interface ListProfilesResponse extends AgcResponse {
  totalCount?: number;
  provisionList?: ProvisionInfo[];
  [key: string]: unknown;
}

/** Body for `updateProfileDevices`. */
export interface UpdateProfileDevicesParams {
  provisionId: string;
  deviceIdList: string[];
  [key: string]: unknown;
}

export interface UpdateProfileDevicesResponse extends AgcResponse {
  provisionInfo?: ProvisionInfo;
  [key: string]: unknown;
}
