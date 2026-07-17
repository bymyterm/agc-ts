import type { Command } from 'commander';
import { withClient, parseData, parseIntFlag } from '../run';
import { output, printKeyValue, printTable, success } from '../output';

export function registerProvisioningCommands(program: Command): void {
  // Devices
  const device = program.command('device').description('Provisioning — test devices');

  device
    .command('list')
    .description('List registered test devices')
    .option('-n, --name <name>', 'filter by device name (fuzzy)')
    .option('--from <n>', 'start page (>=1)', parseIntFlag(1))
    .option('--max <n>', 'page size [1,100]', parseIntFlag(1, 100))
    .option('--order <n>', 'sort (1=createTime desc, 2=name asc)', parseIntFlag())
    .action(
      withClient(async (client, opts) => {
        const res = await client.provisioning.listDevices({
          deviceName: opts.name,
          fromRecCount: opts.from ? Number(opts.from) : undefined,
          maxReqCount: opts.max ? Number(opts.max) : undefined,
          order: opts.order ? Number(opts.order) : undefined,
        });
        output(res, () => {
          const list = (res.list ?? res.deviceList ?? []) as Array<Record<string, unknown>>;
          if (Array.isArray(list) && list.length) printTable(list);
          else printKeyValue(res as Record<string, unknown>);
        });
      }),
    );

  device
    .command('add')
    .description('Batch add devices (body from --data)')
    .requiredOption('-d, --data <json>', 'devices payload as JSON (inline, @file, or -)')
    .action(
      withClient(async (client, opts) => {
        const res = await client.provisioning.addDevices(parseData(opts.data));
        output(res, () => success('Devices added.'));
      }),
    );

  // Certificates
  const cert = program.command('cert').description('Provisioning — signing certificates');

  cert
    .command('list')
    .description('Query certificates (optional --data filter)')
    .option('-d, --data <json>', 'filter payload as JSON')
    .action(
      withClient(async (client, opts) => {
        const res = await client.provisioning.listCerts(parseData(opts.data));
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  cert
    .command('apply')
    .description('Apply for a signing certificate (body from --data)')
    .requiredOption('-d, --data <json>', 'certificate request as JSON')
    .action(
      withClient(async (client, opts) => {
        const res = await client.provisioning.applyCert(parseData(opts.data));
        output(res, () => {
          success('Certificate requested.');
          if (Object.keys(res as object).length) printKeyValue(res as Record<string, unknown>);
        });
      }),
    );

  // Profiles
  const profile = program.command('profile').description('Provisioning — provisioning profiles');

  profile
    .command('list')
    .description('List provisioning profiles')
    .option('-d, --data <json>', 'query params as JSON (inline, @file, or -)')
    .action(
      withClient(async (client, opts) => {
        const query = parseData(opts.data) as Record<string, string>;
        const res = await client.provisioning.listProfiles(query);
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  profile
    .command('apply')
    .description('Apply for a provisioning profile (body from --data)')
    .requiredOption('-d, --data <json>', 'profile request as JSON')
    .action(
      withClient(async (client, opts) => {
        const res = await client.provisioning.applyProfile(parseData(opts.data));
        output(res, () => {
          success('Profile requested.');
          if (Object.keys(res as object).length) printKeyValue(res as Record<string, unknown>);
        });
      }),
    );

  // App id
  program
    .command('create-appid')
    .description('Create an APP ID under a project')
    .requiredOption('--project-id <id>', 'project id')
    .requiredOption('--name <appName>', 'app name')
    .option('--package-name <name>', 'package name (required for HarmonyOS apps)')
    .option('--parent-type <n>', 'category (2=game, 13=app)', parseIntFlag())
    .option('--installation-free <n>', 'type (0=HarmonyOS app, 1=atomic service)', parseIntFlag(0, 1))
    .action(
      withClient(async (client, opts) => {
        const res = await client.provisioning.createAppId({
          projectId: opts.projectId,
          appName: opts.name,
          packageName: opts.packageName,
          parentType: opts.parentType ? Number(opts.parentType) : undefined,
          installationFree: opts.installationFree ? Number(opts.installationFree) : undefined,
        });
        output(res, () => success(`Created app id${res.appId ? ` ${res.appId}` : ''}.`));
      }),
    );
}
