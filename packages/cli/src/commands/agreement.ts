import { Option, type Command } from 'commander';
import { withClient, parseData, parseIntFlag, dataHelp, splitList } from '../run';
import { confirmAction } from '../confirm';
import { hasMaskedValues } from '../mask';
import { formatTime, note, output, printTable, success } from '../output';
import { labelState } from './publishing';

const AGREEMENT_TYPES = { privacy: 1, user: 2 } as const;
const AGREEMENT_STATUS = { draft: 1, complete: 2, deleted: 3 } as const;

/** Invert a name → code map for display. */
const labels = (codes: Record<string, number>): Record<number, string> =>
  Object.fromEntries(Object.entries(codes).map(([name, code]) => [code, name]));

/**
 * Read an agreement from `--data`. Agreements are usually edited copies of
 * `agreement list --json` output, where contact details are masked by default;
 * sending those back would publish "15••••56" as the contact number.
 */
function parseAgreement(value: string): Record<string, unknown> {
  const body = parseData(value);
  if (hasMaskedValues(JSON.stringify(body))) {
    throw new Error('--data contains masked values (••••). Export the agreement again with --no-mask.');
  }
  return body;
}

export function registerAgreementCommands(program: Command): void {
  const agreement = program
    .command('agreement')
    .description('Agreements — privacy policies and user agreements hosted by Huawei');

  agreement
    .command('list <appId>')
    .description('List privacy policies and user agreements (--json for the full text)')
    .addOption(new Option('--type <type>', 'only this type').choices(Object.keys(AGREEMENT_TYPES)))
    .addOption(new Option('--status <status>', 'only this status').choices(Object.keys(AGREEMENT_STATUS)))
    .option('--name <name>', 'filter by name (fuzzy)')
    .option('--ids <ids>', 'only these agreement ids (comma-separated)')
    .option('--from <n>', 'start position (default 1)', parseIntFlag(1))
    .option('--max <n>', 'page size (default 30, max 100)', parseIntFlag(1, 100))
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.publishing.listAgreements(appId, {
          name: opts.name ?? '',
          type: AGREEMENT_TYPES[opts.type as keyof typeof AGREEMENT_TYPES],
          status: AGREEMENT_STATUS[opts.status as keyof typeof AGREEMENT_STATUS],
          agreementIdList: splitList(opts.ids),
          fromRecCount: opts.from,
          maxReqCount: opts.max,
        });
        output(res, () => {
          const rows = (res.agreements ?? []).map((a) => {
            const infos = a.agreementInfos ?? [];
            const main = infos.find((i) => i.lang === a.defaultLang) ?? infos[0];
            return {
              id: a.id,
              name: main?.baseInfo?.name,
              type: labelState(a.type, labels(AGREEMENT_TYPES)),
              status: labelState(a.status, labels(AGREEMENT_STATUS)),
              languages: infos.map((i) => i.lang).join(', '),
              updated: formatTime(a.updateTime),
            };
          });
          printTable(rows);
          if (res.totalCount !== undefined && res.totalCount > rows.length) {
            note(`${rows.length} of ${res.totalCount} shown (use --from / --max)`);
          }
        });
      }),
    );

  agreement
    .command('create <appId>')
    .description('Create a user agreement (privacy policies can only be created on the AGC website)')
    .requiredOption('-d, --data <json>', dataHelp('user agreement'))
    .action(
      withClient(async (client, opts, appId) => {
        const body = parseAgreement(opts.data);
        if (body.type !== undefined && body.type !== AGREEMENT_TYPES.user) {
          throw new Error('Only user agreements (type 2) can be created here; create privacy policies on the AGC website.');
        }
        const res = await client.publishing.createAgreement(appId, { ...body, type: AGREEMENT_TYPES.user });
        output(res, () => success(`User agreement created${res.id ? `: ${res.id}` : ''}.`));
      }),
    );

  agreement
    .command('update <appId>')
    .description('Update a privacy policy or user agreement')
    .option('--id <id>', 'agreement id (unless --data includes "id")')
    .requiredOption('-d, --data <json>', dataHelp('agreement'))
    .action(
      withClient(async (client, opts, appId) => {
        const body = parseAgreement(opts.data);
        const id = opts.id ?? body.id;
        if (!id) throw new Error('An agreement id is required (use --id or include "id" in --data).');
        if (opts.id && body.id && opts.id !== body.id) {
          throw new Error(`--id ${opts.id} does not match the "id" in --data (${body.id}).`);
        }
        const res = await client.publishing.updateAgreement(appId, { ...body, id });
        output(res, () => {
          success(`Agreement ${id} updated.`);
          note(`A privacy policy used by a live version must then be reviewed: agc agreement submit ${appId} --id ${id}`);
        });
      }),
    );

  agreement
    .command('submit <appId>')
    .description('Submit a privacy policy for review')
    .requiredOption('--id <id>', 'privacy policy id (from `agc agreement list`)')
    .option('--require-confirm', 'ask for confirmation in a pop-up (AGC requireConfirm=1)')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        await confirmAction(`Submit privacy policy ${opts.id} of app ${appId} for review?`, opts.yes);
        const res = await client.publishing.submitAgreement(appId, {
          id: opts.id,
          requireConfirm: opts.requireConfirm ? 1 : undefined,
        });
        output(res, () => success(`Privacy policy ${opts.id} submitted.`));
      }),
    );
}
