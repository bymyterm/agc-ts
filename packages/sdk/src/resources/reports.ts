import { BaseResource } from './base';
import type { AgcResponse } from '../types';

/** Time-window + filter payload shared by the APM metric endpoints. */
export interface MetricQuery {
  /** Start time, epoch milliseconds. */
  startTime: number;
  /** End time, epoch milliseconds. */
  endTime: number;
  startVersion?: string;
  endVersion?: string;
  filters?: {
    fingerprints?: string[];
    appVersions?: string[];
    osVersions?: string[];
    deviceNames?: string[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/**
 * Reports API — APM quality metrics (crash / app-freeze) and analytics report
 * files (downloads, install failures, user analysis, distribution, VoC).
 *
 * The APM metric endpoints take `appId` as a request header; the analytics
 * export endpoints take their parameters as query strings.
 */
export class ReportsResource extends BaseResource {
  /** POST /apm/api/v1/hap/query/crash/metric — crash metrics for an app. */
  getCrashMetric(appId: string, query: MetricQuery): Promise<AgcResponse> {
    return this.http.post('/apm/api/v1/hap/query/crash/metric', { body: query, headers: { appId } });
  }

  /** POST /apm/api/v1/hap/query/app-freeze/metric — app-freeze (ANR) metrics. */
  getAppFreezeMetric(appId: string, query: MetricQuery): Promise<AgcResponse> {
    return this.http.post('/apm/api/v1/hap/query/app-freeze/metric', { body: query, headers: { appId } });
  }

  /** POST /report/harmony-report/v1/harmony/analyticsReport/ — metric data for app/service reports. */
  getAnalyticsReport(body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/report/harmony-report/v1/harmony/analyticsReport/', { body });
  }

  /** GET /report/harmony-report/v1/harmony/userAnalysisExport/ — user-analysis report file. */
  getUserAnalysisExport(query: Record<string, string | number>): Promise<AgcResponse> {
    return this.http.get('/report/harmony-report/v1/harmony/userAnalysisExport/', { query });
  }

  /** GET /report/harmony-report/v1/harmony/appDownloadAnalysisExport/ — download/install report file. */
  getAppDownloadExport(query: Record<string, string | number>): Promise<AgcResponse> {
    return this.http.get('/report/harmony-report/v1/harmony/appDownloadAnalysisExport/', { query });
  }

  /** GET /report/harmony-report/v1/harmony/installFailedAnalysisExport/ — install-failure report file. */
  getInstallFailedExport(query: Record<string, string | number>): Promise<AgcResponse> {
    return this.http.get('/report/harmony-report/v1/harmony/installFailedAnalysisExport/', { query });
  }

  /** GET /report/harmony-report/v1/fa/distributeAnalysisExport/ — atomic-service distribution report file. */
  getDistributeExport(query: Record<string, string | number>): Promise<AgcResponse> {
    return this.http.get('/report/harmony-report/v1/fa/distributeAnalysisExport/', { query });
  }

  /** GET /report/harmony-report/v1/harmony/voc-report/ — app VoC (voice-of-customer) details. */
  getVocReport(query: Record<string, string | number>): Promise<AgcResponse> {
    return this.http.get('/report/harmony-report/v1/harmony/voc-report/', { query });
  }
}
