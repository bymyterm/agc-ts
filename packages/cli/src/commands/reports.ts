import type { Command } from 'commander';
import { withClient, parseData, dataHelp } from '../run';
import { output, printKeyValue } from '../output';
import type { MetricQuery } from '@byterm/agc-sdk';

/** Parse a date/epoch string into epoch milliseconds. */
function toEpochMs(value: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  const t = Date.parse(value);
  if (Number.isNaN(t)) throw new Error(`Invalid time value: ${value}`);
  return t;
}

export function registerReportsCommands(program: Command): void {
  const report = program.command('report').description('Reports — quality metrics and analytics exports');

  const metric = (name: 'crash' | 'freeze') =>
    report
      .command(`${name} <appId>`)
      .description(`Get ${name === 'crash' ? 'Crash' : 'AppFreeze'} metrics for an app`)
      .requiredOption('--start <time>', 'start time (epoch ms or ISO date)')
      .requiredOption('--end <time>', 'end time (epoch ms or ISO date)')
      .option('--start-version <v>', 'start app version')
      .option('--end-version <v>', 'end app version')
      .option('-d, --data <json>', dataHelp('extra body (filters, etc.)'))
      .action(
        withClient(async (client, opts, appId) => {
          const query: MetricQuery = {
            startTime: toEpochMs(opts.start),
            endTime: toEpochMs(opts.end),
            startVersion: opts.startVersion,
            endVersion: opts.endVersion,
            ...parseData(opts.data),
          };
          const res =
            name === 'crash'
              ? await client.reports.getCrashMetric(appId, query)
              : await client.reports.getAppFreezeMetric(appId, query);
          output(res, () => printKeyValue(res as Record<string, unknown>));
        }),
      );

  metric('crash');
  metric('freeze');

  report
    .command('analytics')
    .description('Get analytics report metric data (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('report request'))
    .action(
      withClient(async (client, opts) => {
        const res = await client.reports.getAnalyticsReport(parseData(opts.data));
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  report
    .command('export <kind>')
    .description('Get an analytics export file URL: user | download | install-failed | distribute | voc')
    .requiredOption('-d, --data <json>', dataHelp('query params (appId, time range, etc.)'))
    .action(
      withClient(async (client, opts, kind) => {
        const query = parseData(opts.data) as Record<string, string | number>;
        const map = {
          user: () => client.reports.getUserAnalysisExport(query),
          download: () => client.reports.getAppDownloadExport(query),
          'install-failed': () => client.reports.getInstallFailedExport(query),
          distribute: () => client.reports.getDistributeExport(query),
          voc: () => client.reports.getVocReport(query),
        } as const;
        const fn = map[kind as keyof typeof map];
        if (!fn) throw new Error(`Unknown export kind "${kind}". Use: ${Object.keys(map).join(' | ')}`);
        const res = await fn();
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );
}
