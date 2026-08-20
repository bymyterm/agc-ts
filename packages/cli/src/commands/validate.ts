import type { Command } from 'commander';
import pc from 'picocolors';
import { withGlobals } from '../run';
import { findConfigFile, loadConfigFile } from '../load-config';
import { ExitCode, output, success } from '../output';
import { validateReleaseConfig, validateTestConfig } from '../validate-config';

/**
 * `agc release validate` / `agc test validate` — local-only validation of the
 * `.agc/<kind>.*` config file. No AGC calls, no credentials. Errors fail the
 * command; warnings fail it only under `--strict`.
 */
export function registerValidateCommand(group: Command, kind: 'release' | 'test'): void {
  group
    .command('validate')
    .description(`Validate the .agc/${kind}.{ts,mjs,js,json} config file locally (no AGC calls)`)
    .option('--config <path>', `path to the config file (default: .agc/${kind}.*)`)
    .option('--strict', 'treat warnings as errors')
    .action(
      withGlobals(async (opts) => {
        const path = findConfigFile(kind, opts.config);
        if (!path) {
          throw new Error(`No ${kind} config found. Create .agc/${kind}.ts (see \`agc ${kind} create --help\`).`);
        }
        const cfg = await loadConfigFile<unknown>(path);
        const { errors, warnings } =
          kind === 'release' ? validateReleaseConfig(cfg) : validateTestConfig(cfg);
        const failed = errors.length > 0 || (opts.strict && warnings.length > 0);

        output({ ok: !failed, errors, warnings }, () => {
          const line = (prefix: string, issue: { path: string; message: string }) =>
            prefix + (issue.path ? `${issue.path}: ` : '') + issue.message + '\n';
          for (const issue of errors) {
            process.stdout.write(line(pc.red('✗ '), issue));
          }
          for (const issue of warnings) {
            process.stdout.write(line(pc.yellow('! '), issue));
          }
          if (failed) {
            process.stdout.write(
              pc.red('✗ ') +
                `${path}: validation failed (${errors.length} error(s), ${warnings.length} warning(s)` +
                `${opts.strict ? ', --strict' : ''})\n`,
            );
          } else {
            success(`${path} is valid (${warnings.length} warning(s)).`);
          }
        });
        if (failed) process.exitCode = ExitCode.GENERIC;
      }),
    );
}
