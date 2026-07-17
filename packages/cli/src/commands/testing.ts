import { basename } from 'node:path';
import type { Command } from 'commander';
import { withClient, parseData, parseIntFlag } from '../run';
import { confirmAction } from '../confirm';
import { createClient, type GlobalOptions } from '../config';
import { output, printKeyValue, printTable, progress, success, setJsonMode, handleError } from '../output';
import { setMasking } from '../mask';
import { findConfigFile, loadConfigFile } from '../load-config';
import { runTest } from '../workflows';
import type { TestConfig } from '../config-schema';

export function registerTestingCommands(program: Command): void {
  const test = program.command('test').description('Testing — test versions, groups, invitations');

  // ---- Config-driven: agc test run ---------------------------------------
  test
    .command('run')
    .description('Run the test-version workflow from a .agc/test.{ts,mjs,js,json} config file')
    .option('--config <path>', 'path to the config file (default: .agc/test.*)')
    .option('--submit', 'force submit for review (overrides the config)')
    .option('--skip-submit', 'force NOT submitting (overrides the config)')
    .action(async (opts, command) => {
      const globals = command.optsWithGlobals() as GlobalOptions & Record<string, any>;
      setJsonMode(!!globals.json);
      setMasking(globals.mask !== false);
      try {
        const path = findConfigFile('test', opts.config);
        if (!path) {
          throw new Error('No test config found. Create .agc/test.ts (see `agc test create --help`).');
        }
        const cfg = await loadConfigFile<TestConfig>(path);
        const merged: TestConfig = {
          ...cfg,
          submit: opts.submit ? true : opts.skipSubmit ? false : cfg.submit,
        };
        const client = createClient({ ...globals, site: globals.site ?? cfg.site });
        const summary = await runTest(client, merged, progress);
        output(summary, () => {
          printKeyValue(summary as unknown as Record<string, unknown>);
          success(summary.submitted ? 'Test version submitted for review.' : 'Test version prepared (not submitted).');
        });
      } catch (err) {
        handleError(err);
      }
    });

  // ---- Workflow: create a test version end-to-end ------------------------
  test
    .command('create <appId> <file>')
    .description('Workflow: create a test version, upload + attach the package, and (with --submit) submit it')
    .option('--release-type <n>', 'release type (default 6 = HarmonyOS test)', parseIntFlag(), 6)
    .option('--test-type <n>', 'test type (e.g. 3)', parseIntFlag())
    .option('--desc <text>', 'version description')
    .option('--distribute-mode <n>', 'package distribution mode', parseIntFlag(), 1)
    .option('--name <fileName>', 'override the uploaded file name')
    .option('--cn-mainland <n>', 'chineseMainlandFlag (0=no, 1=yes)', parseIntFlag(0, 1))
    .option('--submit', 'submit the test version for review (otherwise stop after attaching)')
    .action(
      withClient(async (client, opts, appId, file) => {
        const cfg: TestConfig = {
          appId,
          file,
          fileName: opts.name,
          cnMainland: opts.cnMainland as 0 | 1 | undefined,
          releaseType: opts.releaseType,
          testType: opts.testType,
          desc: opts.desc,
          distributeMode: opts.distributeMode,
          submit: !!opts.submit,
        };
        const summary = await runTest(client, cfg, progress);
        output(summary, () => {
          printKeyValue(summary as unknown as Record<string, unknown>);
          success(
            summary.submitted
              ? 'Test version created and submitted for review.'
              : 'Test version created and package attached (not submitted — pass --submit to submit).',
          );
        });
      }),
    );

  // ---- Primitives ---------------------------------------------------------
  test
    .command('new-version <appId>')
    .description('Create a test version (body from --data)')
    .requiredOption('-d, --data <json>', 'version payload as JSON')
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
    .description('Upload a package and attach it to the app’s draft test version')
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
          printKeyValue({ objectId });
          success('Package attached to draft test version.');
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
    .requiredOption('-d, --data <json>', 'version payload as JSON')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        await confirmAction(`Stop a test version of app ${appId}?`, opts.yes);
        const res = await client.testing.stopVersion(appId, parseData(opts.data));
        output(res, () => success('Test version stopped.'));
      }),
    );

  // ---- Groups & invitations ----------------------------------------------
  test
    .command('groups <appId>')
    .description('List test groups')
    .option('-d, --data <json>', 'query params as JSON')
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.testing.listGroups(appId, parseData(opts.data) as Record<string, string>);
        output(res, () => {
          const list = (res.groupList ?? res.list ?? []) as Array<Record<string, unknown>>;
          if (Array.isArray(list) && list.length) printTable(list);
          else printKeyValue(res as Record<string, unknown>);
        });
      }),
    );

  test
    .command('create-group <appId>')
    .description('Create a test group (body from --data)')
    .requiredOption('-d, --data <json>', 'group payload as JSON')
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.testing.createGroup(appId, parseData(opts.data));
        output(res, () => success('Test group created.'));
      }),
    );

  test
    .command('invite <appId>')
    .description('Generate an invitation code (body from --data)')
    .requiredOption('-d, --data <json>', 'invitation payload as JSON')
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.testing.generateInvitationCode(appId, parseData(opts.data));
        output(res, () => {
          success('Invitation code generated.');
          if (Object.keys(res as object).length) printKeyValue(res as Record<string, unknown>);
        });
      }),
    );
}
