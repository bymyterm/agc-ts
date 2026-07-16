/**
 * Common types shared across AGC API groups.
 */

/** Standard `ret` envelope returned by nearly every AGC endpoint. */
export interface ConnectRet {
  /** Return code; 0 means success. See per-group error codes + common error codes. */
  code: number;
  /** Human-readable description of the return code. */
  msg: string;
}

/** Any AGC response that carries a `ret` envelope. */
export interface AgcResponse {
  ret?: ConnectRet;
  [key: string]: unknown;
}

/** Query-parameter primitive values accepted by the request builder. */
export type QueryValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryValue | QueryValue[]>;
