/**
 * Redaction of sensitive values in CLI output.
 *
 * AGC responses routinely contain PII (developer name, email, phone, ID number)
 * and secrets (JWTs, client secrets, signed download URLs). Masking is on by
 * default and can be disabled with `--no-mask` when the raw values are needed.
 */

let enabled = true;

/** Enable/disable masking globally (wired from the root `--no-mask` flag). */
export function setMasking(on: boolean): void {
  enabled = on;
}
export function isMasking(): boolean {
  return enabled;
}

/** Keys whose values are secrets — fully redacted. */
const SECRET_KEY =
  /(password|passwd|pwd|secret|token|jwt|private_?key|api_?key|authorization|signature|(^|_)sign$)/i;

/** Keys whose values are PII — partially redacted (a short hint is kept). */
const PII_KEY =
  /(e?mail|phone(?!_?(type|model|os))|mobile|(^|_)tel$|qq|account|id_?number|entity_?name|developer_?name|review_?name|user_?name|real_?name|contact|id_?card|passport|license)/i;

/** Whether text contains masked output, i.e. was copied from a run without `--no-mask`. */
export function hasMaskedValues(text: string): boolean {
  return text.includes('••••');
}

/** Placeholder for a fully redacted value (fixed length — no size hint). */
const REDACTED = '••••••';

/** A JWT / opaque bearer-style token: three long base64url segments. */
const JWT_RE = /^[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}$/;

/** Query-param names whose values are signatures/keys inside a signed URL. */
const URL_SECRET_PARAM = /(sign|signat|token|key|secret|credential|password)/i;

/** Partially mask a value, keeping a small hint at each end. */
function partial(value: string): string {
  if (value.length <= 4) return REDACTED;
  if (value.length <= 8) return `${value[0]}••••${value[value.length - 1]}`;
  return `${value.slice(0, 2)}••••${value.slice(-2)}`;
}

/** Mask the signature-bearing query params of a URL, leaving the rest intact. */
function maskUrl(value: string): string {
  const qIndex = value.indexOf('?');
  if (qIndex === -1 || !/^https?:\/\//i.test(value)) return value;
  const base = value.slice(0, qIndex);
  const query = value.slice(qIndex + 1);
  let touched = false;
  const masked = query
    .split('&')
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq === -1) return pair;
      const name = pair.slice(0, eq);
      if (URL_SECRET_PARAM.test(name)) {
        touched = true;
        return `${name}=${REDACTED}`;
      }
      return pair;
    })
    .join('&');
  return touched ? `${base}?${masked}` : value;
}

function maskScalar(key: string | undefined, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  const secret = key !== undefined && SECRET_KEY.test(key);
  const pii = key !== undefined && PII_KEY.test(key);

  if (typeof value === 'string') {
    if (value.length === 0) return value;
    if (secret) return REDACTED;
    if (pii) return partial(value);
    if (JWT_RE.test(value)) return REDACTED;
    if (value.includes('?')) return maskUrl(value);
    return value;
  }
  if (typeof value === 'number' || typeof value === 'bigint') {
    if (secret) return REDACTED;
    if (pii) return partial(String(value));
  }
  return value;
}

/**
 * Recursively mask a value. Object entries are masked based on their key;
 * scalars in arrays are masked by value pattern only. Returns the input
 * unchanged when masking is disabled.
 */
export function maskDeep(value: unknown, key?: string): unknown {
  if (!enabled) return value;
  if (Array.isArray(value)) return value.map((v) => maskDeep(v, key));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = maskDeep(v, k);
    return out;
  }
  return maskScalar(key, value);
}

/** Mask a single field for table rendering (key-aware). */
export function maskField(key: string, value: unknown): unknown {
  if (!enabled) return value;
  return maskDeep(value, key);
}
