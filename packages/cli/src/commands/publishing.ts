import { readFileSync } from 'node:fs';
import type { Command } from 'commander';
import { withClient, parseData, parseIntFlag, dataHelp } from '../run';
import { confirmAction } from '../confirm';
import { output, printKeyValue, printTable, success, note } from '../output';

// AGC publishing state codes → human labels (observed values; the raw code is always shown alongside,
// so an unmapped/renumbered state still reads correctly rather than being mislabeled).
const RELEASE_STATE: Record<number, string> = {
  0: 'released',
  5: 'in review',
  7: 'draft',
  11: 'withdrawn',
};
const REVIEW_STATE: Record<number, string> = {
  0: 'not in review',
  1: 'under review',
  2: 'approved',
  3: 'rejected',
};

/** Render a state code as `label (code)` when known, else just the raw code. */
function labelState(code: number | undefined, map: Record<number, string>): string {
  if (code == null) return '—';
  const label = map[code];
  return label ? `${label} (${code})` : String(code);
}

/** Collapse the (potentially huge) comma-separated publishCountry list to a count. */
function countRegions(csv: string | undefined): string {
  if (!csv) return '—';
  const n = csv.split(',').filter(Boolean).length;
  return `${n} region${n === 1 ? '' : 's'}`;
}

export function registerPublishingCommands(program: Command): void {
  const app = program.command('app').description('Publishing — app info, versions, packages, release lifecycle');

  app
    .command('info <appId>')
    .description('Query app information')
    .option('-l, --lang <lang>', 'language, e.g. zh-CN')
    .option('--release-type <n>', 'release type (1=full network, 6=Harmony test)', parseIntFlag())
    .option('--version-id <id>', 'version id (required when release-type=6)')
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.publishing.getAppInfo({
          appId,
          lang: opts.lang,
          releaseType: opts.releaseType ? Number(opts.releaseType) : undefined,
          versionId: opts.versionId,
        });
        output(res, () => {
          const ai = res.appInfo;
          if (ai) {
            note('App info:');
            const build = ai.buildVersion ? ` build ${ai.buildVersion}` : '';
            const editing =
              ai.versionNumber != null
                ? `${ai.versionNumber} (code ${ai.versionCode ?? '—'}${build})`
                : '—';
            const onShelf = ai.onShelfVersionNumber
              ? `${ai.onShelfVersionNumber} (code ${ai.onShelfVersionCode ?? '—'})`
              : '—';
            printKeyValue({
              State: labelState(ai.releaseState as number | undefined, RELEASE_STATE),
              Review: labelState(ai.reviewState as number | undefined, REVIEW_STATE),
              'Editing version': editing,
              'On shelf (live)': onShelf,
              'Default language': ai.defaultLang ?? '—',
              Distribution: countRegions(ai.publishCountry as string | undefined),
              Released: ai.releaseTime ?? '—',
              Updated: ai.updateTime ?? '—',
            });
          }
          if (res.languages?.length) {
            note('\nLanguages:');
            printTable(res.languages as Array<Record<string, unknown>>, [
              { key: 'lang' },
              { key: 'appName' },
              { key: 'briefInfo' },
            ]);
          }
        });
      }),
    );

  app
    .command('appid <packageName>')
    .description('Resolve package name(s) to appId (comma-separated, max 50)')
    .option('--types <types>', 'filter by package types, e.g. 7')
    .action(
      withClient(async (client, opts, packageName) => {
        const res = await client.publishing.getAppIdByPackage({ packageName, packageTypes: opts.types });
        output(res, () => {
          const rows = (res.appids ?? []).map((p) => ({ appName: p.key, appId: p.value }));
          printTable(rows, [{ key: 'appName' }, { key: 'appId' }]);
        });
      }),
    );

  app
    .command('versions')
    .description('List versions across all types')
    .option('-a, --app-id <id>', 'app id')
    .option('-p, --package-name <name>', 'package name')
    .option('-s, --state <state>', 'version state(s), comma-separated')
    .action(
      withClient(async (client, opts) => {
        const res = await client.publishing.listVersions({
          appId: opts.appId,
          packageName: opts.packageName,
          state: opts.state,
        });
        output(res, () =>
          printTable(
            ((res.versionList ?? []) as Array<Record<string, unknown>>).map((v) => ({
              ...v,
              state: labelState(v.state as number | undefined, RELEASE_STATE),
            })),
            [
              { key: 'versionId' },
              { key: 'state' },
              { key: 'releaseType' },
              { key: 'releasePhase' },
              { key: 'updateTime' },
            ],
          ),
        );
      }),
    );

  app
    .command('package-info <appId> <packageId>')
    .description('Query package information')
    .action(
      withClient(async (client, _opts, appId, packageId) => {
        const res = await client.publishing.getPackageInfo({ appId, packageId });
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  app
    .command('compile-status <appId> <pkgIds>')
    .description('Poll compile status for package id(s) (comma-separated)')
    .action(
      withClient(async (client, _opts, appId, pkgIds) => {
        const res = await client.publishing.getCompileStatus({ appId, pkgIds });
        output(res, () => printTable((res.pkgStateList ?? []) as Array<Record<string, unknown>>));
      }),
    );

  app
    .command('submit <appId>')
    .description('Submit the app for review / publishing')
    .option('--release-time <time>', 'scheduled release time (UTC, yyyy-MM-ddTHH:mm:ssZZ)')
    .option('-d, --data <json>', dataHelp('extra body fields'))
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        await confirmAction(`Submit app ${appId} for review?`, opts.yes);
        const res = await client.publishing.submitPublish({
          appId,
          releaseTime: opts.releaseTime,
          ...parseData(opts.data),
        });
        output(res, () => success(`Submitted app ${appId} for publishing.`));
      }),
    );

  app
    .command('cancel-review <appId> <versionId>')
    .description('Withdraw a version from review')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, versionId) => {
        await confirmAction(`Withdraw version ${versionId} of app ${appId} from review?`, opts.yes);
        const res = await client.publishing.cancelReview({ appId, versionId });
        output(res, () => success(`Cancelled review for version ${versionId}.`));
      }),
    );

  app
    .command('off-shelf <appId>')
    .description('Take a published app off the shelf')
    .option('-r, --reason <reason>', 'reason description')
    .option('--release-type <n>', 'off-shelf type (1=full network)', parseIntFlag())
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        await confirmAction(`Take app ${appId} OFF the shelf? This removes the live listing.`, opts.yes);
        const res = await client.publishing.offShelf({
          appId,
          reason: opts.reason,
          releaseType: opts.releaseType ? Number(opts.releaseType) : undefined,
        });
        output(res, () => success(`App ${appId} taken off shelf.`));
      }),
    );

  app
    .command('update-info <appId>')
    .description('Update basic app info (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('fields to update'))
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.publishing.updateAppInfo(appId, parseData(opts.data));
        output(res, () => success(`Updated basic info for app ${appId}.`));
      }),
    );

  app
    .command('update-package <appId>')
    .description('Bind an uploaded package file to the app version (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('package info'))
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.publishing.updatePackageInfo(appId, parseData(opts.data));
        output(res, () => success(`Updated package info for app ${appId}.`));
      }),
    );

  app
    .command('update-language <appId>')
    .description('Update localized app info / update notes for one language')
    .option('-l, --lang <lang>', 'language, e.g. zh-CN (required unless in --data)')
    .option('--notes <text>', 'update notes (newFeatures)')
    .option('--notes-file <path>', 'read update notes from a file')
    .option('--name <appName>', 'localized app name')
    .option('--desc <text>', 'app description')
    .option('--brief <text>', 'brief info')
    .option('-d, --data <json>', dataHelp('full language payload') + ' (overrides the flags above)')
    .action(
      withClient(async (client, opts, appId) => {
        const body = opts.data
          ? parseData(opts.data)
          : buildLanguageBody(opts);
        if (!body.lang) throw new Error('a language is required (use --lang or include "lang" in --data)');
        const res = await client.publishing.updateLanguageInfo(appId, body);
        output(res, () => success(`Updated ${body.lang} language info for app ${appId}.`));
      }),
    );

  app
    .command('update-files <appId>')
    .description('Bind uploaded images/videos (icon, screenshots, …) to the listing (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('app-file-info payload'))
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.publishing.updateFileInfo(appId, parseData(opts.data));
        output(res, () => success(`Updated file/material info for app ${appId}.`));
      }),
    );
}

/** Build an app-language-info body from convenience flags. */
function buildLanguageBody(opts: Record<string, any>): Record<string, unknown> {
  const notes = opts.notesFile ? readFileSync(opts.notesFile, 'utf8').trim() : opts.notes;
  const body: Record<string, unknown> = {};
  if (opts.lang) body.lang = opts.lang;
  if (opts.name !== undefined) body.appName = opts.name;
  if (opts.desc !== undefined) body.appDesc = opts.desc;
  if (opts.brief !== undefined) body.briefInfo = opts.brief;
  if (notes !== undefined) body.newFeatures = notes;
  return body;
}
