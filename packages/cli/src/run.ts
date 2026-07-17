import { readFileSync } from 'node:fs';
import { InvalidArgumentError } from 'commander';
import type { AgcClient } from '@byterm/agc-sdk';
import { createClient } from './config';
import { handleError, setJsonMode } from './output';
import { setMasking } from './mask';

type Handler = (client: AgcClient, opts: Record<string, any>, ...args: string[]) => Promise<void>;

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
    setJsonMode(!!globals.json);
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
 * Parse a `--data` value into an object. Accepts inline JSON, or `@path` to
 * read JSON from a file, or `-` to read JSON from stdin.
 */
export function parseData(value?: string): Record<string, unknown> {
  if (!value) return {};
  let raw = value;
  if (value.startsWith('@')) {
    raw = readFileSync(value.slice(1), 'utf8');
  } else if (value === '-') {
    raw = readFileSync(0, 'utf8');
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
