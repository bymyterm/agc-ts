import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, parse } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import type { Command } from 'commander';
import { withGlobals, parseIntFlag } from '../run';
import { output, printKeyValue, success } from '../output';

const execFileAsync = promisify(execFile);

/**
 * Locate `keytool`: first on PATH, then under `$JAVA_HOME/bin`. Both DevEco
 * Studio and the HarmonyOS command-line tools ship a JDK, so an installation
 * is nearly always available somewhere.
 */
async function resolveKeytool(): Promise<string> {
  const candidates = ['keytool'];
  if (process.env.JAVA_HOME) {
    const bin = process.platform === 'win32' ? 'keytool.exe' : 'keytool';
    candidates.push(join(process.env.JAVA_HOME, 'bin', bin));
  }
  for (const cmd of candidates) {
    try {
      // `-help` exits non-zero on some JDKs — any result other than ENOENT
      // proves the binary exists and is executable.
      await execFileAsync(cmd, ['-help']);
      return cmd;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return cmd;
    }
  }
  throw new Error(
    'keytool not found on PATH and $JAVA_HOME is not set. Install a JDK ' +
      '(DevEco Studio or the HarmonyOS command-line tools ship one) and retry.',
  );
}

/**
 * Ask for the keystore password on a TTY without echoing it. The prompt goes
 * to stderr; readline's echo writer is muted so typed characters never render.
 */
function promptPassword(): Promise<string> {
  return new Promise((resolve, reject) => {
    process.stderr.write('Key store password: ');
    const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (s.includes('\r') || s.includes('\n')) process.stderr.write('\n');
    };
    rl.question('', (answer) => {
      rl.close();
      process.stderr.write('\n');
      resolve(answer);
    });
    rl.on('SIGINT', () => {
      rl.close();
      reject(new Error('Aborted.'));
    });
  });
}

/**
 * Resolve the keystore password: `--password` flag → `AGC_KEY_PASSWORD` env →
 * hidden TTY prompt. Huawei requires ≥8 characters covering at least two of
 * uppercase / lowercase / digit / symbol.
 */
async function resolvePassword(flag?: string): Promise<string> {
  let password = flag ?? process.env.AGC_KEY_PASSWORD;
  if (password === undefined) {
    if (!process.stdin.isTTY) {
      throw new Error(
        'No password available: pass --password, set AGC_KEY_PASSWORD, or run interactively.',
      );
    }
    password = await promptPassword();
  }
  const classes = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password!));
  if (password.length < 8 || classes.length < 2) {
    throw new Error(
      'Password must be at least 8 characters and contain at least two of: ' +
        'uppercase, lowercase, digit, symbol.',
    );
  }
  return password;
}

/** Build the X.500 dname from the provided parts, in C,O,OU,CN order. */
function buildDname(opts: Record<string, any>, alias: string): string {
  const parts: string[] = [];
  if (opts.c) parts.push(`C=${opts.c}`);
  if (opts.o) parts.push(`O=${opts.o}`);
  if (opts.ou) parts.push(`OU=${opts.ou}`);
  parts.push(`CN=${opts.cn ?? alias}`);
  return parts.join(', ');
}

/** Run keytool; on failure, rethrow with keytool's own stderr attached. */
async function runKeytool(keytool: string, args: string[]): Promise<void> {
  try {
    await execFileAsync(keytool, args);
  } catch (err) {
    const e = err as Error & { stderr?: string };
    const detail = e.stderr?.trim();
    throw new Error(`keytool failed: ${detail || e.message}`);
  }
}

export function registerKeyCommands(program: Command): void {
  const key = program.command('key').description('Local signing key / CSR generation (keytool)');

  key
    .command('gen')
    .description('Generate an EC key pair (.p12 keystore) and CSR via keytool')
    .requiredOption('-a, --alias <alias>', 'key alias')
    .requiredOption('-o, --out <file>', 'output keystore path (.p12)')
    .option('--csr-out <file>', 'CSR output path (default: <out> with a .csr extension)')
    .option('--cn <name>', 'dname CN (default: the alias)')
    .option('--ou <name>', 'dname organizational unit')
    .option('--o <name>', 'dname organization')
    .option('--c <code>', 'dname country, e.g. CN')
    .option('--validity <days>', 'key validity in days', parseIntFlag(1), 9125)
    .option('--password <pwd>', 'keystore password (or $AGC_KEY_PASSWORD, or prompted)')
    .option('--force', 'overwrite an existing output file')
    .action(
      withGlobals(async (opts) => {
        const out = opts.out as string;
        if (!opts.force && existsSync(out)) {
          throw new Error(`File already exists: ${out} — pass --force to overwrite.`);
        }
        const parsed = parse(out);
        const csrOut = (opts.csrOut as string | undefined) ?? join(parsed.dir, `${parsed.name}.csr`);
        const password = await resolvePassword(opts.password);
        const keytool = await resolveKeytool();
        const dname = buildDname(opts, opts.alias);

        await runKeytool(keytool, [
          '-genkeypair',
          '-alias', opts.alias,
          '-keyalg', 'EC',
          '-groupname', 'secp256r1',
          '-sigalg', 'SHA256withECDSA',
          '-dname', dname,
          '-keystore', out,
          '-storetype', 'pkcs12',
          '-validity', String(opts.validity),
          '-storepass', password,
          '-keypass', password,
        ]);
        await runKeytool(keytool, [
          '-certreq',
          '-alias', opts.alias,
          '-sigalg', 'SHA256withECDSA',
          '-keystore', out,
          '-storetype', 'pkcs12',
          '-file', csrOut,
          '-storepass', password,
        ]);

        output({ keyStore: out, csr: csrOut }, () => {
          success('Key pair and CSR generated.');
          printKeyValue({ keyStore: out, csr: csrOut });
        });
      }),
    );
}
