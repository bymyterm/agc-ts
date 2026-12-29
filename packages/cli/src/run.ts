import { readFileSync } from 'node:fs';
import { InvalidArgumentError, type Command } from 'commander';
import type { AgcClient } from '@byterm/agc-sdk';
import { createClient, createPmsClient, type GlobalOptions } from './config';
import { handleError, output, progress, setEnvelope, setJsonMode } from './output';
import { setMasking } from './mask';
import { findConfigFile, loadConfigFile } from './load-config';

type Handler = (client: AgcClient, opts: Record<string, any>, ...args: string[]) => Promise<void>;
type BareHandler = (opts: Record<string, any>, ...args: string[]) => Promise<void>;

/**
 * Same global-option/error wiring as {@link withClient}, but for commands that
 * run entirely locally and need no AGC client (e.g. `key gen`).
 */
export function withGlobals(handler: BareHandler) {
  return async (...args: any[]) => {
    const command = args[args.length - 1];
    const opts = args[args.length - 2] as Record<string, any>;
    const positional = args.slice(0, args.length - 2) as string[];
    const globals = command.optsWithGlobals();
    setJsonMode(!!globals.json || !!globals.envelope);
    setEnvelope(!!globals.envelope);
    setMasking(globals.mask !== false);
    try {
      await handler(opts, ...positional);
    } catch (err) {
      handleError(err);
    }
  };
}

/**
 * Wrap a command handler: resolves global options, builds the client, sets
 * JSON mode, and funnels all errors through the shared formatter.
 *
 * Commander calls the action with `(...positionalArgs, optionsObject, command)`.
 */
export function withClient(handler: Handler) {
  return async (...args: any[]) => {
    const command = args[args.length - 1];
    const opts = args[args.length - 2] as Record<string, any>;
    const positional = args.slice(0, args.length - 2) as string[];
    const globals = command.optsWithGlobals();
    setJsonMode(!!globals.json || !!globals.envelope);
    setEnvelope(!!globals.envelope);
    setMasking(globals.mask !== false);
    try {
      const client = createClient(globals);
      await handler(client, opts, ...positional);
    } catch (err) {
      handleError(err);
    }
  };
}

/**
 * Same wiring as {@link withClient}, but for endpoints that reject Service
 * Account JWTs with 401 (PMS, APM crash/app-freeze metrics): requires API
 * Client credentials and additionally loads Service Account credentials when
 * present.
 */
export function withPmsClient(handler: Handler) {
  return async (...args: any[]) => {
    const command = args[args.length - 1];
    const opts = args[args.length - 2] as Record<string, any>;
    const positional = args.slice(0, args.length - 2) as string[];
    const globals = command.optsWithGlobals();
    setJsonMode(!!globals.json || !!globals.envelope);
    setEnvelope(!!globals.envelope);
    setMasking(globals.mask !== false);
    try {
      const client = createPmsClient(globals);
      await handler(client, opts, ...positional);
    } catch (err) {
      handleError(err);
    }
  };
}

/**
 * Parse a `--data` value into an object. Accepts inline JSON, or `@path` to
 * read JSON from a file, or `-` to read JSON from stdin.
 */
export function parseData(value?: string): Record<string, unknown> {
  if (!value) return {};
  let raw = value;
  try {
    if (value.startsWith('@')) {
      raw = readFileSync(value.slice(1), 'utf8');
    } else if (value === '-') {
      raw = readFileSync(0, 'utf8');
    }
  } catch (err) {
    const where = value === '-' ? 'from stdin' : `file "${value.slice(1)}"`;
    throw new Error(`Cannot read --data ${where}: ${(err as Error).message}`);
  }
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error('JSON body must be an object');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    throw new Error(`Invalid --data JSON: ${(err as Error).message}`);
  }
}

/**
 * Commander argParser factory for integer flags. Rejects non-numeric input
 * with a usage error instead of silently sending NaN to the API; optional
 * min/max bounds are enforced the same way.
 */
export function parseIntFlag(min?: number, max?: number) {
  return (value: string): number => {
    const n = Number(value);
    if (!Number.isInteger(n)) throw new InvalidArgumentError(`must be an integer (got "${value}")`);
    if (min !== undefined && n < min) throw new InvalidArgumentError(`must be >= ${min} (got ${n})`);
    if (max !== undefined && n > max) throw new InvalidArgumentError(`must be <= ${max} (got ${n})`);
    return n;
  };
}

/** Standard `-d/--data` description — documents all three input forms. */
export function dataHelp(subject: string): string {
  return `${subject} as JSON (inline, @file, or - for stdin)`;
}

/** Split a comma-separated flag (`a,b,c`) into a trimmed, non-empty list. */
export function splitList(value?: string): string[] | undefined {
  if (!value) return undefined;
  const list = value.split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : undefined;
}

/** Typed flags and `--data` are mutually exclusive ways to build a request body. */
export function rejectMixedData(opts: Record<string, any>, flags: string[]): void {
  if (opts.data && flags.some((f) => opts[f] !== undefined)) {
    throw new Error(`--data cannot be combined with ${flags.map((f) => `--${f}`).join(', ')}.`);
  }
}

/** Require a string flag, pointing at `-d/--data` as the alternative. */
export function requireFlag(opts: Record<string, any>, flag: string, dashed = flag): string {
  const value = opts[flag];
  if (value === undefined || value === null || value === '') {
    throw new Error(`Missing required option --${dashed} (or pass -d/--data instead).`);
  }
  return String(value);
}

/** Like {@link requireFlag} but for flags already parsed to a number. */
export function requireParsed(opts: Record<string, any>, flag: string, dashed = flag): number {
  const value = opts[flag];
  if (value === undefined || value === null) {
    throw new Error(`Missing required option --${dashed} (or pass -d/--data instead).`);
  }
  return Number(value);
}

/**
 * Shared wiring for the config-driven `release run` / `test run` commands:
 * sets output modes, loads the .agc config file, applies flag overrides,
 * builds the client (the config's `site` applies only when --site was not
 * passed) and funnels errors through the shared formatter.
 */
export function withConfig<C extends { site?: string }, S>(
  kind: 'release' | 'test',
  merge: (cfg: C, opts: Record<string, any>) => C,
  run: (client: AgcClient, cfg: C, log: (message: string) => void) => Promise<S>,
  render: (summary: S) => void,
) {
  return async (opts: Record<string, any>, command: Command): Promise<void> => {
    const globals = command.optsWithGlobals() as GlobalOptions & Record<string, any>;
    setJsonMode(!!globals.json || !!globals.envelope);
    setEnvelope(!!globals.envelope);
    setMasking(globals.mask !== false);
    try {
      const path = findConfigFile(kind, opts.config);
      if (!path) {
        throw new Error(`No ${kind} config found. Create .agc/${kind}.ts (see \`agc ${kind} create --help\`).`);
      }
      const cfg = merge(await loadConfigFile<C>(path), opts);
      const client = createClient({ ...globals, site: globals.site ?? cfg.site });
      const summary = await run(client, cfg, progress);
      output(summary, () => render(summary));
    } catch (err) {
      handleError(err);
    }
  };
}

/** Parse a date/epoch string into epoch milliseconds. */
export function toEpochMs(value: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  const t = Date.parse(value);
  if (Number.isNaN(t)) throw new Error(`Invalid time value: ${value}`);
  return t;
}
