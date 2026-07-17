import type { Command } from 'commander';
import { withClient, parseData, dataHelp } from '../run';
import { output, printKeyValue, success } from '../output';

export function registerDomainCommands(program: Command): void {
  const domain = program.command('domain').description('Domain Management — atomic-service domain config');

  domain
    .command('get')
    .description('Query domain configuration (query params from --data)')
    .requiredOption('-d, --data <json>', dataHelp('query params'))
    .action(
      withClient(async (client, opts) => {
        const res = await client.domain.getConfig(parseData(opts.data) as Record<string, string>);
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  domain
    .command('set')
    .description('Create/update domain configuration (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('config payload'))
    .action(
      withClient(async (client, opts) => {
        const res = await client.domain.setConfig(parseData(opts.data));
        output(res, () => success('Domain configuration updated.'));
      }),
    );

  domain
    .command('pre-check')
    .description('Pre-check a business-domain configuration (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('config payload'))
    .action(
      withClient(async (client, opts) => {
        const res = await client.domain.preCheck(parseData(opts.data));
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  domain
    .command('limits')
    .description('Query modification count / config limits (query params from --data)')
    .requiredOption('-d, --data <json>', dataHelp('query params'))
    .action(
      withClient(async (client, opts) => {
        const res = await client.domain.getLimits(parseData(opts.data) as Record<string, string>);
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );
}
