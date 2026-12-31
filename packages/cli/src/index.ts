#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Command, CommanderError } from 'commander';
import { parseIntFlag } from './run';
import { ExitCode, handleError } from './output';
import { registerAuthCommands } from './commands/auth';
import { registerReleaseCommands } from './commands/release';
import { registerPublishingCommands } from './commands/publishing';
import { registerAgreementCommands } from './commands/agreement';
import { registerProvisioningCommands } from './commands/provisioning';
import { registerTestingCommands } from './commands/testing';
import { registerReportsCommands } from './commands/reports';
import { registerUploadCommands } from './commands/upload';
import { registerDomainCommands } from './commands/domain';
import { registerKeyCommands } from './commands/key';
import { registerPmsCommands } from './commands/pms';
import { registerCommentsCommands } from './commands/comments';

const { version } = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as {
  version: string;
};

const program = new Command();

program
  .name('agc')
  .description('AppGallery Connect API command-line interface (Service Account auth)')
  .version(version)
  .option('-c, --credentials <path>', 'path to the Service Account *.private.json file')
  .option('--api-client <path>', 'path to the API Client credentials JSON file (required for pms commands)')
  .option('-s, --site <site>', 'region site: CN | DE | SG | RU (or an explicit base URL; default: CN)')
  .option('--json', 'output raw JSON instead of formatted tables')
  .option('--envelope', 'wrap JSON output as { ok, data } / { ok, error } (implies --json)')
  .option('--no-mask', 'do not redact sensitive values (PII, secrets, signed URLs)')
  .option('-v, --verbose', 'log each HTTP request to stderr')
  .option('--timeout <seconds>', 'request timeout in seconds', parseIntFlag(1))
  .showHelpAfterError();

registerAuthCommands(program);
registerReleaseCommands(program);
registerPublishingCommands(program);
registerAgreementCommands(program);
registerProvisioningCommands(program);
registerTestingCommands(program);
registerReportsCommands(program);
registerUploadCommands(program);
registerDomainCommands(program);
registerKeyCommands(program);
registerPmsCommands(program);
registerCommentsCommands(program);

program.addHelpText(
  'after',
  `
Credentials are resolved in order:
  1. --credentials <path>
  2. $AGC_CREDENTIALS
  3. ./agc-credentials.json
  4. ~/.agc/credentials.json

PMS commands instead require API Client credentials (PMS rejects Service
Account auth), resolved in order:
  1. --api-client <path>
  2. $AGC_API_CLIENT
  3. ./api-client.json
  4. ~/.agc/api-client.json
The API Client must be team-level (project = N/A) with an administrator role.

Examples:
  $ agc auth whoami
  $ agc app info 1234567890 --lang zh-CN
  $ agc app appid com.example.app
  $ agc release create 1234567890 ./app.app                 # upload+bind+compile
  $ agc release create 1234567890 ./app.app --submit        # …then submit for review
  $ agc test create 1234567890 ./app.app --desc "beta"      # prepare a test version
  $ agc test create 1234567890 ./app.app --submit
  $ agc upload 1234567890 ./app.app
  $ agc report crash 1234567890 --start 2026-01-01 --end 2026-01-08 --json
  $ agc pms product list 1234567890 --country CN --status active
`,
);

// Route commander's own parse failures (unknown command, bad/missing option)
// to a distinct usage exit code instead of the generic 1, and let --help/--version
// exit cleanly. Commander has already written its message to std{out,err}.
// exitOverride() is per-command and not inherited, so apply it across the tree —
// errors thrown inside a subcommand must propagate to the catch below, not exit(1).
function applyExitOverride(cmd: Command): void {
  cmd.exitOverride();
  for (const sub of cmd.commands) applyExitOverride(sub);
}
applyExitOverride(program);

program.parseAsync(process.argv).catch((err) => {
  if (err instanceof CommanderError) {
    process.exitCode = err.exitCode === 0 ? ExitCode.SUCCESS : ExitCode.USAGE;
    return;
  }
  handleError(err);
});
