import { BaseResource } from './base';
import type { AgcResponse } from '../types';

/**
 * Domain Management API — manage business-domain configuration for atomic
 * services (元服务).
 */
export class DomainResource extends BaseResource {
  /** GET /dms/domain-manage/v1/app/domain — query an atomic service's domain config. */
  getConfig(query: Record<string, string>): Promise<AgcResponse> {
    return this.http.get('/dms/domain-manage/v1/app/domain', { query });
  }

  /** POST /dms/domain-manage/v1/app/domain — create/update domain config. */
  setConfig(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/dms/domain-manage/v1/app/domain', { body });
  }

  /** POST /dms/domain-manage/v1/app/domain/pre-check — pre-check a business-domain config. */
  preCheck(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/dms/domain-manage/v1/app/domain/pre-check', { body });
  }

  /** GET /dms/domain-manage/v1/app/domain/config — query modification count / config limits. */
  getLimits(query: Record<string, string>): Promise<AgcResponse> {
    return this.http.get('/dms/domain-manage/v1/app/domain/config', { query });
  }

  /** GET /dms/domain-manage/v1/app/domain/verify-file — download the domain verification file. */
  getVerifyFile(query: Record<string, string>): Promise<AgcResponse> {
    return this.http.get('/dms/domain-manage/v1/app/domain/verify-file', { query });
  }
}
