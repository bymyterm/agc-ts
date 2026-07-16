#!/usr/bin/env node
import { Command } from 'commander';
import { registerAuthCommands } from './commands/auth';
import { registerReleaseCommands } from './commands/release';
import { registerPublishingCommands } from './commands/publishing';
import { registerProvisioningCommands } from './commands/provisioning';
import { registerTestingCommands } from './commands/testing';
import { registerReportsCommands } from './commands/reports';
import { registerUploadCommands } from './commands/upload';
import { registerDomainCommands } from './commands/domain';

const program = new Command();

program
  .name('agc')
  .description('AppGallery Connect API command-line interface (Service Account auth)')
  .version('0.1.0')
  .option('-c, --credentials <path>', 'path to the Service Account *.private.json file')
  .option('-s, --site <site>', 'region site: CN | DE | SG | RU (or an explicit base URL)', 'CN')
  .option('--json', 'output raw JSON instead of formatted tables')
  .option('--no-mask', 'do not redact sensitive values (PII, secrets, signed URLs)')
  .option('-v, --verbose', 'log each HTTP request to stderr')
  .option('--timeout <seconds>', 'request timeout in seconds')
  .showHelpAfterError();

registerAuthCommands(program);
registerReleaseCommands(program);
registerPublishingCommands(program);
registerProvisioningCommands(program);
registerTestingCommands(program);
registerReportsCommands(program);
registerUploadCommands(program);
registerDomainCommands(program);

program.addHelpText(
  'after',
  `
Credentials are resolved in order:
  1. --credentials <path>
  2. $AGC_CREDENTIALS
  3. ./agc-credentials.json
  4. ~/.agc/credentials.json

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
`,
);

program.parseAsync(process.argv).catch((err) => {
  process.stderr.write(String(err instanceof Error ? err.stack : err) + '\n');
  process.exit(1);
});
