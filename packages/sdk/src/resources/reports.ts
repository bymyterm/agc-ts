import { BaseResource } from './base';
import type { ApiClientAuth } from '../auth/apiClient';
import type { HttpClient } from '../http';
import type { AgcResponse, QueryParams } from '../types';

/** Time-window + filter payload shared by the APM metric endpoints. */
export interface MetricQuery {
  /** Start time, epoch milliseconds. */
  startTime: number;
  /** End time, epoch milliseconds. */
  endTime: number;
  filters?: {
    fingerprints?: string[];
    appVersions?: string[];
    osVersions?: string[];
    deviceNames?: string[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** APM metric request: the query body plus the mandatory header fields. */
export interface MetricParams extends MetricQuery {
  /** App ID — sent as the `appId` request header. */
  appId: string;
  /** Package name — sent as the `packageName` request header (mandatory). */
  packageName: string;
}

/**
 * Reports API — APM quality metrics (crash / app-freeze) and analytics report
 * files (downloads, install failures, user analysis, distribution, VoC).
 *
 * Auth notes:
 * - The APM metric endpoints accept **API Client** auth only (OAuth2
 *   `client_credentials`): `client_id` rides as its own header next to the
 *   exchanged Bearer token, and both `appId` and `packageName` headers are
 *   mandatory. Service Account JWTs are rejected with 401. When no
 *   {@link ApiClientAuth} is configured, requests fall back to the Service
 *   Account auth of the shared HttpClient (and will fail).
 * - The analytics export endpoints authenticate with Service Account auth
 *   like the rest of the Connect API and carry the app id both in the path and
 *   as an `appId` header. Export dates are `YYYYMMDD`.
 */
export class ReportsResource extends BaseResource {
  constructor(http: HttpClient, private readonly apiClientAuth?: ApiClientAuth) {
    super(http);
  }

  /** POST /apm/api/v1/hap/query/crash/metric — crash metrics for an app. */
  getCrashMetric(params: MetricParams): Promise<AgcResponse> {
    return this.metricCall('/apm/api/v1/hap/query/crash/metric', params);
  }

  /** POST /apm/api/v1/hap/query/app-freeze/metric — app-freeze (ANR) metrics. */
  getAppFreezeMetric(params: MetricParams): Promise<AgcResponse> {
    return this.metricCall('/apm/api/v1/hap/query/app-freeze/metric', params);
  }

  private async metricCall(path: string, params: MetricParams): Promise<AgcResponse> {
    const { appId, packageName, ...body } = params;
    const headers: Record<string, string> = { appId, packageName };
    if (this.apiClientAuth) {
      headers.client_id = this.apiClientAuth.clientId;
      headers.Authorization = `Bearer ${await this.apiClientAuth.getToken()}`;
    }
    return this.http.post(path, { body, headers });
  }

  /** POST /report/harmony-report/v1/harmony/analyticsReport/{appId} — metric data for app/service reports. */
  getAnalyticsReport(appId: string, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post(`/report/harmony-report/v1/harmony/analyticsReport/${encodeURIComponent(appId)}`, { body, headers: { appId } });
  }

  /** GET /report/harmony-report/v1/harmony/userAnalysisExport/{appId} — user-analysis report file. */
  getUserAnalysisExport(appId: string, query: QueryParams): Promise<AgcResponse> {
    return this.http.get(`/report/harmony-report/v1/harmony/userAnalysisExport/${encodeURIComponent(appId)}`, { query, headers: { appId } });
  }

  /** GET /report/harmony-report/v1/harmony/appDownloadAnalysisExport/{appId} — download/install report file. */
  getAppDownloadExport(appId: string, query: QueryParams): Promise<AgcResponse> {
    return this.http.get(`/report/harmony-report/v1/harmony/appDownloadAnalysisExport/${encodeURIComponent(appId)}`, { query, headers: { appId } });
  }

  /** GET /report/harmony-report/v1/harmony/installFailedAnalysisExport/{appId} — install-failure report file. */
  getInstallFailedExport(appId: string, query: QueryParams): Promise<AgcResponse> {
    return this.http.get(`/report/harmony-report/v1/harmony/installFailedAnalysisExport/${encodeURIComponent(appId)}`, { query, headers: { appId } });
  }

  /** GET /report/harmony-report/v1/fa/distributeAnalysisExport/{appId} — atomic-service distribution report file. */
  getDistributeExport(appId: string, query: QueryParams): Promise<AgcResponse> {
    return this.http.get(`/report/harmony-report/v1/fa/distributeAnalysisExport/${encodeURIComponent(appId)}`, { query, headers: { appId } });
  }

  /** GET /report/harmony-report/v1/harmony/voc-report/{appId} — app VoC (voice-of-customer) details. */
  getVocReport(appId: string, query: QueryParams): Promise<AgcResponse> {
    return this.http.get(`/report/harmony-report/v1/harmony/voc-report/${encodeURIComponent(appId)}`, { query, headers: { appId } });
  }
}
