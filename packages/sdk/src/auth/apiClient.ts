import { readFileSync } from 'node:fs';
import { AgcApiError, AgcCredentialsError, AgcHttpError } from '../errors';
import { assertRet } from '../http';

/**
 * Shape of the API Client credential file downloaded from AGC
 * (用户和权限 → API 密钥 → Connect API → API 客户端). The API Client must be
 * team-level (project = N/A) with an administrator role — a project-scoped
 * client gets 403 on every call.
 */
export interface ApiClientCredentials {
  client_id: string;
  client_secret: string;
  type?: string;
  developer_id?: string | number;
  /** `N/A` for team-level clients. */
  project_id?: string | number;
  configuration_version?: string;
  region?: string;
}

/** Default token endpoint host (the CN site); region sites swap the host. */
const DEFAULT_BASE_URL = 'https://connect-api.cloud.huawei.com';

/** Refresh the cached access token this many seconds before it expires. */
const REFRESH_SKEW_SECONDS = 300;

export interface ApiClientAuthOptions {
  /** Normalized API base, e.g. `https://connect-api.cloud.huawei.com` (no `/api`, no trailing slash). */
  baseUrl?: string;
  /** Token-request timeout in milliseconds. Default: 60_000. */
  timeoutMs?: number;
  /** Injectable clock (seconds since epoch) — primarily for testing. */
  now?: () => number;
}

/** Load and validate API Client credentials from a JSON file. */
export function loadApiClientFromFile(path: string): ApiClientCredentials {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (err) {
    throw new AgcCredentialsError(`Cannot read API Client credentials file at "${path}": ${(err as Error).message}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new AgcCredentialsError(`API Client credentials file "${path}" is not valid JSON: ${(err as Error).message}`);
  }
  return validateApiClientCredentials(parsed);
}

/** Validate an API Client credentials object, throwing if required fields are missing. */
export function validateApiClientCredentials(value: unknown): ApiClientCredentials {
  if (typeof value !== 'object' || value === null) {
    throw new AgcCredentialsError('API Client credentials must be a JSON object.');
  }
  const c = value as Record<string, unknown>;
  for (const field of ['client_id', 'client_secret'] as const) {
    if (typeof c[field] !== 'string' || (c[field] as string).length === 0) {
      throw new AgcCredentialsError(`API Client credentials are missing required field "${field}".`);
    }
  }
  return value as ApiClientCredentials;
}

interface TokenResponse {
  access_token?: string;
  /** Seconds until expiry (observed: 172799 ≈ 48 h). */
  expires_in?: number;
  ret?: { code?: number; msg?: string };
}

/**
 * OAuth2 `client_credentials` auth for the API-Client-only AGC endpoints
 * (e.g. PMS, which rejects Service Account JWTs with 401).
 *
 * Unlike {@link ServiceAccountAuth} there IS a token-exchange step:
 * `POST {baseUrl}/api/oauth2/v1/token` with `{grant_type, client_id,
 * client_secret}` returns an `access_token` (~48 h TTL) which then rides
 * `Authorization: Bearer <token>` while `client_id` goes in its own header.
 * Tokens are cached and re-fetched shortly before expiry.
 */
export class ApiClientAuth {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private cachedToken?: string;
  private cachedExp = 0;
  private inflight?: Promise<string>;

  constructor(
    private readonly credentials: ApiClientCredentials,
    options: ApiClientAuthOptions = {},
  ) {
    validateApiClientCredentials(credentials);
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
  }

  /** Construct directly from a credentials file path. */
  static fromFile(path: string, options: ApiClientAuthOptions = {}): ApiClientAuth {
    return new ApiClientAuth(loadApiClientFromFile(path), options);
  }

  /** The `client_id` these credentials authenticate as (also sent as the `client_id` header). */
  get clientId(): string {
    return this.credentials.client_id;
  }

  /** Return a valid access token, fetching a fresh one if needed. */
  async getToken(): Promise<string> {
    const now = this.now();
    if (this.cachedToken && now < this.cachedExp - REFRESH_SKEW_SECONDS) {
      return this.cachedToken;
    }
    // De-duplicate concurrent refreshes.
    this.inflight ??= this.fetchToken().finally(() => {
      this.inflight = undefined;
    });
    return this.inflight;
  }

  private async fetchToken(): Promise<string> {
    const url = `${this.baseUrl}/api/oauth2/v1/token`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          grant_type: 'client_credentials',
          client_id: this.credentials.client_id,
          client_secret: this.credentials.client_secret,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      const reason = (err as Error).name === 'AbortError' ? `timed out after ${this.timeoutMs}ms` : (err as Error).message;
      throw new AgcHttpError(`Request to POST ${url} failed: ${reason}`, 0, 'POST', url);
    } finally {
      clearTimeout(timer);
    }

    const text = await response.text();
    let data: TokenResponse;
    try {
      data = text ? (JSON.parse(text) as TokenResponse) : {};
    } catch {
      throw new AgcHttpError(`Response from POST ${url} was not valid JSON`, response.status, 'POST', url, text);
    }
    if (!response.ok) {
      throw new AgcHttpError(`HTTP ${response.status} from POST ${url}`, response.status, 'POST', url, data);
    }
    assertRet(data, 'POST', url);
    if (!data.access_token) {
      throw new AgcApiError(`Token endpoint returned no access_token (POST ${url})`, 0, 'POST', url, data);
    }
    this.cachedToken = data.access_token;
    this.cachedExp = this.now() + (data.expires_in ?? 172799);
    return data.access_token;
  }
}
