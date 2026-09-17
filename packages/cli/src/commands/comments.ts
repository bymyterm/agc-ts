import type { Command } from 'commander';
import { withPmsClient, parseData, dataHelp, parseIntFlag, requireFlag, rejectMixedData } from '../run';
import { output, printTable, printKeyValue, success } from '../output';
import { confirmAction } from '../confirm';
import type { ListReviewsQuery, ReplyToReviewBody } from '@byterm/agc-sdk';

/** Parse a date/epoch string into epoch milliseconds. */
function toEpochMs(value: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  const t = Date.parse(value);
  if (Number.isNaN(t)) throw new Error(`Invalid time value: ${value}`);
  return t;
}

/** The Comments API caps a query window at 180 days; stay just under it. */
const MAX_WINDOW_MS = 179 * 24 * 3600 * 1000;

/** Shared time-window options: --start / --end, defaulting to the last ~180 days. */
function windowQuery(opts: Record<string, any>): { beginTime: number; endTime: number } {
  const endTime = opts.end ? toEpochMs(opts.end) : Date.now();
  const beginTime = opts.start ? toEpochMs(opts.start) : endTime - MAX_WINDOW_MS;
  if (endTime - beginTime > MAX_WINDOW_MS) {
    throw new Error('The time window may span at most 180 days (Comments API limit).');
  }
  return { beginTime, endTime };
}

function addWindowOptions(cmd: Command): Command {
  return cmd
    .option('--countries <codes>', 'ISO country codes, comma-separated (one site per query)', 'CN')
    .option('--start <time>', 'start time (epoch ms or ISO date; default: 179 days before --end)')
    .option('--end <time>', 'end time (epoch ms or ISO date; default: now)');
}

/** Render epoch-ms fields as ISO strings for human output. */
function withIsoTimes(row: Record<string, unknown>): Record<string, unknown> {
  const out = { ...row };
  for (const key of ['dateline', 'replyTime'] as const) {
    if (typeof out[key] === 'number') out[key] = new Date(out[key] as number).toISOString();
  }
  return out;
}

export function registerCommentsCommands(program: Command): void {
  const comments = program
    .command('comments')
    .description('Comments — store reviews and ratings (requires API Client credentials)');

  addWindowOptions(
    comments
      .command('list <appId>')
      .description('List store reviews for an app')
      .option('--keyword <text>', 'fuzzy-match the review text')
      .option('--ratings <stars>', 'star ratings, comma-separated (e.g. "4,5")')
      .option('--versions <versions>', 'app versions, comma-separated')
      .option('--reply-states <states>', 'reply states: 0 unanswered, 1 answered, 6 user follow-up, 3 follow-up answered')
      .option('--langs <langs>', 'ISO-639-1 languages, comma-separated (e.g. "zh,en")')
      .option('--sort <n>', 'sort: 0 time desc (default), 1 score desc, 2 score asc', parseIntFlag(0, 2))
      .option('--page <n>', 'page number (default 1)', parseIntFlag(1))
      .option('--limit <n>', 'page size', parseIntFlag(1))
      .option('-d, --data <json>', dataHelp('full query') + ' (overrides the other flags)'),
  ).action(
    withPmsClient(async (client, opts, appId) => {
      rejectMixedData(opts, [
        'countries',
        'start',
        'end',
        'keyword',
        'ratings',
        'versions',
        'replyStates',
        'langs',
        'sort',
        'page',
        'limit',
      ]);
      const query = (opts.data
        ? parseData(opts.data)
        : {
            appId,
            ...windowQuery(opts),
            countries: opts.countries,
            content: opts.keyword,
            ratings: opts.ratings,
            appVersions: opts.versions,
            devReplyStates: opts.replyStates,
            langs: opts.langs,
            sort: opts.sort,
            page: opts.page,
            limit: opts.limit,
          }) as ListReviewsQuery;
      const res = await client.comments.listReviews(query);
      output(res, () => {
        printTable((res.data ?? []).map((r) => withIsoTimes(r as Record<string, unknown>)), [
          { key: 'reviewId' },
          { key: 'dateline', header: 'time' },
          { key: 'rating' },
          { key: 'appVersion', header: 'version' },
          { key: 'phoneType', header: 'device' },
          { key: 'countryCode', header: 'country' },
          { key: 'replies' },
          { key: 'content' },
        ]);
        if (res.hasNext === 1) process.stderr.write('More pages available — pass --page to continue.\n');
      });
    }),
  );

  addWindowOptions(
    comments
      .command('ratings <appId>')
      .description('List rating-only entries (star ratings without review text)')
      .option('--page <n>', 'page number (default 1)', parseIntFlag(1))
      .option('--limit <n>', 'page size', parseIntFlag(1)),
  ).action(
    withPmsClient(async (client, opts, appId) => {
      const query: ListReviewsQuery = {
        appId,
        ...windowQuery(opts),
        countries: opts.countries,
        page: opts.page,
        limit: opts.limit,
      };
      const res = await client.comments.listRatings(query);
      output(res, () => {
        if (res.score?.length) {
          printTable(res.score as Array<Record<string, unknown>>);
          process.stdout.write('\n');
        }
        printTable((res.appRatings ?? []).map((r) => withIsoTimes(r as Record<string, unknown>)), [
          { key: 'reviewId' },
          { key: 'dateline', header: 'time' },
          { key: 'rating' },
          { key: 'appVersion', header: 'version' },
          { key: 'phoneType', header: 'device' },
        ]);
        if (res.hasNext === 1) process.stderr.write('More pages available — pass --page to continue.\n');
      });
    }),
  );

  comments
    .command('detail <reviewId>')
    .description('Get a single review by ID')
    .requiredOption('--app-id <appId>', 'app ID')
    .action(
      withPmsClient(async (client, opts, reviewId) => {
        const res = await client.comments.getReview({ appId: opts.appId, reviewId });
        output(res, () => {
          printKeyValue(withIsoTimes((res.review ?? {}) as Record<string, unknown>));
          if (res.replyList?.length) {
            process.stdout.write('\nReplies:\n');
            printTable(res.replyList.map((r) => withIsoTimes(r as Record<string, unknown>)));
          }
        });
      }),
    );

  comments
    .command('reply <reviewId>')
    .description('Reply to a review (publicly visible in the store)')
    .requiredOption('--app-id <appId>', 'app ID')
    .requiredOption('--country <code>', 'ISO country code of the review')
    .requiredOption('--lang <lang>', 'reply language: zh | en | bo | ug')
    .option('--content <text>', 'reply text')
    .option('--to-reply-id <id>', 'reply to a user follow-up reply instead of the review')
    .option('-d, --data <json>', dataHelp('ReplyToReviewBody') + ' (overrides the other flags)')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withPmsClient(async (client, opts, reviewId) => {
        rejectMixedData(opts, ['appId', 'country', 'lang', 'content', 'toReplyId']);
        const body = (opts.data
          ? parseData(opts.data)
          : {
              lang: opts.lang,
              appId: opts.appId,
              reviewId,
              devReplyContent: requireFlag(opts, 'content'),
              countryCode: opts.country,
              toReplyId: opts.toReplyId,
            }) as ReplyToReviewBody;
        await confirmAction(
          `Publish a public store reply to review ${body.reviewId} (${body.lang}: "${body.devReplyContent.slice(0, 50)}${body.devReplyContent.length > 50 ? '…' : ''}")?`,
          opts.yes,
        );
        const res = await client.comments.replyToReview(body);
        output(res, () => success(`Reply published to review ${body.reviewId}.`));
      }),
    );
}
