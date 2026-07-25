import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pc from 'picocolors';
import { AgcClient, AgcCredentialsError, loadCredentialsFromFile, type AgcSite } from '@byterm/agc-sdk';

export interface GlobalOptions {
  credentials?: string;
  site?: string;
  json?: boolean;
  envelope?: boolean;
  verbose?: boolean;
  timeout?: number;
}

/** Candidate credential locations, in priority order. */
function credentialCandidates(explicit?: string): string[] {
  const list: string[] = [];
  if (explicit) list.push(explicit);
  if (process.env.AGC_CREDENTIALS) list.push(process.env.AGC_CREDENTIALS);
  list.push(join(process.cwd(), 'agc-credentials.json'));
  list.push(join(homedir(), '.agc', 'credentials.json'));
  return list;
}

/** Resolve the credentials file path, or throw a helpful message. */
export function resolveCredentialsPath(explicit?: string): string {
  const candidates = credentialCandidates(explicit);
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    throw new AgcCredentialsError(
      'No Service Account credentials found. Provide one with:\n' +
        '  --credentials <path>   or   AGC_CREDENTIALS=<path>\n' +
        `Searched:\n${candidates.map((c) => `  - ${c}`).join('\n')}`,
    );
  }
  return found;
}

/** Build an {@link AgcClient} from resolved global CLI options. */
export function createClient(opts: GlobalOptions): AgcClient {
  const path = resolveCredentialsPath(opts.credentials);
  const credentials = loadCredentialsFromFile(path);
  const timeoutMs = opts.timeout ? opts.timeout * 1000 : undefined;
  return new AgcClient({
    credentials,
    site: (opts.site as AgcSite | undefined) ?? 'CN',
    timeoutMs,
    onRequest: opts.verbose
      ? (info) => process.stderr.write(pc.dim(`→ ${info.method} ${info.url}`) + '\n')
      : undefined,
  });
}
