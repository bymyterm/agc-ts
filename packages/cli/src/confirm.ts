import { createInterface } from 'node:readline/promises';
import { isJsonMode } from './output';

/**
 * Guard a destructive, irreversible action. `--yes` always proceeds;
 * otherwise ask interactively on a TTY. In --json mode or a non-interactive
 * shell there is no one to ask, so refuse and tell the caller to pass --yes.
 */
export async function confirmAction(action: string, yes: boolean | undefined): Promise<void> {
  if (yes) return;
  if (isJsonMode() || !process.stdin.isTTY) {
    throw new Error(`${action} — re-run with --yes to confirm (no interactive prompt available).`);
  }
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await rl.question(`${action} [y/N] `);
    if (!/^y(es)?$/i.test(answer.trim())) throw new Error('Aborted.');
  } finally {
    rl.close();
  }
}
