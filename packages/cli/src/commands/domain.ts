import { Option, type Command } from 'commander';
import type { DomainCategory } from '@byterm/agc-sdk';
import { withClient, parseData, dataHelp } from '../run';
import { output, printKeyValue, success } from '../output';

const categoryOption = () =>
  new Option('--category <category>', 'server (request/socket/…) or business (web-view) domains')
    .choices(['server', 'business'])
    .makeOptionMandatory();

export function registerDomainCommands(program: Command): void {
  const domain = program.command('domain').description('Domain Management — atomic-service domain config');

  domain
    .command('get <appId>')
    .description('Query domain configuration')
    .addOption(categoryOption())
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.domain.getConfig(appId, { category: opts.category as DomainCategory });
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  domain
    .command('set <appId>')
    .description('Replace the domain configuration of one category (full list from --data)')
    .addOption(categoryOption())
    .requiredOption('-d, --data <json>', dataHelp('full domain list, {"domains":[{"type","value"}]},'))
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.domain.setConfig(appId, { category: opts.category as DomainCategory }, parseData(opts.data));
        output(res, () => success('Domain configuration updated.'));
      }),
    );

  domain
    .command('pre-check <appId>')
    .description('Pre-check a business-domain configuration (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('config payload'))
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.domain.preCheck(appId, parseData(opts.data));
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  domain
    .command('limits <appId>')
    .description('Query modification count / config limits')
    .action(
      withClient(async (client, _opts, appId) => {
        const res = await client.domain.getLimits(appId);
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );
}
