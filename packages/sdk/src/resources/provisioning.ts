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
  applyCert(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v3/cert', { body });
  }

  /** POST /publish/v3/cert/list — query certificates. */
  listCerts(body: Record<string, unknown> = {}): Promise<AgcResponse> {
    return this.http.post('/publish/v3/cert/list', { body });
  }

  /** POST /publish/v2/cert/delete — delete a certificate. */
  deleteCert(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/cert/delete', { body });
  }

  // ---- Certificate fingerprints ------------------------------------------

  /** GET /provision/v1/fingerprints — query certificate fingerprints. */
  listFingerprints(query: Record<string, string>): Promise<AgcResponse> {
    return this.http.get('/provision/v1/fingerprints', { query });
  }

  /** POST /provision/v1/fingerprints — add a certificate fingerprint. */
  addFingerprint(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/provision/v1/fingerprints', { body });
  }

  /** DELETE /provision/v1/fingerprints — delete a certificate fingerprint. */
  deleteFingerprint(query: Record<string, string>): Promise<AgcResponse> {
    return this.http.delete('/provision/v1/fingerprints', { query });
  }

  // ---- Provisioning profiles ---------------------------------------------

  /** POST /publish/v3/provision — apply for a provisioning profile. */
  applyProfile(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v3/provision', { body });
  }

  /** GET /publish/v3/provision/list — list provisioning profiles. */
  listProfiles(query: Record<string, string> = {}): Promise<AgcResponse> {
    return this.http.get('/publish/v3/provision/list', { query });
  }

  /** PUT /publish/v3/provision — update the devices bound to a profile. */
  updateProfileDevices(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.put('/publish/v3/provision', { body });
  }

  /** DELETE /publish/v2/provision — delete a provisioning profile. */
  deleteProfile(query: Record<string, string>): Promise<AgcResponse> {
    return this.http.delete('/publish/v2/provision', { query });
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

  /** POST /publish/v2/device/delete — delete devices. */
  deleteDevices(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/device/delete', { body });
  }

  // ---- Restricted ACL permissions ----------------------------------------

  /** POST /provision/v1/user/permission/apply/list — list applicable ACL permissions. */
  listApplicableAclPermissions(body: Record<string, unknown> = {}): Promise<AgcResponse> {
    return this.http.post('/provision/v1/user/permission/apply/list', { body });
  }

  /** POST /provision/v1/user/permission/apply — apply for restricted ACL permissions. */
  applyAclPermission(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/provision/v1/user/permission/apply', { body });
  }

  /** GET /provision/v1/user/permission/apply/status — query ACL application status. */
  getAclApplyStatus(query: Record<string, string>): Promise<AgcResponse> {
    return this.http.get('/provision/v1/user/permission/apply/status', { query });
  }

  /** GET /provision/v1/user/permission — query already-applied restricted ACL permissions. */
  listAppliedAclPermissions(query: Record<string, string> = {}): Promise<AgcResponse> {
    return this.http.get('/provision/v1/user/permission', { query });
  }
}

export interface CreateAppIdResponse extends AgcResponse {
  appId?: string;
  [key: string]: unknown;
}
