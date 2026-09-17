import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pc from 'picocolors';
import {
  AgcClient,
  AgcCredentialsError,
  loadApiClientFromFile,
  loadCredentialsFromFile,
  type AgcSite,
} from '@byterm/agc-sdk';

export interface GlobalOptions {
  credentials?: string;
  apiClient?: string;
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

/** Candidate API Client credential locations, in priority order. */
function apiClientCandidates(explicit?: string): string[] {
  const list: string[] = [];
  if (explicit) list.push(explicit);
  if (process.env.AGC_API_CLIENT) list.push(process.env.AGC_API_CLIENT);
  list.push(join(process.cwd(), 'api-client.json'));
  list.push(join(homedir(), '.agc', 'api-client.json'));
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

/** Resolve the API Client credentials file path, or throw a helpful message. */
export function resolveApiClientPath(explicit?: string): string {
  const candidates = apiClientCandidates(explicit);
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    throw new AgcCredentialsError(
      'No API Client credentials found. This command requires an API Client (PMS and APM metric endpoints reject Service Account auth with 401):\n' +
        '  --api-client <path>   or   AGC_API_CLIENT=<path>\n' +
        'Create one in AGC → 用户和权限 → API 密钥 → Connect API → API 客户端.\n' +
        'It must be TEAM-LEVEL (project = N/A — a project-scoped client gets 403 on every call)\n' +
        'with an administrator role.\n' +
        `Searched:\n${candidates.map((c) => `  - ${c}`).join('\n')}`,
    );
  }
  return found;
}

function clientExtras(opts: GlobalOptions) {
  return {
    site: (opts.site as AgcSite | undefined) ?? 'CN',
    timeoutMs: opts.timeout ? opts.timeout * 1000 : undefined,
    onRequest: opts.verbose
      ? (info: { method: string; url: string }) => process.stderr.write(pc.dim(`→ ${info.method} ${info.url}`) + '\n')
      : undefined,
  };
}

/** Build an {@link AgcClient} from resolved global CLI options. */
export function createClient(opts: GlobalOptions): AgcClient {
  const path = resolveCredentialsPath(opts.credentials);
  const credentials = loadCredentialsFromFile(path);
  return new AgcClient({ credentials, ...clientExtras(opts) });
}

/**
 * Build an {@link AgcClient} for PMS commands: API Client credentials are
 * required (PMS rejects Service Account JWTs); Service Account credentials
 * are also loaded when present so the same client can serve both worlds.
 */
export function createPmsClient(opts: GlobalOptions): AgcClient {
  const apiClient = loadApiClientFromFile(resolveApiClientPath(opts.apiClient));
  const saPath = credentialCandidates(opts.credentials).find((p) => existsSync(p));
  const credentials = saPath ? loadCredentialsFromFile(saPath) : undefined;
  return new AgcClient({ credentials, apiClient, ...clientExtras(opts) });
}
