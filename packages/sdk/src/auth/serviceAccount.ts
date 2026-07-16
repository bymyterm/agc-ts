import { createPrivateKey, createSign, constants, KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AgcCredentialsError } from '../errors';

/**
 * Shape of the `*.private.json` credential file downloaded from AGC when a
 * Service Account key is created.
 */
export interface ServiceAccountCredentials {
  project_id?: string;
  key_id: string;
  private_key: string;
  sub_account: string;
  auth_uri?: string;
  token_uri?: string;
  auth_provider_cert_uri?: string;
  client_cert_uri?: string;
}

/** Default audience — the AGC OAuth token endpoint the JWT is issued for. */
const DEFAULT_AUDIENCE = 'https://oauth-login.cloud.huawei.com/oauth2/v3/token';

/** JWT lifetime in seconds (the AGC spec requires exp = iat + 3600). */
const JWT_TTL_SECONDS = 3600;

/** Refresh the cached JWT this many seconds before it actually expires. */
const REFRESH_SKEW_SECONDS = 300;

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Load and validate credentials from a `*.private.json` file. */
export function loadCredentialsFromFile(path: string): ServiceAccountCredentials {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (err) {
    throw new AgcCredentialsError(`Cannot read credentials file at "${path}": ${(err as Error).message}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new AgcCredentialsError(`Credentials file "${path}" is not valid JSON: ${(err as Error).message}`);
  }
  return validateCredentials(parsed);
}

/** Validate a credentials object, throwing if required fields are missing. */
export function validateCredentials(value: unknown): ServiceAccountCredentials {
  if (typeof value !== 'object' || value === null) {
    throw new AgcCredentialsError('Credentials must be a JSON object.');
  }
  const c = value as Record<string, unknown>;
  for (const field of ['key_id', 'private_key', 'sub_account'] as const) {
    if (typeof c[field] !== 'string' || (c[field] as string).length === 0) {
      throw new AgcCredentialsError(`Credentials are missing required field "${field}".`);
    }
  }
  return value as ServiceAccountCredentials;
}

/**
 * Generates and caches Service Account JWTs.
 *
 * For Service Account auth the signed JWT is used directly as the
 * `Authorization: Bearer <jwt>` token — there is no separate token-exchange
 * step. Tokens are cached and regenerated shortly before expiry.
 */
export class ServiceAccountAuth {
  private readonly key: KeyObject;
  private cachedToken?: string;
  private cachedExp = 0;

  constructor(
    private readonly credentials: ServiceAccountCredentials,
    private readonly audience: string = DEFAULT_AUDIENCE,
    /** Injectable clock (seconds since epoch) — primarily for testing. */
    private readonly now: () => number = () => Math.floor(Date.now() / 1000),
  ) {
    validateCredentials(credentials);
    try {
      this.key = createPrivateKey(credentials.private_key);
    } catch (err) {
      throw new AgcCredentialsError(`Invalid private_key in credentials: ${(err as Error).message}`);
    }
  }

  /** Construct directly from a credentials file path. */
  static fromFile(path: string): ServiceAccountAuth {
    return new ServiceAccountAuth(loadCredentialsFromFile(path));
  }

  /** The `sub_account` these credentials authenticate as. */
  get subAccount(): string {
    return this.credentials.sub_account;
  }

  /** Return a valid bearer token, generating a fresh JWT if needed. */
  getToken(): string {
    const now = this.now();
    if (this.cachedToken && now < this.cachedExp - REFRESH_SKEW_SECONDS) {
      return this.cachedToken;
    }
    const token = this.sign(now);
    this.cachedToken = token;
    this.cachedExp = now + JWT_TTL_SECONDS;
    return token;
  }

  private sign(iat: number): string {
    const header = {
      kid: this.credentials.key_id,
      typ: 'JWT',
      alg: 'PS256',
    };
    const payload = {
      aud: this.audience,
      iss: this.credentials.sub_account,
      iat,
      exp: iat + JWT_TTL_SECONDS,
    };
    const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
    // PS256 = RSASSA-PSS with SHA-256 and salt length equal to the digest length.
    const signature = createSign('sha256')
      .update(signingInput)
      .sign({
        key: this.key,
        padding: constants.RSA_PKCS1_PSS_PADDING,
        saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
      });
    return `${signingInput}.${base64url(signature)}`;
  }
}
