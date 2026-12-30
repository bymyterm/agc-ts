import { basename } from 'node:path';
import { InvalidArgumentError, Option, type Command } from 'commander';
import { AgcApiError, AgcError, type AgcClient } from '@byterm/agc-sdk';
import type {
  AddTestMembersBody,
  CreateTestGroupBody,
  DeleteTestMembersBody,
  GenerateInvitationCodeBody,
  ListTestGroupsParams,
  ListTestMembersParams,
  NotifyTestMembersBody,
  OpenTestInfo,
  StopInvitationCodeBody,
  StopTestVersionBody,
  TestGroupInfo,
  UpdateEffectiveVersionBody,
  UpdateOpenTestBody,
  UpdateTestVersionBody,
} from '@byterm/agc-sdk';
import { withClient, parseData, parseIntFlag, dataHelp, withConfig, splitList, rejectMixedData, requireFlag, requireParsed, toEpochMs } from '../run';
import { confirmAction } from '../confirm';
import { note, output, printKeyValue, printTable, progress, success } from '../output';
import { TEST_TYPES } from '../test-plan';
import { runTest, type TestSummary } from '../workflows';
import { labelState, TEST_STATE } from './publishing';
import { registerValidateCommand } from './validate';
import type { TestConfig } from '../config-schema';

/** Commander argParser: `full` → 1, `phased` → 2 (test-version release type). */
function fullPhasedFlag(value: string): number {
  if (value === 'full') return 1;
  if (value === 'phased') return 2;
  throw new InvalidArgumentError(`must be "full" or "phased" (got "${value}")`);
}

/** Invitation-code states. */
const CODE_STATUS: Record<number, string> = { 1: 'active', 2: 'expired or stopped' };

/** Commander argParser: a test group name within AGC's 50-character limit. */
function groupName(value: string): string {
  const name = value.trim();
  if (!name || name.length > 50) throw new InvalidArgumentError('must be 1-50 characters');
  return name;
}

/** AGC's "The versionId of application is null": unknown or deleted version. */
const NO_SUCH_VERSION = 204144755;

/** Epoch ms as local time with its UTC offset, e.g. `2026-12-30 17:00 +08:00`. */
function formatTime(ms: unknown): string | undefined {
  if (!ms) return undefined;
  const date = new Date(Number(ms));
  if (Number.isNaN(date.getTime())) return String(ms);
  const offset = -date.getTimezoneOffset();
  const local = new Date(date.getTime() + offset * 60_000).toISOString();
  const pad = (n: number) => String(Math.trunc(n)).padStart(2, '0');
  const zone = `${offset < 0 ? '-' : '+'}${pad(Math.abs(offset) / 60)}:${pad(Math.abs(offset) % 60)}`;
  return `${local.slice(0, 10)} ${local.slice(11, 16)} ${zone}`;
}

interface InvitationLink {
  groupId: string;
  groupName?: unknown;
  invitationCode: string;
  link: string;
  endTime?: number;
  /** Invitations left on this code. */
  waitInviteNum?: number;
}

/**
 * Links that join a group and open the test in one step: the version's share
 * link plus each usable code (active, inside its validity window, invitations
 * left) of the attached groups. A failed lookup is reported, not thrown: apps
 * moved to AppTest use public links instead of invitation codes.
 */
async function findInvitationLinks(
  client: AgcClient,
  appId: string,
  shareLink: string,
  groups: TestGroupInfo[],
): Promise<{ links: InvitationLink[]; errors: string[] }> {
  const links: InvitationLink[] = [];
  const errors: string[] = [];
  const now = Date.now();
  for (const group of groups) {
    const { groupId } = group;
    if (!groupId || group.bind === 0) continue;
    try {
      const res = await client.testing.getGroupInvitationCode(appId, { groupId });
      for (const code of res.invitationCodes ?? []) {
        const usable =
          code.status === 1 &&
          (!code.startTime || code.startTime <= now) &&
          (!code.endTime || code.endTime > now) &&
          code.waitInviteNum !== 0;
        if (!code.invitationCode || !usable) continue;
        links.push({
          groupId,
          groupName: group.groupName,
          invitationCode: code.invitationCode,
          link: `${shareLink}${shareLink.includes('?') ? '&' : '?'}invitationCode=${encodeURIComponent(code.invitationCode)}`,
          endTime: code.endTime,
          waitInviteNum: code.waitInviteNum,
        });
      }
    } catch (err) {
      if (!(err instanceof AgcError)) throw err;
      errors.push(`group ${groupId}: ${err.message}`);
    }
  }
  return { links, errors };
}

/** Closing line for the test workflow, including the next step when one is needed. */
function testResultMessage(s: TestSummary): string {
  if (s.submitted) return 'Test version submitted for review.';
  if (!s.packageBound) {
    return `Test version prepared, package not bound. Once compiled, run: agc test update ${s.appId} --version-id ${s.versionId} --pkg-id ${s.packageId}`;
  }
  return `Test version prepared (not submitted). To submit: agc test submit ${s.appId} ${s.versionId}`;
}

export function registerTestingCommands(program: Command): void {
  const test = program.command('test').description('Testing — test versions, groups, invitations');

  registerValidateCommand(test, 'test');

  // ---- Config-driven: agc test run ---------------------------------------
  test
    .command('run')
    .description('Run the test-version workflow from a .agc/test.{ts,mjs,js,json} config file')
    .option('--config <path>', 'path to the config file (default: .agc/test.*)')
    .option('--submit', 'force submit for review (overrides the config)')
    .option('--skip-submit', 'force NOT submitting (overrides the config)')
    .option('--desc <text>', 'version description, max 50 characters (overrides the config)')
    .option('--start <time>', 'test start, epoch ms or ISO 8601 (overrides the config)')
    .option('--end <time>', 'test end, epoch ms or ISO 8601 (overrides the config)')
    .option('--no-wait', 'do not wait for compilation; leaves the package unbound (overrides the config)')
    .option('--poll-interval <s>', 'seconds between compile-status polls (overrides the config)', parseIntFlag(1))
    .option('--wait-timeout <s>', 'max seconds to wait for compilation (overrides the config)', parseIntFlag(1))
    .option('--initial-delay <s>', 'seconds before the first compile poll (overrides the config)', parseIntFlag(0))
    .action(
      withConfig(
        'test',
        (cfg: TestConfig, opts) => ({
          ...cfg,
          submit: opts.submit ? true : opts.skipSubmit ? false : cfg.submit,
          desc: opts.desc ?? cfg.desc,
          startTime: opts.start ?? cfg.startTime,
          endTime: opts.end ?? cfg.endTime,
          compile: {
            ...cfg.compile,
            ...(opts.wait === false ? { wait: false } : {}),
            ...(opts.pollInterval !== undefined ? { pollInterval: opts.pollInterval } : {}),
            ...(opts.waitTimeout !== undefined ? { timeout: opts.waitTimeout } : {}),
            ...(opts.initialDelay !== undefined ? { initialDelay: opts.initialDelay } : {}),
          },
        }),
        runTest,
        (summary) => {
          printKeyValue(summary as unknown as Record<string, unknown>);
          success(testResultMessage(summary));
        },
      ),
    );

  // ---- Workflow: create a test version end-to-end ------------------------
  test
    .command('create <appId> <file>')
    .description('Workflow: create a test version, upload the package, wait for compile, bind it, and (with --submit) submit it')
    .option('--release-type <n>', 'release type (default 6 = HarmonyOS test)', parseIntFlag(), 6)
    .addOption(new Option('--type <type>', 'kind of test (default: invitation)').choices(['invitation', 'public']))
    .option('--test-type <n>', 'raw AGC test type (3=invitation, 4=public); prefer --type', parseIntFlag())
    .requiredOption('--desc <text>', 'version description (max 50 characters)')
    .option('--start <time>', 'test start (epoch ms or ISO 8601; requires --end)')
    .option('--end <time>', 'test end (epoch ms or ISO 8601; requires --start)')
    .option('--group-ids <ids>', 'invitation: test groups to distribute to (comma-separated; requires --start/--end)')
    .option('--no-notify', 'do not notify testers (requires --start/--end)')
    .option('--no-self-check', 'invitation: skip the store-listing self-check')
    .option('--countries <list>', 'public: comma-separated distribution country codes, e.g. CN,DE')
    .option('--install-limit <n>', 'public: install cap (AGC default 100000; requires --start/--end)', parseIntFlag(1))
    .option('--no-wait', 'do not wait for compilation (leaves the package unbound; cannot be used with --submit)')
    .option('--poll-interval <s>', 'seconds between compile-status polls', parseIntFlag(1), 15)
    .option('--wait-timeout <s>', 'max seconds to wait for compilation', parseIntFlag(1), 600)
    .option('--initial-delay <s>', 'seconds to wait before the first compile poll', parseIntFlag(0), 0)
    .option('--distribute-mode <n>', 'package distribution mode', parseIntFlag(), 1)
    .option('--name <fileName>', 'override the uploaded file name')
    .option('--cn-mainland <n>', 'chineseMainlandFlag (0=no, 1=yes)', parseIntFlag(0, 1))
    .option('--submit', 'submit the test version for review (otherwise stop after binding)')
    .action(
      withClient(async (client, opts, appId, file) => {
        const cfg: TestConfig = {
          appId,
          file,
          fileName: opts.name,
          cnMainland: opts.cnMainland as 0 | 1 | undefined,
          releaseType: opts.releaseType,
          type: opts.type,
          testType: opts.testType,
          desc: opts.desc,
          distributeMode: opts.distributeMode,
          startTime: opts.start,
          endTime: opts.end,
          groupIds: splitList(opts.groupIds),
          notify: opts.notify === false ? false : undefined,
          selfCheck: opts.selfCheck === false ? false : undefined,
          countries: splitList(opts.countries),
          installLimit: opts.installLimit,
          compile: {
            wait: opts.wait,
            initialDelay: opts.initialDelay,
            pollInterval: opts.pollInterval,
            timeout: opts.waitTimeout,
          },
          submit: !!opts.submit,
        };
        const summary = await runTest(client, cfg, progress);
        output(summary, () => {
          printKeyValue(summary as unknown as Record<string, unknown>);
          success(testResultMessage(summary));
        });
      }),
    );

  // ---- Inspect --------------------------------------------------------------
  test
    .command('info <appId> <versionId>')
    .description('Show a test version: state, package, test window, groups, share and invitation links')
    .action(
      withClient(async (client, _opts, appId, versionId) => {
        // app-info has the test settings; only the version list has the package.
        const [info, versions] = await Promise.all([
          client.publishing.getAppInfo({ appId, releaseType: 6, versionId }).catch((err) => {
            if (!(err instanceof AgcApiError) || err.code !== NO_SUCH_VERSION) throw err;
            throw new AgcApiError(
              `App ${appId} has no test version ${versionId} (it may have been deleted). List versions with: agc app versions --app-id ${appId}`,
              err.code,
              err.method,
              err.url,
              err.response,
            );
          }),
          client.publishing.listVersions({ appId }),
        ]);
        const version = versions.versionList?.find((v) => String(v.versionId) === versionId);
        const settings = info.openTestInfo;
        const task = settings?.testTaskInfo;
        const groups = task?.groupInfos ?? [];
        const shareLink = task?.shareLink ?? settings?.shareLink;
        const invitations =
          typeof shareLink === 'string' && shareLink
            ? await findInvitationLinks(client, appId, shareLink, groups)
            : { links: [], errors: [] };
        const raw = {
          ...info,
          version,
          invitationLinks: invitations.links,
          ...(invitations.errors.length ? { invitationLinkErrors: invitations.errors } : {}),
        };
        output(raw, () => {
          const packages = (version?.packageList ?? []) as Array<Record<string, unknown>>;
          const type = Object.entries(TEST_TYPES).find(([, code]) => code === version?.testType)?.[0];
          const state = (version?.state ?? info.appInfo?.releaseState) as number | undefined;
          printKeyValue({
            Version: versionId,
            State: labelState(state, TEST_STATE),
            Type: type ?? version?.testType,
            Description: settings?.testDesc,
            Package: packages.length
              ? packages
                  .map((p) => `${p.versionName ?? '?'} (code ${p.versionCode ?? '?'}, build ${p.buildVersion ?? '?'})`)
                  .join(', ')
              : version && 'none bound',
            Start: formatTime(settings?.startTime),
            End: formatTime(settings?.endTime),
            'Notify testers': task?.needNotify === undefined ? undefined : task.needNotify ? 'yes' : 'no',
            'Install limit': task?.publicTestInstallLimit,
            'Share link': shareLink,
          });
          if (groups.length) {
            note('\nGroups:');
            const rows = groups.map((g) => ({ ...g, bind: g.bind === undefined ? undefined : g.bind ? 'yes' : 'no' }));
            printTable(rows, [
              { key: 'groupId' },
              { key: 'groupName' },
              { key: 'addedTesterNum', header: 'testers' },
              { key: 'bind', header: 'attached' },
            ]);
          }
          // Printed as plain lines: a table would wrap or widen around the URLs.
          for (const l of invitations.links) {
            const details = [
              l.endTime && `valid until ${formatTime(l.endTime)}`,
              l.waitInviteNum !== undefined && `${l.waitInviteNum} invitations left`,
            ].filter(Boolean);
            note(`\nInvitation link for ${l.groupName ?? l.groupId}${details.length ? ` (${details.join(', ')})` : ''}:`);
            process.stdout.write(`${l.link}\n`);
          }
          for (const e of invitations.errors) note(`\nCould not look up invitation codes for ${e}`);
        });
      }),
    );

  // ---- Primitives ---------------------------------------------------------
  test
    .command('new-version <appId>')
    .description('Create a test version (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('version payload'))
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.testing.createVersion(appId, parseData(opts.data));
        output(res, () => {
          if (res.versionId) success(`Created test version ${res.versionId}.`);
          else printKeyValue(res as Record<string, unknown>);
        });
      }),
    );

  test
    .command('add-package <appId> <file>')
    .description('Upload a test package and print its package id (bind it with `test update --pkg-id`)')
    .option('--distribute-mode <n>', 'package distribution mode', parseIntFlag(), 1)
    .option('--name <fileName>', 'override the uploaded file name')
    .option('--cn-mainland <n>', 'chineseMainlandFlag (0=no, 1=yes)', parseIntFlag(0, 1))
    .action(
      withClient(async (client, opts, appId, file) => {
        progress(`Uploading ${file}…`);
        const { objectId } = await client.upload.uploadFile({
          appId,
          filePath: file,
          fileName: opts.name,
          chineseMainlandFlag: opts.cnMainland as 0 | 1 | undefined,
        });
        const res = await client.testing.addPackage(appId, {
          distributeMode: opts.distributeMode,
          file: { fileName: opts.name ?? basename(file), objectId },
        });
        output({ objectId, ...res }, () => {
          printKeyValue({ objectId, packageId: res.pkgVersion?.[0] });
          success('Package added. Once compiled, bind it with `agc test update --version-id … --pkg-id …`.');
        });
      }),
    );

  test
    .command('submit <appId> <versionId>')
    .description('Submit a test version for review')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, versionId) => {
        await confirmAction(`Submit test version ${versionId} of app ${appId} for review?`, opts.yes);
        const res = await client.testing.submitVersion(appId, versionId);
        output(res, () => success(`Submitted test version ${versionId}.`));
      }),
    );

  test
    .command('stop <appId>')
    .description('Stop a test version (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('version payload (incl. versionId)'))
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        await confirmAction(`Stop a test version of app ${appId}?`, opts.yes);
        const res = await client.testing.stopVersion(appId, parseData(opts.data) as StopTestVersionBody);
        output(res, () => success('Test version stopped.'));
      }),
    );

  // ---- Groups & invitations ----------------------------------------------
  test
    .command('groups <appId>')
    .description('List test groups')
    .option('--page <n>', 'page number (default 1)', parseIntFlag(1))
    .option('--page-size <n>', 'page size (default 10)', parseIntFlag(1))
    .option('-d, --data <json>', dataHelp('query params'))
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['page', 'pageSize']);
        const params: ListTestGroupsParams = opts.data
          ? (parseData(opts.data) as ListTestGroupsParams)
          : { current: opts.page, pageSize: opts.pageSize };
        const res = await client.testing.listGroups(appId, params);
        output(res, () => {
          const list = (res.groups ?? res.groupList ?? res.list ?? []) as Array<Record<string, unknown>>;
          printTable(list);
          const page = res.pageInfo;
          if (page && page.totalPage > 1) {
            note(`page ${page.current}/${page.totalPage}, ${page.totalRecord} groups in total (use --page / --page-size)`);
          }
        });
      }),
    );

  test
    .command('create-group <appId>')
    .description('Create a test group')
    .option('--name <name>', 'group name (max 50 characters)', groupName)
    .option('-d, --data <json>', dataHelp('raw group payload'))
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['name']);
        const body: CreateTestGroupBody = opts.data
          ? (parseData(opts.data) as CreateTestGroupBody)
          : { groupName: requireFlag(opts, 'name') };
        const res = await client.testing.createGroup(appId, body);
        output(res, () => success(`Test group created${res.groupId ? `: ${res.groupId}` : ''}.`));
      }),
    );

  test
    .command('rename-group <appId>')
    .description('Rename a test group')
    .requiredOption('--group <groupId>', 'test group id')
    .requiredOption('--name <name>', 'new name (max 50 characters)', groupName)
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.testing.updateGroup(appId, { groupId: opts.group, groupName: opts.name });
        output(res, () => success(`Test group ${opts.group} renamed to "${opts.name}".`));
      }),
    );

  test
    .command('invite <appId>')
    .description('Generate an invitation code for a test group')
    .option('--group <groupId>', 'test group id')
    .option('--days <n>', 'how many days the code is valid (max 30)', parseIntFlag(1, 30))
    .option('--limit <n>', 'how many people can use it (max 10000)', parseIntFlag(1, 10_000))
    .option('-d, --data <json>', dataHelp('raw invitation payload'))
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['group', 'days', 'limit']);
        const body: GenerateInvitationCodeBody = opts.data
          ? (parseData(opts.data) as GenerateInvitationCodeBody)
          : {
              groupId: requireFlag(opts, 'group'),
              invitationCodeValidDays: requireParsed(opts, 'days'),
              invitationCodeInviteLimit: requireParsed(opts, 'limit'),
            };
        const res = await client.testing.generateInvitationCode(appId, body);
        output(res, () => {
          success('Invitation code generated.');
          printKeyValue({ invitationCode: res.invitationCode, invitationCodeId: res.invitationCodeId });
        });
      }),
    );

  // ---- Version lifecycle ---------------------------------------------------
  test
    .command('update <appId>')
    .description('Update a (non-live) test version')
    .option('--version-id <id>', 'test version id')
    .option('--pkg-id <id>', 'package id to attach (must be compiled: successStatus 0)')
    .option('--desc <text>', 'test version description (openTestInfo.testDesc)')
    .option('--countries <list>', 'comma-separated distribution country codes (open tests), e.g. CN,DE')
    .option('-d, --data <json>', dataHelp('raw update payload (languages, deviceTypes, extInfo, …)'))
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['versionId', 'pkgId', 'desc', 'countries']);
        const body: UpdateTestVersionBody = opts.data
          ? (parseData(opts.data) as UpdateTestVersionBody)
          : {
              versionId: requireFlag(opts, 'versionId', 'version-id'),
              pkgId: opts.pkgId,
              distCountryList: opts.countries,
              openTestInfo: opts.desc ? ({ testDesc: opts.desc } as OpenTestInfo) : undefined,
            };
        const res = await client.testing.updateVersion(appId, body);
        output(res, () => success('Test version updated.'));
      }),
    );

  test
    .command('delete-version <appId>')
    .description('Delete a test version')
    .option('--version-id <id>', 'test version id')
    .option('-d, --data <json>', dataHelp('query params (versionId)'))
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['versionId']);
        const versionId = opts.data
          ? requireFlag({ versionId: (parseData(opts.data) as { versionId?: unknown }).versionId }, 'versionId', 'versionId in --data')
          : requireFlag(opts, 'versionId', 'version-id');
        await confirmAction(`Delete test version ${versionId} of app ${appId}?`, opts.yes);
        const res = await client.testing.deleteVersion(appId, { versionId });
        output(res, () => success('Test version deleted.'));
      }),
    );

  test
    .command('detect-report <appId>')
    .description('Query the listing self-check report for a test version')
    .requiredOption('--version-id <id>', 'test version id')
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.testing.getDetectReport(appId, { versionId: opts.versionId });
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  test
    .command('open-test <appId>')
    .description('Update an open test version’s window, install quota, or group bindings')
    .option('--version-id <id>', 'test version id (must be testing or awaiting-effect)')
    .option('--start <ms>', 'test start time (epoch ms)', parseIntFlag(0))
    .option('--end <ms>', 'test end time (epoch ms)', parseIntFlag(0))
    .option('--install-limit <n>', 'open-test install cap (default 100000)', parseIntFlag(1))
    .option('--group-ids <ids>', 'test groups to bind (comma-separated, max 1000)')
    .option('-d, --data <json>', dataHelp('raw open-test payload'))
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['versionId', 'start', 'end', 'installLimit', 'groupIds']);
        const body: UpdateOpenTestBody = opts.data
          ? (parseData(opts.data) as UpdateOpenTestBody)
          : {
              versionId: requireFlag(opts, 'versionId', 'version-id'),
              startTime: opts.start,
              endTime: opts.end,
              publicTestInstallLimit: opts.installLimit,
              newBindGroupIds: splitList(opts.groupIds),
            };
        const res = await client.testing.updateOpenTest(appId, body);
        output(res, () => success('Open test version updated.'));
      }),
    );

  test
    .command('promote <appId>')
    .description('Promote the active test version to a full or phased release')
    .option('--version-id <id>', 'test version id')
    .option('--type <type>', 'release type', fullPhasedFlag)
    .option('--release-time <ms>', 'scheduled release time in epoch ms (0 = immediately; full release only)', parseIntFlag(0))
    .option('--phased-start <ms>', 'phased release start (epoch ms)', parseIntFlag(0))
    .option('--phased-end <ms>', 'phased release end (epoch ms)', parseIntFlag(0))
    .option('--phased-percent <n>', 'phased release percentage', parseIntFlag(1, 100))
    .option('--phased-desc <text>', 'phased release description')
    .option('-d, --data <json>', dataHelp('raw promote payload (incl. phasedReleaseInfo)'))
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['versionId', 'type', 'releaseTime', 'phasedStart', 'phasedEnd', 'phasedPercent', 'phasedDesc']);
        const body: UpdateEffectiveVersionBody = opts.data
          ? (parseData(opts.data) as UpdateEffectiveVersionBody)
          : buildPromoteBody(opts);
        const kind = body.releaseType === 2 ? 'phased' : 'full';
        await confirmAction(`Promote test version ${body.versionId} of app ${appId} to a ${kind} release?`, opts.yes);
        const res = await client.testing.updateEffectiveVersion(appId, body);
        output(res, () => success(`Test version promoted (${kind} release).`));
      }),
    );

  // ---- Groups, members & invitation codes ----------------------------------
  test
    .command('delete-group <appId>')
    .description('Delete a test group')
    .option('--group <groupId>', 'test group id')
    .option('-d, --data <json>', dataHelp('query params (groupId)'))
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['group']);
        const groupId = opts.data
          ? requireFlag({ groupId: (parseData(opts.data) as { groupId?: unknown }).groupId }, 'groupId', 'groupId in --data')
          : requireFlag(opts, 'group');
        await confirmAction(`Delete test group ${groupId} of app ${appId}?`, opts.yes);
        const res = await client.testing.deleteGroup(appId, { groupId });
        output(res, () => success('Test group deleted.'));
      }),
    );

  test
    .command('members <appId>')
    .description('List test group members')
    .option('--group <groupId>', 'test group id')
    .option('--account <hwAccount>', 'filter by Huawei account / email / phone')
    .option('--nick-name <name>', 'filter by member nickname')
    .option('--add-way <n>', 'how members joined (1=manual, 2=invitation code)', parseIntFlag(1, 2))
    .option('--order-add <n>', 'sort by join time (1=asc, 2=desc; wins over --order-install)', parseIntFlag(1, 2))
    .option('--order-install <n>', 'sort by install time (1=asc, 2=desc)', parseIntFlag(1, 2))
    .option('--page <n>', 'page number (default 1)', parseIntFlag(1))
    .option('--page-size <n>', 'page size (default 10)', parseIntFlag(1, 100))
    .option('-d, --data <json>', dataHelp('query params'))
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['group', 'account', 'nickName', 'addWay', 'orderAdd', 'orderInstall', 'page', 'pageSize']);
        const params: ListTestMembersParams = opts.data
          ? (parseData(opts.data) as unknown as ListTestMembersParams)
          : {
              groupId: requireFlag(opts, 'group'),
              hwAccount: opts.account,
              nickName: opts.nickName,
              addWay: opts.addWay,
              orderByAddTime: opts.orderAdd,
              orderByInstallTime: opts.orderInstall,
              current: opts.page,
              pageSize: opts.pageSize,
            };
        const res = await client.testing.listMembers(appId, params);
        output(res, () => {
          if (res.groupInfo) printKeyValue(res.groupInfo as Record<string, unknown>);
          printTable((res.testerInfo ?? []) as Array<Record<string, unknown>>);
        });
      }),
    );

  test
    .command('add-members <appId>')
    .description('Add a member to a test group (one per call)')
    .option('--group <groupId>', 'test group id')
    .option('--account <hwAccount>', 'Huawei account, email, or phone (<country code>-<number>)')
    .option('--nick-name <name>', 'member nickname')
    .option('-d, --data <json>', dataHelp('raw member payload'))
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['group', 'account', 'nickName']);
        const body: AddTestMembersBody = opts.data
          ? (parseData(opts.data) as AddTestMembersBody)
          : {
              groupId: requireFlag(opts, 'group'),
              hwAccount: requireFlag(opts, 'account'),
              nickName: opts.nickName,
            };
        const res = await client.testing.addMembers(appId, body);
        output(res, () => success('Member added.'));
      }),
    );

  test
    .command('remove-members <appId>')
    .description('Remove members from a test group')
    .option('--group <groupId>', 'test group id')
    .option('--tester-ids <ids>', 'tester ids to remove (comma-separated, max 100)')
    .option('-d, --data <json>', dataHelp('raw payload (groupId, deleteTesterIds)'))
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['group', 'testerIds']);
        const body: DeleteTestMembersBody = opts.data
          ? (parseData(opts.data) as DeleteTestMembersBody)
          : {
              groupId: requireFlag(opts, 'group'),
              deleteTesterIds: splitList(opts.testerIds) ?? [],
            };
        if (!opts.data && !body.deleteTesterIds.length) {
          throw new Error('Missing required option --tester-ids (or pass -d/--data instead).');
        }
        await confirmAction(`Remove ${body.deleteTesterIds.length} member(s) from group ${body.groupId}?`, opts.yes);
        const res = await client.testing.deleteMembers(appId, body);
        output(res, () => success('Member(s) removed.'));
      }),
    );

  test
    .command('notify <appId>')
    .description('Send test invitation notifications to group members')
    .option('--group <groupId>', 'test group id')
    .option('--tester-ids <ids>', 'tester ids to notify (comma-separated, max 10000)')
    .option('-d, --data <json>', dataHelp('raw payload (groupId, testerIds)'))
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['group', 'testerIds']);
        const body: NotifyTestMembersBody = opts.data
          ? (parseData(opts.data) as NotifyTestMembersBody)
          : {
              groupId: requireFlag(opts, 'group'),
              testerIds: splitList(opts.testerIds) ?? [],
            };
        if (!opts.data && !body.testerIds.length) {
          throw new Error('Missing required option --tester-ids (or pass -d/--data instead).');
        }
        const res = await client.testing.notifyMembers(appId, body);
        output(res, () => success('Notifications sent.'));
      }),
    );

  test
    .command('invite-code <appId>')
    .description('Query the invitation code(s) of a test group')
    .requiredOption('--group <groupId>', 'test group id')
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.testing.getGroupInvitationCode(appId, { groupId: opts.group });
        output(res, () =>
          printTable(
            (res.invitationCodes ?? []).map((c) => ({
              ...c,
              status: labelState(c.status, CODE_STATUS),
              startTime: formatTime(c.startTime),
              endTime: formatTime(c.endTime),
            })),
            [
              { key: 'id' },
              { key: 'invitationCode' },
              { key: 'status' },
              { key: 'startTime', header: 'valid from' },
              { key: 'endTime', header: 'valid until' },
              { key: 'invitedNum', header: 'invited' },
              { key: 'waitInviteNum', header: 'left' },
            ],
          ),
        );
      }),
    );

  test
    .command('stop-code <appId>')
    .description('Stop an invitation code')
    .option('--code-id <id>', 'invitation code id')
    .option('-d, --data <json>', dataHelp('raw payload (invitationCodeId)'))
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['codeId']);
        const body: StopInvitationCodeBody = opts.data
          ? (parseData(opts.data) as StopInvitationCodeBody)
          : { invitationCodeId: requireFlag(opts, 'codeId', 'code-id') };
        await confirmAction(`Stop invitation code ${body.invitationCodeId} of app ${appId}?`, opts.yes);
        const res = await client.testing.stopInvitationCode(appId, body);
        output(res, () => success('Invitation code stopped.'));
      }),
    );

  test
    .command('delete-code <appId>')
    .description('Delete an invitation code (not available to apps moved to AppTest)')
    .requiredOption('--code-id <id>', 'invitation code id (from `test invite-code`)')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        await confirmAction(`Delete invitation code ${opts.codeId} of app ${appId}?`, opts.yes);
        const res = await client.testing.deleteInvitationCode(appId, { invitationCodeId: opts.codeId });
        output(res, () => success('Invitation code deleted.'));
      }),
    );

  // ---- Tester feedback -------------------------------------------------------
  test
    .command('feedback <appId>')
    .description('List tester feedback (last year by default)')
    .option('--start <time>', 'start time (epoch ms or ISO date)')
    .option('--end <time>', 'end time (epoch ms or ISO date)')
    .option('--versions <list>', 'filter by app version (comma-separated)')
    .option('--models <list>', 'filter by device model (comma-separated)')
    .option('--page <n>', 'page number', parseIntFlag(1))
    .option('--page-size <n>', 'page size', parseIntFlag(1))
    .option('-d, --data <json>', dataHelp('extra filters (deviceVersions, machineTypes)'))
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.testing.listFeedback(appId, {
          startTime: opts.start && toEpochMs(opts.start),
          endTime: opts.end && toEpochMs(opts.end),
          appVersions: splitList(opts.versions),
          models: splitList(opts.models),
          currentPage: opts.page,
          pageSize: opts.pageSize,
          ...parseData(opts.data),
        });
        output(res, () => {
          printTable(
            (res.feedbackInfos ?? []).map((f) => ({
              ...f,
              createTime: f.createTime ? new Date(f.createTime).toISOString() : undefined,
            })),
            [
              { key: 'problemId' },
              { key: 'testerId' },
              { key: 'createTime' },
              { key: 'appVersion' },
              { key: 'model' },
              { key: 'problemDesc' },
            ],
          );
          if (res.pageInfo) note(`page ${res.pageInfo.current}/${res.pageInfo.totalPage}, ${res.pageInfo.totalRecord} total`);
        });
      }),
    );

  test
    .command('feedback-filters <appId>')
    .description('List the versions, models and devices tester feedback can be filtered by')
    .action(
      withClient(async (client, _opts, appId) => {
        const res = await client.testing.listFeedbackFilters(appId);
        output(res, () => printTable((res.dimensionData ?? []) as Array<Record<string, unknown>>));
      }),
    );

  test
    .command('delete-feedback <appId> <problemId> <testerId>')
    .description('Delete a piece of tester feedback')
    .option('--remove-tester', 'also remove the tester who sent it')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, problemId, testerId) => {
        const extra = opts.removeTester ? ` and remove tester ${testerId}` : '';
        await confirmAction(`Delete feedback ${problemId} of app ${appId}${extra}?`, opts.yes);
        const res = await client.testing.deleteFeedback(appId, {
          delFeedBackInfos: [{ problemId, testerId }],
          deleteMode: opts.removeTester ? 2 : 1,
        });
        output(res, () => success('Feedback deleted.'));
      }),
    );
}

/** Build the updateEffectiveVersion body from flags (validated, incl. phased fields). */
function buildPromoteBody(opts: Record<string, any>): UpdateEffectiveVersionBody {
  const releaseType = requireParsed(opts, 'type');
  const anyPhased = ['phasedStart', 'phasedEnd', 'phasedPercent', 'phasedDesc'].some((f) => opts[f] !== undefined);
  let phasedReleaseInfo: UpdateEffectiveVersionBody['phasedReleaseInfo'];
  if (anyPhased) {
    phasedReleaseInfo = {
      phasedReleaseStartTime: String(requireParsed(opts, 'phasedStart', 'phased-start')),
      phasedReleaseEndTime: String(requireParsed(opts, 'phasedEnd', 'phased-end')),
      phasedReleasePercent: String(requireParsed(opts, 'phasedPercent', 'phased-percent')),
      phasedReleaseDescription: requireFlag(opts, 'phasedDesc', 'phased-desc'),
    };
  } else if (releaseType === 2) {
    throw new Error('A phased release requires --phased-start/--phased-end/--phased-percent/--phased-desc (or -d/--data).');
  }
  return {
    versionId: requireFlag(opts, 'versionId', 'version-id'),
    releaseType,
    releaseTime: opts.releaseTime,
    phasedReleaseInfo,
  };
}
