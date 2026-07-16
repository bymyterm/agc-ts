/**
 * Error types thrown by the AGC SDK.
 */

/** Base class for every error the SDK raises. */
export class AgcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** Thrown when Service Account credentials are missing or malformed. */
export class AgcCredentialsError extends AgcError {}

/**
 * Thrown when a transport-level failure happens (non-2xx HTTP status,
 * network error, unparseable body).
 */
export class AgcHttpError extends AgcError {
  constructor(
    message: string,
    readonly status: number,
    readonly method: string,
    readonly url: string,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

/**
 * Thrown when the HTTP call succeeds (2xx) but the AGC business layer
 * reports a non-zero return code in the `ret` field.
 */
export class AgcApiError extends AgcError {
  constructor(
    message: string,
    readonly code: number,
    readonly method: string,
    readonly url: string,
    readonly response?: unknown,
  ) {
    super(message);
  }
}
