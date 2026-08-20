import { readFileSync } from 'node:fs';
import { InvalidArgumentError, type Command } from 'commander';
import type {
  ApplyCertParams,
  ApplyProfileParams,
  ListCertsParams,
  ListProfilesParams,
} from '@byterm/agc-sdk';
import { withClient, parseData, parseIntFlag, dataHelp } from '../run';
import { confirmAction } from '../confirm';
import { downloadFile, printSaved } from '../download';
import { note, output, printKeyValue, printTable, success } from '../output';

/** Commander argParser: `debug` → 1, `release` → 2 (cert/profile type). */
function debugReleaseFlag(value: string): number {
  if (value === 'debug') return 1;
  if (value === 'release') return 2;
  throw new InvalidArgumentError(`must be "debug" or "release" (got "${value}")`);
}

/** Split a comma-separated flag (`a,b,c`) into a trimmed, non-empty list. */
function splitList(value?: string): string[] | undefined {
  if (!value) return undefined;
  const list = value.split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : undefined;
}

/** Typed flags and `--data` are mutually exclusive ways to build the body. */
function rejectMixedData(opts: Record<string, any>, flags: string[]): void {
  if (opts.data && flags.some((f) => opts[f] !== undefined)) {
    throw new Error(`--data cannot be combined with ${flags.map((f) => `--${f}`).join(', ')}.`);
  }
}

function requireFlag(opts: Record<string, any>, flag: string, dashed = flag): string {
  const value = opts[flag];
  if (value === undefined || value === null || value === '') {
    throw new Error(`Missing required option --${dashed} (or pass -d/--data instead).`);
  }
  return String(value);
}

/** Like {@link requireFlag} but for flags already parsed to a number. */
function requireParsed(opts: Record<string, any>, flag: string): number {
  const value = opts[flag];
  if (value === undefined || value === null) {
    throw new Error(`Missing required option --${flag} (or pass -d/--data instead).`);
  }
  return Number(value);
}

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
          printTable(list);
        });
      }),
    );

  device
    .command('add')
    .description('Batch add devices (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('devices payload'))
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
    .description('Query certificates')
    .option('--type <type>', 'filter by cert type', debugReleaseFlag)
    .option('--ids <ids>', 'filter by cert ids (comma-separated, max 100)')
    .option('-d, --data <json>', dataHelp('filter payload'))
    .action(
      withClient(async (client, opts) => {
        const params: ListCertsParams = opts.data
          ? parseData(opts.data)
          : { certType: opts.type, certIds: splitList(opts.ids) };
        const res = await client.provisioning.listCerts(params);
        output(res, () => printTable((res.certList ?? res.certInfo ?? []) as Array<Record<string, unknown>>));
      }),
    );

  cert
    .command('apply')
    .description('Apply for a signing certificate from a CSR file')
    .option('--name <name>', 'certificate name')
    .option('--type <type>', 'cert type', debugReleaseFlag)
    .option('--csr <file>', 'path to the CSR file (see `agc key gen`)')
    .option('--out <file>', 'download the issued certificate to this path')
    .option('--force', 'allow --out to overwrite an existing file')
    .option('-d, --data <json>', dataHelp('raw certificate request'))
    .action(
      withClient(async (client, opts) => {
        rejectMixedData(opts, ['name', 'type', 'csr', 'out', 'force']);
        const params: ApplyCertParams = opts.data
          ? (parseData(opts.data) as ApplyCertParams)
          : {
              certName: requireFlag(opts, 'name'),
              certType: requireParsed(opts, 'type'),
              csr: readFileSync(requireFlag(opts, 'csr'), 'utf8'),
            };
        const res = await client.provisioning.applyCert(params);
        const downloadUrl = res.certInfo?.certDownloadUrl;
        let bytes: number | undefined;
        if (opts.out && downloadUrl) {
          bytes = await downloadFile(downloadUrl, opts.out, !!opts.force);
        }
        output(res, () => {
          success('Certificate requested.');
          if (Object.keys(res as object).length) printKeyValue(res as Record<string, unknown>);
          if (opts.out) {
            if (bytes !== undefined) printSaved(opts.out, bytes);
            else note('No certDownloadUrl in the response — nothing downloaded.');
          }
        });
      }),
    );

  cert
    .command('delete')
    .description('Delete signing certificates')
    .requiredOption('--ids <ids>', 'cert ids to delete (comma-separated)')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts) => {
        const certIds = splitList(opts.ids);
        if (!certIds) throw new Error('--ids must list at least one cert id.');
        await confirmAction(`Delete ${certIds.length} certificate(s): ${certIds.join(', ')}?`, opts.yes);
        const res = await client.provisioning.deleteCert({ certIds });
        output(res, () => success('Certificate(s) deleted.'));
      }),
    );

  // Profiles
  const profile = program.command('profile').description('Provisioning — provisioning profiles');

  profile
    .command('list')
    .description('List provisioning profiles (appId is a header, sent via --app-id)')
    .option('--app-id <id>', 'app id (required unless --data)')
    .option('--id <provisionId>', 'filter by a single profile id')
    .option('--from <n>', 'start page (>=1)', parseIntFlag(1))
    .option('--max <n>', 'page size [1,100]', parseIntFlag(1, 100))
    .option('-d, --data <json>', dataHelp('query params'))
    .action(
      withClient(async (client, opts) => {
        const params: ListProfilesParams = opts.data
          ? (parseData(opts.data) as unknown as ListProfilesParams)
          : {
              appId: requireFlag(opts, 'appId', 'app-id'),
              provisionId: opts.id,
              fromRecCount: opts.from ? Number(opts.from) : undefined,
              maxReqCount: opts.max ? Number(opts.max) : undefined,
            };
        const res = await client.provisioning.listProfiles(params);
        output(res, () => {
          if (res.totalCount !== undefined) note(`totalCount: ${res.totalCount}`);
          printTable((res.provisionList ?? []) as Array<Record<string, unknown>>);
        });
      }),
    );

  profile
    .command('apply')
    .description('Apply for a provisioning profile')
    .option('--name <name>', 'profile name')
    .option('--type <type>', 'profile type', debugReleaseFlag)
    .option('--app-id <id>', 'app id')
    .option('--cert-id <id>', 'certificate id')
    .option('--device-ids <ids>', 'test device ids (comma-separated, debug profiles)')
    .option('--acl <perms>', 'restricted ACL permissions (comma-separated)')
    .option('--out <file>', 'download the issued profile to this path')
    .option('--force', 'allow --out to overwrite an existing file')
    .option('-d, --data <json>', dataHelp('raw profile request'))
    .action(
      withClient(async (client, opts) => {
        rejectMixedData(opts, ['name', 'type', 'appId', 'certId', 'deviceIds', 'acl', 'out', 'force']);
        const params: ApplyProfileParams = opts.data
          ? (parseData(opts.data) as ApplyProfileParams)
          : {
              provisionName: requireFlag(opts, 'name'),
              provisionType: requireParsed(opts, 'type'),
              appId: requireFlag(opts, 'appId', 'app-id'),
              certId: requireFlag(opts, 'certId', 'cert-id'),
              deviceIdList: splitList(opts.deviceIds),
              aclPermissionList: splitList(opts.acl),
            };
        const res = await client.provisioning.applyProfile(params);
        const downloadUrl = res.provisionInfo?.provisionDownloadUrl;
        let bytes: number | undefined;
        if (opts.out && downloadUrl) {
          bytes = await downloadFile(downloadUrl, opts.out, !!opts.force);
        }
        output(res, () => {
          success('Profile requested.');
          if (Object.keys(res as object).length) printKeyValue(res as Record<string, unknown>);
          if (opts.out) {
            if (bytes !== undefined) printSaved(opts.out, bytes);
            else note('No provisionDownloadUrl in the response — nothing downloaded.');
          }
        });
      }),
    );

  profile
    .command('delete')
    .description('Delete a provisioning profile')
    .requiredOption('--id <provisionId>', 'profile id to delete')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts) => {
        await confirmAction(`Delete provisioning profile ${opts.id}?`, opts.yes);
        const res = await client.provisioning.deleteProfile({ id: opts.id });
        output(res, () => success('Profile deleted.'));
      }),
    );

  profile
    .command('devices')
    .description('Update the test devices bound to a profile')
    .requiredOption('--id <provisionId>', 'profile id')
    .requiredOption('--device-ids <ids>', 'device ids (comma-separated)')
    .action(
      withClient(async (client, opts) => {
        const deviceIdList = splitList(opts.deviceIds);
        if (!deviceIdList) throw new Error('--device-ids must list at least one device id.');
        const res = await client.provisioning.updateProfileDevices({
          provisionId: opts.id,
          deviceIdList,
        });
        output(res, () => success('Profile devices updated.'));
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
