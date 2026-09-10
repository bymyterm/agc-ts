import type { Command } from 'commander';
import { AgcCredentialsError } from '@byterm/agc-sdk';
import { withClient } from '../run';
import { output, printKeyValue } from '../output';
import { maskField } from '../mask';

/** `withClient` always builds the client with Service Account credentials. */
function requireAuth(client: { auth?: { getToken(): string; subAccount: string } }) {
  if (!client.auth) {
    throw new AgcCredentialsError('Service Account credentials are required for this command.');
  }
  return client.auth;
}

export function registerAuthCommands(program: Command): void {
  const auth = program.command('auth').description('Authentication helpers (Service Account)');

  auth
    .command('token')
    .description('Generate and print a Service Account JWT bearer token')
    .action(
      withClient(async (client) => {
        const auth = requireAuth(client);
        const token = auth.getToken();
        // The point of this command is a usable token, so the token itself is
        // never masked — but the sub-account is PII and still goes through the
        // masker (unless --no-mask).
        output(
          { token, subAccount: maskField('subAccount', auth.subAccount) },
          () => process.stdout.write(token + '\n'),
          { mask: false },
        );
      }),
    );

  auth
    .command('whoami')
    .description('Show the sub-account the current credentials authenticate as')
    .action(
      withClient(async (client) => {
        const data = { subAccount: requireAuth(client).subAccount };
        output(data, () => printKeyValue(data));
      }),
    );
}
