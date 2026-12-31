import Table from 'cli-table3';
import pc from 'picocolors';
import { AgcApiError, AgcCredentialsError, AgcHttpError, AgcError } from '@byterm/agc-sdk';
import { maskDeep, maskField } from './mask';

let jsonMode = false;
let envelopeMode = false;

/** Toggle global JSON output mode (set once from the root command). */
export function setJsonMode(on: boolean): void {
  jsonMode = on;
}
export function isJsonMode(): boolean {
  return jsonMode;
}

/**
 * Toggle the JSON envelope. When on, every `--json` document is wrapped in a
 * stable `{ ok, ... }` shape — `{ ok: true, data }` on success and
 * `{ ok: false, error }` on failure — so an agent can branch on one field
 * regardless of which command ran. Off (default) preserves the raw contract:
 * the API response (or command payload) as the top-level document.
 */
export function setEnvelope(on: boolean): void {
  envelopeMode = on;
}

/**
 * Process exit codes (see README "Exit codes"). Stable and machine-oriented so
 * a shell-level agent can branch on the code without parsing stdout.
 */
export const ExitCode = {
  SUCCESS: 0,
  GENERIC: 1,
  USAGE: 2,
  AUTH: 3,
  NETWORK: 4,
  API: 5,
} as const;

/** Map a runtime error to its exit code. */
function exitCodeFor(err: unknown): number {
  if (err instanceof AgcApiError) return ExitCode.API;
  if (err instanceof AgcCredentialsError) return ExitCode.AUTH;
  if (err instanceof AgcHttpError) {
    if (err.status === 401 || err.status === 403) return ExitCode.AUTH;
    if (err.status === 0) return ExitCode.NETWORK;
    return ExitCode.GENERIC;
  }
  return ExitCode.GENERIC;
}

/**
 * The single output primitive every command should use.
 *
 * In `--json` mode it prints `raw` as exactly one JSON document and skips the
 * human renderer entirely — so agents always get one parseable object per
 * invocation. In human mode it runs `humanRender` and prints nothing else.
 *
 * Sensitive values are masked (unless `--no-mask`); pass `{ mask: false }` for
 * commands whose explicit purpose is to emit a raw secret (e.g. `auth token`).
 */
export function output(raw: unknown, humanRender: () => void, opts?: { mask?: boolean }): void {
  if (jsonMode) {
    const data = opts?.mask === false ? raw : maskDeep(raw);
    const payload = envelopeMode ? { ok: true, data } : data;
    process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
    return;
  }
  humanRender();
}

/**
 * Print a short success line. Human mode only — a no-op under `--json` so it can
 * never corrupt the single JSON document (callers place it inside an `output()`
 * render callback, but this guard makes it safe regardless).
 */
export function success(message: string): void {
  if (jsonMode) return;
  process.stdout.write(pc.green('✓ ') + message + '\n');
}

/** Print an informational note. Human mode only (a no-op under `--json`). */
export function note(message: string): void {
  if (jsonMode) return;
  process.stdout.write(pc.dim(message) + '\n');
}

/**
 * Stream a workflow progress line. Goes to **stderr** so it never corrupts a
 * JSON document on stdout, and is suppressed entirely in `--json` mode.
 */
export function progress(message: string): void {
  if (!jsonMode) process.stderr.write(pc.dim('→ ') + message + '\n');
}

function stringifyCell(value: unknown): string {
  if (value === null || value === undefined) return pc.dim('—');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/**
 * Render an array of records as a table. `columns` selects and orders the
 * fields; omit to auto-derive from the first row. Human mode only — call from
 * inside an `output()` renderer.
 */
export function printTable(
  rows: Array<Record<string, unknown>>,
  columns?: Array<{ key: string; header?: string }>,
): void {
  if (!rows.length) {
    note('(no rows)');
    return;
  }
  const cols: Array<{ key: string; header?: string }> =
    columns ?? Object.keys(rows[0]).map((key) => ({ key }));
  const table = new Table({
    head: cols.map((c) => pc.cyan(c.header ?? c.key)),
    style: { head: [], border: [] },
  });
  for (const row of rows) {
    table.push(cols.map((c) => stringifyCell(maskField(c.key, row[c.key]))));
  }
  process.stdout.write(table.toString() + '\n');
}

/** Render a single object as a key/value table. Human mode only. */
export function printKeyValue(obj: Record<string, unknown>, order?: string[]): void {
  const keys = order ? order.filter((k) => k in obj) : Object.keys(obj);
  const table = new Table({ style: { head: [], border: [] } });
  for (const key of keys) {
    table.push({ [pc.cyan(key)]: stringifyCell(maskField(key, obj[key])) });
  }
  process.stdout.write(table.toString() + '\n');
}

/** Epoch ms as local time with its UTC offset, e.g. `2026-12-30 17:00 +08:00`. */
export function formatTime(ms: unknown): string | undefined {
  if (!ms) return undefined;
  const date = new Date(Number(ms));
  if (Number.isNaN(date.getTime())) return String(ms);
  const offset = -date.getTimezoneOffset();
  const local = new Date(date.getTime() + offset * 60_000).toISOString();
  const pad = (n: number) => String(Math.trunc(n)).padStart(2, '0');
  const zone = `${offset < 0 ? '-' : '+'}${pad(Math.abs(offset) / 60)}:${pad(Math.abs(offset) % 60)}`;
  return `${local.slice(0, 10)} ${local.slice(11, 16)} ${zone}`;
}

/** Format and print an error, then set a non-zero exit code. */
export function handleError(err: unknown): void {
  if (jsonMode) {
    // Error payloads (response/body) can carry secrets/PII, so they go through
    // the masker like any other output (a no-op under --no-mask).
    const error =
      err instanceof AgcApiError
        ? { error: 'AgcApiError', code: err.code, message: err.message, response: maskDeep(err.response) }
        : err instanceof AgcHttpError
          ? { error: 'AgcHttpError', status: err.status, message: err.message, body: maskDeep(err.body) }
          : err instanceof AgcError
            ? { error: err.name, message: err.message }
            : { error: 'Error', message: err instanceof Error ? err.message : String(err) };
    const payload = envelopeMode ? { ok: false, error } : error;
    process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  } else {
    const label =
      err instanceof AgcApiError
        ? `API error ${err.code}`
        : err instanceof AgcHttpError
          ? `HTTP error ${err.status || ''}`.trim()
          : err instanceof AgcError
            ? err.name
            : 'Error';
    process.stderr.write(pc.red(`✗ ${label}: `) + (err instanceof Error ? err.message : String(err)) + '\n');
  }
  process.exitCode = exitCodeFor(err);
}
