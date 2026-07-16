import { ServiceAccountAuth, ServiceAccountCredentials } from './auth/serviceAccount';
import { resolveBaseUrl, type AgcSite } from './config';
import { HttpClient } from './http';
import { PublishingResource } from './resources/publishing';
import { ProvisioningResource } from './resources/provisioning';
import { TestingResource } from './resources/testing';
import { ReportsResource } from './resources/reports';
import { UploadResource } from './resources/upload';
import { DomainResource } from './resources/domain';

export interface AgcClientOptions {
  /** Credentials object, or use {@link AgcClient.fromFile} to load from disk. */
  credentials: ServiceAccountCredentials;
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
  readonly auth: ServiceAccountAuth;
  readonly http: HttpClient;

  readonly publishing: PublishingResource;
  readonly provisioning: ProvisioningResource;
  readonly testing: TestingResource;
  readonly reports: ReportsResource;
  readonly upload: UploadResource;
  readonly domain: DomainResource;

  constructor(options: AgcClientOptions) {
    this.auth = new ServiceAccountAuth(options.credentials);
    this.http = new HttpClient({
      baseUrl: resolveBaseUrl(options.site),
      auth: this.auth,
      timeoutMs: options.timeoutMs,
      onRequest: options.onRequest,
    });

    this.publishing = new PublishingResource(this.http);
    this.provisioning = new ProvisioningResource(this.http);
    this.testing = new TestingResource(this.http);
    this.reports = new ReportsResource(this.http);
    this.upload = new UploadResource(this.http);
    this.domain = new DomainResource(this.http);
  }

  /** Construct a client from a `*.private.json` credentials file. */
  static fromFile(path: string, options: Omit<AgcClientOptions, 'credentials'> = {}): AgcClient {
    const { loadCredentialsFromFile } = require('./auth/serviceAccount') as typeof import('./auth/serviceAccount');
    return new AgcClient({ ...options, credentials: loadCredentialsFromFile(path) });
  }
}
