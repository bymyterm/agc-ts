import { ServiceAccountAuth } from './auth/serviceAccount';
import { AgcApiError, AgcHttpError } from './errors';
import type { AgcResponse, QueryParams } from './types';

export interface HttpClientOptions {
  /** Normalized API base, e.g. `https://connect-api.cloud.huawei.com` (no `/api`, no trailing slash). */
  baseUrl: string;
  /** Service Account auth for the default `Authorization` header; omit for API-Client-only use. */
  auth?: ServiceAccountAuth;
  /** Request timeout in milliseconds. Default: 60_000. */
  timeoutMs?: number;
  /** Optional hook for logging/inspecting every request. */
  onRequest?: (info: { method: string; url: string }) => void;
}

export interface RequestOptions {
  query?: QueryParams;
  /** JSON body — serialized with `Content-Type: application/json`. */
  body?: unknown;
  /** Extra headers merged over the defaults. */
  headers?: Record<string, string>;
  /** Skip the automatic `ret.code !== 0` business-error check. */
  skipRetCheck?: boolean;
}

/** Serialize query params, dropping null/undefined and expanding arrays. */
function buildQuery(params?: QueryParams): string {
  if (!params) return '';
  const usp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) {
      for (const v of value) {
        if (v !== null && v !== undefined) usp.append(key, String(v));
      }
    } else {
      usp.append(key, String(value));
    }
  }
  const s = usp.toString();
  return s ? `?${s}` : '';
}

/**
 * Thin HTTP layer over `fetch` that injects Service Account auth, serializes
 * JSON, and surfaces both transport and business-layer errors.
 */
export class HttpClient {
  private readonly timeoutMs: number;

  constructor(private readonly opts: HttpClientOptions) {
    this.timeoutMs = opts.timeoutMs ?? 60_000;
  }

  /**
   * The Service Account's `sub_account`, or `undefined` when the client was
   * built without Service Account credentials.
   *
   * Note: this is NOT an API Client `client_id`. Resources that need a
   * `client_id` header (PMS, APM metrics, comments) should take it from
   * `ApiClientAuth.clientId`; PMS falls back to this value only when no API
   * Client is configured, and the gateway will then reject the request.
   */
  get clientId(): string | undefined {
    return this.opts.auth?.subAccount;
  }

  /** Perform a request and parse the JSON body, checking the `ret` envelope. */
  async request<T extends AgcResponse = AgcResponse>(
    method: string,
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    const { response, url } = await this.fetch(method, path, options);
    const text = await response.text();
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new AgcHttpError(
        `Response from ${method} ${url} was not valid JSON`,
        response.status,
        method,
        url,
        text,
      );
    }
    if (!response.ok) {
      throw new AgcHttpError(
        `HTTP ${response.status} from ${method} ${url}`,
        response.status,
        method,
        url,
        data,
      );
    }
    if (!options.skipRetCheck) {
      assertRet(data, method, url);
    }
    return data as T;
  }

  /** Perform a request and return the raw `Response` (for binary/file downloads). */
  async requestRaw(method: string, path: string, options: RequestOptions = {}): Promise<Response> {
    const { response, url } = await this.fetch(method, path, options);
    if (!response.ok) {
      throw new AgcHttpError(
        `HTTP ${response.status} from ${method} ${url}`,
        response.status,
        method,
        url,
      );
    }
    return response;
  }

  get<T extends AgcResponse = AgcResponse>(path: string, options?: RequestOptions) {
    return this.request<T>('GET', path, options);
  }
  post<T extends AgcResponse = AgcResponse>(path: string, options?: RequestOptions) {
    return this.request<T>('POST', path, options);
  }
  put<T extends AgcResponse = AgcResponse>(path: string, options?: RequestOptions) {
    return this.request<T>('PUT', path, options);
  }
  delete<T extends AgcResponse = AgcResponse>(path: string, options?: RequestOptions) {
    return this.request<T>('DELETE', path, options);
  }

  private async fetch(
    method: string,
    path: string,
    options: RequestOptions,
  ): Promise<{ response: Response; url: string }> {
    const url = `${this.opts.baseUrl}/api${path.startsWith('/') ? path : `/${path}`}${buildQuery(options.query)}`;
    this.opts.onRequest?.({ method, url });

    const headers: Record<string, string> = {
      ...(this.opts.auth ? { Authorization: `Bearer ${this.opts.auth.getToken()}` } : {}),
      Accept: 'application/json',
      ...options.headers,
    };

    let bodyInit: string | undefined;
    if (options.body !== undefined) {
      bodyInit = JSON.stringify(options.body);
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(url, {
        method,
        headers,
        body: bodyInit,
        signal: controller.signal,
      });
      return { response, url };
    } catch (err) {
      const reason = (err as Error).name === 'AbortError' ? `timed out after ${this.timeoutMs}ms` : (err as Error).message;
      throw new AgcHttpError(`Request to ${method} ${url} failed: ${reason}`, 0, method, url);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Throw an {@link AgcApiError} if the response carries a non-zero `ret.code`. */
export function assertRet(data: unknown, method: string, url: string): void {
  if (typeof data === 'object' && data !== null && 'ret' in data) {
    const ret = (data as AgcResponse).ret;
    if (ret && typeof ret.code === 'number' && ret.code !== 0) {
      throw new AgcApiError(
        `AGC API error ${ret.code}: ${ret.msg ?? 'unknown error'} (${method} ${url})`,
        ret.code,
        method,
        url,
        data,
      );
    }
  }
}
