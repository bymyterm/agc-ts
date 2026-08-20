import { existsSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { success } from './output';

/**
 * Download a file from a pre-signed URL (no auth headers) to a local path.
 * Refuses to overwrite an existing file unless `force` is set. Returns the
 * number of bytes written.
 */
export async function downloadFile(url: string, dest: string, force = false): Promise<number> {
  if (!force && existsSync(dest)) {
    throw new Error(`File already exists: ${dest} — pass --force to overwrite.`);
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Download failed: HTTP ${res.status} for ${basename(dest)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(dest, buf);
  return buf.length;
}

/** Print a human-mode "Saved …" line for a downloaded file. */
export function printSaved(dest: string, bytes: number): void {
  const size = bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
  success(`Saved ${dest} (${size}).`);
}
