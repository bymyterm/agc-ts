import type { Command } from 'commander';
import { readFileSync } from 'node:fs';
import { withClient, parseData, parseIntFlag } from '../run';
import { createClient, type GlobalOptions } from '../config';
import { output, printKeyValue, progress, success, setJsonMode, handleError } from '../output';
import { setMasking } from '../mask';
import { findConfigFile, loadConfigFile } from '../load-config';
import { runRelease } from '../workflows';
import type { ReleaseConfig } from '../config-schema';

export function registerReleaseCommands(program: Command): void {
  const release = program.command('release').description('Release workflows for production publishing');

  // ---- Config-driven: agc release run ------------------------------------
  release
    .command('run')
    .description('Run the release workflow from a .agc/release.{ts,mjs,js,json} config file')
    .option('--config <path>', 'path to the config file (default: .agc/release.*)')
    .option('--submit', 'force submit for review (overrides the config)')
    .option('--skip-submit', 'force NOT submitting (overrides the config)')
    .option('--release-time <t>', 'override the scheduled release time')
    .action(async (opts, command) => {
      const globals = command.optsWithGlobals() as GlobalOptions & Record<string, any>;
      setJsonMode(!!globals.json);
      setMasking(globals.mask !== false);
      try {
        const path = findConfigFile('release', opts.config);
        if (!path) {
          throw new Error('No release config found. Create .agc/release.ts (see `agc release create --help`).');
        }
        const cfg = await loadConfigFile<ReleaseConfig>(path);
        const merged: ReleaseConfig = {
          ...cfg,
          submit: opts.submit ? true : opts.skipSubmit ? false : cfg.submit,
          releaseTime: opts.releaseTime ?? cfg.releaseTime,
        };
        const client = createClient({ ...globals, site: globals.site ?? cfg.site });
        const summary = await runRelease(client, merged, progress);
        output(summary, () => {
          printKeyValue(summary as unknown as Record<string, unknown>);
          success(summary.submitted ? 'Release submitted for review.' : 'Release prepared (not submitted).');
        });
      } catch (err) {
        handleError(err);
      }
    });

  // ---- Imperative: agc release create <appId> <file> ---------------------
  release
    .command('create <appId> <file>')
    .description('Workflow: upload a package, bind it, wait for compile, and (with --submit) submit for review')
    .option('--name <fileName>', 'override the uploaded file name')
    .option('--cn-mainland <n>', 'chineseMainlandFlag (0=no, 1=yes)', parseIntFlag(0, 1))
    .option('--release-time <t>', 'scheduled release time (UTC, yyyy-MM-ddTHH:mm:ssZZ)')
    .option('--no-wait', 'do not wait for package compilation')
    .option('--poll-interval <s>', 'seconds between compile-status polls', parseIntFlag(1), 15)
    .option('--wait-timeout <s>', 'max seconds to wait for compilation', parseIntFlag(1), 600)
    .option('--initial-delay <s>', 'seconds to wait before the first compile poll', parseIntFlag(0), 0)
    .option('--notes <text>', 'set update notes (newFeatures) before submit')
    .option('--notes-file <path>', 'read update notes from a file')
    .option('--notes-lang <lang>', 'language for the update notes (default: the app’s default language)')
    .option('--submit', 'submit the app for review (otherwise stop after compile)')
    .option('-d, --data <json>', 'extra fields for the submit body as JSON')
    .action(
      withClient(async (client, opts, appId, file) => {
        const notes = opts.notesFile ? readFileSync(opts.notesFile, 'utf8').trim() : opts.notes;
        const cfg: ReleaseConfig = {
          appId,
          file,
          fileName: opts.name,
          cnMainland: opts.cnMainland as 0 | 1 | undefined,
          notes,
          notesLang: opts.notesLang,
          releaseTime: opts.releaseTime,
          submit: !!opts.submit,
          submitBody: opts.data ? parseData(opts.data) : undefined,
          compile: {
            wait: opts.wait,
            initialDelay: opts.initialDelay,
            pollInterval: opts.pollInterval,
            timeout: opts.waitTimeout,
          },
        };
        const summary = await runRelease(client, cfg, progress);
        output(summary, () => {
          printKeyValue(summary as unknown as Record<string, unknown>);
          success(
            summary.submitted
              ? 'Release submitted for review.'
              : 'Release prepared (not submitted — pass --submit to submit for review).',
          );
        });
      }),
    );
}
