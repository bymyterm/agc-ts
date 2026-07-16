import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { createJiti } from 'jiti';

/** Config file extensions searched, in priority order. */
const EXTENSIONS = ['ts', 'mts', 'cts', 'mjs', 'cjs', 'js', 'json'] as const;

/** Locate a `.agc/<kind>.<ext>` config file, or an explicit path. */
export function findConfigFile(kind: 'release' | 'test', explicit?: string): string | undefined {
  if (explicit) {
    const abs = isAbsolute(explicit) ? explicit : resolve(process.cwd(), explicit);
    if (!existsSync(abs)) throw new Error(`Config file not found: ${explicit}`);
    return abs;
  }
  for (const ext of EXTENSIONS) {
    const candidate = resolve(process.cwd(), '.agc', `${kind}.${ext}`);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

/**
 * Load a config file (`.ts`/`.mts`/`.js`/`.json`/…) via jiti and return its
 * default export. Throws if the file has no default export.
 */
export async function loadConfigFile<T>(absPath: string): Promise<T> {
  const jiti = createJiti(__filename, { interopDefault: true });
  const mod = (await jiti.import(absPath, { default: true })) as T;
  if (mod === undefined || mod === null) {
    throw new Error(`Config file "${absPath}" has no default export.`);
  }
  return mod;
}
