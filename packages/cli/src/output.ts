import Table from 'cli-table3';
import pc from 'picocolors';
import { AgcApiError, AgcHttpError, AgcError } from '@byterm/agc-sdk';
import { maskDeep, maskField } from './mask';

let jsonMode = false;

/** Toggle global JSON output mode (set once from the root command). */
export function setJsonMode(on: boolean): void {
  jsonMode = on;
}
export function isJsonMode(): boolean {
  return jsonMode;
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
    const payload = opts?.mask === false ? raw : maskDeep(raw);
    process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
    return;
  }
  humanRender();
}

/** Print a short success line (human mode only). */
export function success(message: string): void {
  process.stdout.write(pc.green('✓ ') + message + '\n');
}

/** Print an informational note (human mode only). */
export function note(message: string): void {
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

/** Format and print an error, then set a non-zero exit code. */
export function handleError(err: unknown): void {
  if (jsonMode) {
    const payload =
      err instanceof AgcApiError
        ? { error: 'AgcApiError', code: err.code, message: err.message, response: err.response }
        : err instanceof AgcHttpError
          ? { error: 'AgcHttpError', status: err.status, message: err.message, body: err.body }
          : { error: 'Error', message: err instanceof Error ? err.message : String(err) };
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
  process.exitCode = 1;
}
