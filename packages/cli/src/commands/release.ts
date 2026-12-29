import type { Command } from 'commander';
import { readFileSync } from 'node:fs';
import { withClient, parseData, parseIntFlag, dataHelp, withConfig } from '../run';
import { output, printKeyValue, progress, success } from '../output';
import { runRelease } from '../workflows';
import { registerValidateCommand } from './validate';
import type { ReleaseConfig } from '../config-schema';

export function registerReleaseCommands(program: Command): void {
  const release = program.command('release').description('Release workflows for production publishing');

  registerValidateCommand(release, 'release');

  // ---- Config-driven: agc release run ------------------------------------
  release
    .command('run')
    .description('Run the release workflow from a .agc/release.{ts,mjs,js,json} config file')
    .option('--config <path>', 'path to the config file (default: .agc/release.*)')
    .option('--submit', 'force submit for review (overrides the config)')
    .option('--skip-submit', 'force NOT submitting (overrides the config)')
    .option('--release-time <t>', 'override the scheduled release time')
    .option('--phased <description>', 'release in phases over 7 days (overrides the config)')
    .option('--no-wait', 'do not wait for package compilation (overrides the config)')
    .option('--poll-interval <s>', 'seconds between compile-status polls (overrides the config)', parseIntFlag(1))
    .option('--wait-timeout <s>', 'max seconds to wait for compilation (overrides the config)', parseIntFlag(1))
    .option('--initial-delay <s>', 'seconds before the first compile poll (overrides the config)', parseIntFlag(0))
    .action(
      withConfig(
        'release',
        (cfg: ReleaseConfig, opts) => ({
          ...cfg,
          submit: opts.submit ? true : opts.skipSubmit ? false : cfg.submit,
          releaseTime: opts.releaseTime ?? cfg.releaseTime,
          phased: opts.phased ?? cfg.phased,
          compile: {
            ...cfg.compile,
            ...(opts.wait === false ? { wait: false } : {}),
            ...(opts.pollInterval !== undefined ? { pollInterval: opts.pollInterval } : {}),
            ...(opts.waitTimeout !== undefined ? { timeout: opts.waitTimeout } : {}),
            ...(opts.initialDelay !== undefined ? { initialDelay: opts.initialDelay } : {}),
          },
        }),
        runRelease,
        (summary) => {
          printKeyValue(summary as unknown as Record<string, unknown>);
          success(summary.submitted ? 'Release submitted for review.' : 'Release prepared (not submitted).');
        },
      ),
    );

  // ---- Imperative: agc release create <appId> <file> ---------------------
  release
    .command('create <appId> <file>')
    .description('Workflow: upload a package, bind it, wait for compile, and (with --submit) submit for review')
    .option('--name <fileName>', 'override the uploaded file name')
    .option('--cn-mainland <n>', 'chineseMainlandFlag (0=no, 1=yes)', parseIntFlag(0, 1))
    .option('--release-time <t>', 'scheduled release time (UTC, yyyy-MM-ddTHH:mm:ssZZ)')
    .option('--phased <description>', 'release in phases over 7 days, with a description (max 500 characters)')
    .option('--no-wait', 'do not wait for package compilation')
    .option('--poll-interval <s>', 'seconds between compile-status polls', parseIntFlag(1), 15)
    .option('--wait-timeout <s>', 'max seconds to wait for compilation', parseIntFlag(1), 600)
    .option('--initial-delay <s>', 'seconds to wait before the first compile poll', parseIntFlag(0), 0)
    .option('--notes <text>', 'set update notes (newFeatures) before submit')
    .option('--notes-file <path>', 'read update notes from a file')
    .option('--notes-lang <lang>', 'language for the update notes (default: the app’s default language)')
    .option('--submit', 'submit the app for review (otherwise stop after compile)')
    .option('-d, --data <json>', dataHelp('extra fields for the submit body'))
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
          phased: opts.phased,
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
