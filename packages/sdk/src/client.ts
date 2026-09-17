import { ServiceAccountAuth, ServiceAccountCredentials } from './auth/serviceAccount';
import { ApiClientAuth, ApiClientCredentials } from './auth/apiClient';
import { AgcCredentialsError } from './errors';
import { resolveBaseUrl, type AgcSite } from './config';
import { HttpClient } from './http';
import { PublishingResource } from './resources/publishing';
import { ProvisioningResource } from './resources/provisioning';
import { TestingResource } from './resources/testing';
import { ReportsResource } from './resources/reports';
import { CommentsResource } from './resources/comments';
import { UploadResource } from './resources/upload';
import { DomainResource } from './resources/domain';
import { PmsResource } from './resources/pms';

export interface AgcClientOptions {
  /**
   * Service Account credentials, or use {@link AgcClient.fromFile} to load
   * from disk. Optional only when `apiClient` is given — every resource
   * except `pms` and the APM metric endpoints of `reports` requires Service
   * Account auth.
   */
  credentials?: ServiceAccountCredentials;
  /**
   * API Client (OAuth2 client_credentials) credentials for the PMS resource,
   * the APM crash/app-freeze metric endpoints of `reports`, and the
   * `comments` resource, or use {@link AgcClient.fromApiClientFile} to load
   * from disk. Those endpoints reject Service Account JWTs; without this,
   * they fall back to Service Account auth (and will fail).
   */
  apiClient?: ApiClientCredentials;
  /** Region site (`CN` default) or an explicit base URL. */
  site?: AgcSite | string;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
  /** Optional per-request hook (logging/tracing). */
  onRequest?: (info: { method: string; url: string }) => void;
}

/**
 * Entry point to the AppGallery Connect API.
 *
 * ```ts
 * const agc = AgcClient.fromFile('./my-key.private.json');
 * const app = await agc.publishing.getAppInfo({ appId: '123' });
 * ```
 */
export class AgcClient {
  /** Service Account auth — `undefined` when constructed with `apiClient` only. */
  readonly auth?: ServiceAccountAuth;
  /** API Client auth for the PMS and APM metric resources — `undefined` when not configured. */
  readonly apiClientAuth?: ApiClientAuth;
  readonly http: HttpClient;

  readonly publishing: PublishingResource;
  readonly provisioning: ProvisioningResource;
  readonly testing: TestingResource;
  readonly reports: ReportsResource;
  readonly comments: CommentsResource;
  readonly upload: UploadResource;
  readonly domain: DomainResource;
  readonly pms: PmsResource;

  constructor(options: AgcClientOptions) {
    if (!options.credentials && !options.apiClient) {
      throw new AgcCredentialsError(
        'No credentials: pass Service Account `credentials` and/or API Client `apiClient` credentials.',
      );
    }
    const baseUrl = resolveBaseUrl(options.site);
    if (options.credentials) {
      this.auth = new ServiceAccountAuth(options.credentials);
    }
    if (options.apiClient) {
      this.apiClientAuth = new ApiClientAuth(options.apiClient, {
        baseUrl,
        timeoutMs: options.timeoutMs,
      });
    }
    this.http = new HttpClient({
      baseUrl,
      auth: this.auth,
      timeoutMs: options.timeoutMs,
      onRequest: options.onRequest,
    });

    this.publishing = new PublishingResource(this.http);
    this.provisioning = new ProvisioningResource(this.http);
    this.testing = new TestingResource(this.http);
    this.reports = new ReportsResource(this.http, this.apiClientAuth);
    this.comments = new CommentsResource(this.http, this.apiClientAuth);
    this.upload = new UploadResource(this.http);
    this.domain = new DomainResource(this.http);
    this.pms = new PmsResource(this.http, this.apiClientAuth);
  }

  /** Construct a client from a `*.private.json` Service Account credentials file. */
  static fromFile(path: string, options: Omit<AgcClientOptions, 'credentials'> = {}): AgcClient {
    const { loadCredentialsFromFile } = require('./auth/serviceAccount') as typeof import('./auth/serviceAccount');
    return new AgcClient({ ...options, credentials: loadCredentialsFromFile(path) });
  }

  /** Construct a client from an API Client credentials file (for the PMS resource). */
  static fromApiClientFile(path: string, options: Omit<AgcClientOptions, 'apiClient'> = {}): AgcClient {
    const { loadApiClientFromFile } = require('./auth/apiClient') as typeof import('./auth/apiClient');
    return new AgcClient({ ...options, apiClient: loadApiClientFromFile(path) });
  }
}
