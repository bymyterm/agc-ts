import type { Command } from 'commander';
import { withClient } from '../run';
import { output, printKeyValue } from '../output';

export function registerAuthCommands(program: Command): void {
  const auth = program.command('auth').description('Authentication helpers (Service Account)');

  auth
    .command('token')
    .description('Generate and print a Service Account JWT bearer token')
    .action(
      withClient(async (client) => {
        const token = client.auth.getToken();
        // The whole point of this command is to emit a usable token — do not mask it.
        output({ token, subAccount: client.auth.subAccount }, () => process.stdout.write(token + '\n'), {
          mask: false,
        });
      }),
    );

  auth
    .command('whoami')
    .description('Show the sub-account the current credentials authenticate as')
    .action(
      withClient(async (client) => {
        const data = { subAccount: client.auth.subAccount };
        output(data, () => printKeyValue(data));
      }),
    );
}
