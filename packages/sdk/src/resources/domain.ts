import { BaseResource } from './base';
import { assertRet } from '../http';
import type { AgcResponse } from '../types';

/** `server` = server domains (request/socket/upload/download), `business` = web-view domains. */
export type DomainCategory = 'server' | 'business';

/**
 * Domain Management API — manage business-domain configuration for atomic
 * services (元服务). `appId` travels as a header, except on {@link getLimits}.
 */
export class DomainResource extends BaseResource {
  /** GET /dms/domain-manage/v1/app/domain — query an atomic service's domain config. */
  getConfig(appId: string, params: { category: DomainCategory }): Promise<AgcResponse> {
    return this.http.get('/dms/domain-manage/v1/app/domain', {
      query: { category: params.category },
      headers: { appId },
    });
  }

  /**
   * POST /dms/domain-manage/v1/app/domain — replace the domain config of one
   * category. `body.domains` is the full list (max 3000), not a delta.
   */
  setConfig(appId: string, params: { category: DomainCategory }, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/dms/domain-manage/v1/app/domain', {
      query: { category: params.category },
      body,
      headers: { appId },
    });
  }

  /** POST /dms/domain-manage/v1/app/domain/pre-check — pre-check a business-domain config. */
  preCheck(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/dms/domain-manage/v1/app/domain/pre-check', { body, headers: { appId } });
  }

  /** GET /dms/domain-manage/v1/app/domain/config — query modification count / config limits. */
  getLimits(appId: string): Promise<AgcResponse> {
    return this.http.get('/dms/domain-manage/v1/app/domain/config', { query: { appId } });
  }

  /** GET /dms/domain-manage/v1/app/domain/verify-file — the domain verification file's content. */
  async getVerifyFile(appId: string): Promise<string> {
    const path = '/dms/domain-manage/v1/app/domain/verify-file';
    const response = await this.http.requestRaw('GET', path, { headers: { appId } });
    const text = await response.text();
    // Success is the raw file; a business failure still arrives as a `ret` envelope.
    let envelope: unknown;
    try {
      envelope = JSON.parse(text);
    } catch {
      return text;
    }
    assertRet(envelope, 'GET', path);
    return text;
  }
}
