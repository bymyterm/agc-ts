import type { Command } from 'commander';
import { withClient, withPmsClient, parseData, dataHelp, toEpochMs } from '../run';
import { output, printKeyValue } from '../output';
import type { MetricParams, QueryParams } from '@byterm/agc-sdk';

export function registerReportsCommands(program: Command): void {
  const report = program.command('report').description('Reports — quality metrics and analytics exports');

  const metric = (name: 'crash' | 'freeze') =>
    report
      .command(`${name} <appId>`)
      .description(
        `Get ${name === 'crash' ? 'Crash' : 'AppFreeze'} metrics for an app (requires API Client credentials)`,
      )
      .requiredOption('--package-name <name>', 'app package name (mandatory APM request header)')
      .requiredOption('--start <time>', 'start time (epoch ms or ISO date)')
      .requiredOption('--end <time>', 'end time (epoch ms or ISO date)')
      .option('-d, --data <json>', dataHelp('extra body, e.g. {"filters":{"appVersions":["1.0.0"]}}'))
      .action(
        withPmsClient(async (client, opts, appId) => {
          const params: MetricParams = {
            appId,
            packageName: opts.packageName,
            startTime: toEpochMs(opts.start),
            endTime: toEpochMs(opts.end),
            ...parseData(opts.data),
          };
          const res =
            name === 'crash' ? await client.reports.getCrashMetric(params) : await client.reports.getAppFreezeMetric(params);
          output(res, () => printKeyValue(res as Record<string, unknown>));
        }),
      );

  metric('crash');
  metric('freeze');

  report
    .command('analytics <appId>')
    .description('Get analytics report metric data (body from --data)')
    .requiredOption('-d, --data <json>', dataHelp('report request'))
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.reports.getAnalyticsReport(appId, parseData(opts.data));
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );

  report
    .command('export <kind> <appId>')
    .description('Get an analytics export file URL: user | download | install-failed | distribute | voc')
    .requiredOption('-d, --data <json>', dataHelp('query params, e.g. {"startTime":"20260101","endTime":"20260108","language":"en-US"}'))
    .action(
      withClient(async (client, opts, kind, appId) => {
        const query = parseData(opts.data) as QueryParams;
        const map = {
          user: () => client.reports.getUserAnalysisExport(appId, query),
          download: () => client.reports.getAppDownloadExport(appId, query),
          'install-failed': () => client.reports.getInstallFailedExport(appId, query),
          distribute: () => client.reports.getDistributeExport(appId, query),
          voc: () => client.reports.getVocReport(appId, query),
        } as const;
        const fn = map[kind as keyof typeof map];
        if (!fn) throw new Error(`Unknown export kind "${kind}". Use: ${Object.keys(map).join(' | ')}`);
        const res = await fn();
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );
}
