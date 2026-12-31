import { readFileSync } from 'node:fs';
import { InvalidArgumentError, type Command } from 'commander';
import { withClient, parseData, parseIntFlag, dataHelp } from '../run';
import { confirmAction } from '../confirm';
import { RELEASE_TIME_RE } from '../validate-config';
import { phasedSubmitFields } from '../workflows';
import { output, printKeyValue, printTable, success, note } from '../output';

// AGC publishing state codes → human labels (observed values; the raw code is always shown alongside,
// so an unmapped/renumbered state still reads correctly rather than being mislabeled).
const RELEASE_STATE: Record<number, string> = {
  0: 'released',
  1: 'rejected',
  2: 'off shelf',
  3: 'scheduled',
  4: 'in review',
  5: 'in review',
  6: 'off-shelf requested',
  7: 'draft',
  8: 'update rejected',
  9: 'off-shelf rejected',
  10: 'taken off shelf by developer',
  11: 'withdrawn',
  12: 'in pre-review',
  13: 'pre-review failed',
};
/** The same codes mean different things for test versions (`releaseType` 6). */
export const TEST_STATE: Record<number, string> = {
  0: 'testing',
  1: 'rejected',
  2: 'stopped by AppGallery',
  3: 'awaiting start',
  4: 'in review',
  7: 'draft',
  10: 'stopped by developer',
  11: 'withdrawn',
  12: 'in pre-review',
  13: 'pre-review failed',
};
const stateLabels = (releaseType: unknown) => (Number(releaseType) === 6 ? TEST_STATE : RELEASE_STATE);
const REVIEW_STATE: Record<number, string> = {
  0: 'not in review',
  1: 'under review',
  2: 'approved',
  3: 'rejected',
};

/** Render a state code as `label (code)` when known, else just the raw code. */
export function labelState(code: number | undefined, map: Record<number, string>): string {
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

// URL.canParse needs Node 19.9; the package supports 18.
function isUrl(value: string): boolean {
  try {
    return !!new URL(value);
  } catch {
    return false;
  }
}

/** Commander argParser factory: an http(s) URL of at most `max` characters. */
function httpUrl(max: number) {
  return (value: string): string => {
    if (!/^https?:\/\/\S+$/i.test(value) || !isUrl(value)) throw new InvalidArgumentError('must be an http(s) URL');
    if (value.length > max) throw new InvalidArgumentError(`must be at most ${max} characters`);
    return value;
  };
}

/** Commander argParser: a future time in AGC's `yyyy-MM-ddTHH:mm:ssZZ` format (`+08:00` is accepted too). */
function futureReleaseTime(value: string): string {
  const time = value.replace(/([+-]\d{2}):(\d{2})$/, '$1$2');
  const ms = Date.parse(time.replace(/(\d{2})$/, ':$1'));
  if (!RELEASE_TIME_RE.test(time) || Number.isNaN(ms)) {
    throw new InvalidArgumentError('must look like 2026-08-01T00:00:00+0800');
  }
  if (ms <= Date.now()) throw new InvalidArgumentError('must be in the future');
  return time;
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
              State: labelState(ai.releaseState as number | undefined, stateLabels(opts.releaseType)),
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
              state: labelState(v.state as number | undefined, stateLabels(v.releaseType)),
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
    .option('--phased <description>', 'phased release over 7 days, with a description (max 500 characters)')
    .option('-d, --data <json>', dataHelp('extra body fields'))
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        await confirmAction(`Submit app ${appId} for review${opts.phased ? ' as a phased release' : ''}?`, opts.yes);
        const res = await client.publishing.submitPublish({
          appId,
          releaseTime: opts.releaseTime,
          ...phasedSubmitFields(opts.phased),
          ...parseData(opts.data),
        });
        output(res, () => success(`Submitted app ${appId} for publishing.`));
      }),
    );

  app
    .command('release-time <appId>')
    .description('Reschedule a version submitted with a release time, or release it as soon as it is approved')
    .option('--at <time>', 'new release time, e.g. 2026-08-01T00:00:00+0800', futureReleaseTime)
    .option('--on-approval', 'drop the schedule: release as soon as the review passes')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        if (!opts.at === !opts.onApproval) throw new Error('Pass either --at <time> or --on-approval.');
        const what = opts.at ? `at ${opts.at}` : 'as soon as the review passes';
        await confirmAction(`Release app ${appId} ${what}?`, opts.yes);
        const res = await client.publishing.updateOnShelfTime(appId, {
          changeType: opts.at ? 3 : 2,
          releaseTime: opts.at,
          releaseType: 1,
        });
        output(res, () => success(`App ${appId} will be released ${what}.`));
      }),
    );

  app
    .command('phased <appId> <versionId>')
    .description('Control a phased release: pause, resume, speed up, or release to everyone')
    .option('--pause', 'pause the rollout')
    .option('--resume', 'resume a paused rollout')
    .option('--day <n>', 'jump to rollout day 2-7 (2%, 5%, 10%, 20%, 50%, 100% of users)', parseIntFlag(2, 7))
    .option('--full', 'turn the phased release into a full release')
    .option('--desc <text>', 'update the phased release description')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, versionId) => {
        const actions = [
          opts.pause && 'Pause',
          opts.resume && 'Resume',
          opts.day !== undefined && `Jump to day ${opts.day} of`,
          opts.full && 'Release to everyone:',
        ].filter(Boolean);
        if (actions.length > 1) throw new Error('Use only one of --pause, --resume, --day, --full.');
        if (!actions.length && !opts.desc) {
          throw new Error('Nothing to do: pass --pause, --resume, --day, --full or --desc.');
        }
        await confirmAction(
          `${actions[0] ?? 'Update the description of'} the phased release of app ${appId} (version ${versionId})?`,
          opts.yes,
        );
        const res = await client.publishing.updatePhasedRelease(appId, {
          versionId,
          releasePhase: opts.full ? 4 : 3,
          state: opts.pause ? 'SUSPEND' : opts.resume ? 'RELEASE' : undefined,
          phaseDay: opts.day,
          description: opts.desc,
        });
        output(res, () => success(`Phased release of version ${versionId} updated.`));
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
    .description('Update basic app info')
    .option('--privacy-url <url>', 'privacy policy URL (max 255 characters)', httpUrl(255))
    .option('-d, --data <json>', dataHelp('fields to update'))
    .action(
      withClient(async (client, opts, appId) => {
        if (opts.data && opts.privacyUrl) throw new Error('--data cannot be combined with --privacy-url.');
        if (!opts.data && !opts.privacyUrl) throw new Error('Nothing to update: pass --privacy-url or -d/--data.');
        const body = opts.data ? parseData(opts.data) : { privacyPolicy: opts.privacyUrl };
        const res = await client.publishing.updateAppInfo(appId, body);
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
    .command('delete-language <appId>')
    .description('Remove a language from the store listing (not the default language)')
    .requiredOption('-l, --lang <lang>', 'language to remove, e.g. en-US')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        await confirmAction(`Remove ${opts.lang} from the listing of app ${appId}, with its texts?`, opts.yes);
        const res = await client.publishing.deleteLanguageInfo({ appId, lang: opts.lang });
        output(res, () => success(`Removed ${opts.lang} from the listing of app ${appId}.`));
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
