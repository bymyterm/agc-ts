import type { Command } from 'commander';
import type {
  BatchProductsResponse,
  BatchPromotionsResponse,
  ProductGroupInfo,
  ProductGroupLevelInfo,
  ProductImportInfo,
  ProductInfo,
  ProductPromotionInfo,
} from '@byterm/agc-sdk';
import { withPmsClient as withClient, parseData, dataHelp, parseIntFlag, rejectMixedData, requireFlag } from '../run';
import { confirmAction } from '../confirm';
import { output, printKeyValue, printTable, success, note } from '../output';

/** Validate that an orderBy/filterBy flag is a JSON object string (the API takes them serialized). */
function jsonObjectFlag(value: string | undefined, flag: string): string | undefined {
  if (value === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null) throw new Error('not an object');
  } catch {
    throw new Error(`--${flag} must be a JSON object string, e.g. '{"updateTime":"desc"}' (got "${value}")`);
  }
  return value;
}

/** Human renderer for batch responses: counts plus a per-item failure table. */
function renderBatch(res: BatchProductsResponse | BatchPromotionsResponse): void {
  printKeyValue({ Succeeded: res.successNumber ?? 0, Failed: res.failedNumber ?? 0 });
  if (res.resultInfo?.length) {
    note('\nFailures:');
    printTable(res.resultInfo as Array<Record<string, unknown>>);
  }
}

/** Products payload from --data: either `{ products: [...] }` or a bare `{ requestId?, products }` body. */
function parseProducts(data: Record<string, unknown>): { products: ProductImportInfo[]; requestId?: string } {
  const products = data.products;
  if (!Array.isArray(products) || products.length === 0) {
    throw new Error('--data must contain a non-empty "products" array.');
  }
  return { products: products as ProductImportInfo[], requestId: data.requestId as string | undefined };
}

export function registerPmsCommands(program: Command): void {
  const pms = program
    .command('pms')
    .description('PMS — IAP product management (subscription groups, products, promotions)');

  // ---- Subscription groups ---------------------------------------------------

  const group = pms.command('group').description('Subscription groups');

  group
    .command('create <appId>')
    .description('Create a subscription group')
    .option('--name <name>', 'group name (≤30 chars)')
    .option('--status <status>', 'group status (default: active)')
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-d, --data <json>', dataHelp('ProductGroupInfo') + ' (overrides --name/--status)')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        rejectMixedData(opts, ['name', 'status']);
        const groupInfo = (opts.data
          ? parseData(opts.data)
          : { groupName: requireFlag(opts, 'name'), status: opts.status }) as unknown as ProductGroupInfo;
        await confirmAction(`Create subscription group "${groupInfo.groupName}" for app ${appId}?`, opts.yes);
        const res = await client.pms.createGroup({ appId, group: groupInfo, requestId: opts.requestId });
        output(res, () => {
          success(`Subscription group created.`);
          printKeyValue({ groupId: res.result ?? '—' });
        });
      }),
    );

  group
    .command('update <appId> <groupId>')
    .description('Update a subscription group (name; status cannot be changed here)')
    .option('--name <name>', 'group name (≤30 chars)')
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-d, --data <json>', dataHelp('ProductGroupInfo') + ' (overrides --name)')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, groupId) => {
        rejectMixedData(opts, ['name']);
        const groupInfo = (opts.data
          ? { ...parseData(opts.data), groupId }
          : { groupId, groupName: requireFlag(opts, 'name') }) as unknown as ProductGroupInfo;
        await confirmAction(`Update subscription group ${groupId} of app ${appId}?`, opts.yes);
        const res = await client.pms.updateGroup({ appId, group: groupInfo, requestId: opts.requestId });
        output(res, () => success(`Subscription group ${groupId} updated.`));
      }),
    );

  group
    .command('list <appId>')
    .description('List subscription groups')
    .option('--page <n>', 'page number (default 1)', parseIntFlag(1))
    .option('--size <n>', 'page size (default 20, max 300)', parseIntFlag(1, 300))
    .option('--order-by <json>', 'sort, e.g. \'{"name":"desc","createTime":"asc"}\'')
    .option('--request-id <id>', 'override the auto-generated requestId')
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.pms.listGroups({
          appId,
          pageNum: opts.page,
          pageSize: opts.size,
          orderBy: jsonObjectFlag(opts.orderBy, 'order-by'),
          requestId: opts.requestId,
        });
        output(res, () => {
          note(`Total: ${res.totalNumber ?? 0}`);
          printTable((res.simpleGroups ?? []) as Array<Record<string, unknown>>, [
            { key: 'groupId' },
            { key: 'groupName' },
            { key: 'totalProductNumber', header: 'products' },
            { key: 'effectiveProductNumber', header: 'effective' },
          ]);
        });
      }),
    );

  group
    .command('level <appId> <groupId>')
    .description('Update subscription group levels (upgrade/downgrade ranking)')
    .requiredOption('-d, --data <json>', dataHelp('{"productGroupInfoList":[{"productId":"…","subLevel":1}]}'))
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, groupId) => {
        const data = parseData(opts.data);
        const list = data.productGroupInfoList;
        if (!Array.isArray(list) || list.length === 0) {
          throw new Error('--data must contain a non-empty "productGroupInfoList" array.');
        }
        await confirmAction(`Update levels of subscription group ${groupId} (app ${appId})?`, opts.yes);
        const res = await client.pms.updateGroupLevel({
          appId,
          groupId,
          productGroupInfoList: list as ProductGroupLevelInfo[],
          requestId: opts.requestId ?? (data.requestId as string | undefined),
        });
        output(res, () => success(`Levels of subscription group ${groupId} updated.`));
      }),
    );

  // ---- Products ----------------------------------------------------------------

  const product = pms.command('product').description('IAP products');

  product
    .command('create <appId>')
    .description('Create one product (ProductInfo from --data; must be reviewed before it takes effect)')
    .requiredOption('-d, --data <json>', dataHelp('ProductInfo'))
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        const data = parseData(opts.data);
        const productInfo = { appId, ...data } as unknown as ProductInfo;
        await confirmAction(`Create product "${productInfo.productNo}" for app ${appId}?`, opts.yes);
        const res = await client.pms.createProduct({
          appId,
          product: productInfo,
          requestId: opts.requestId ?? (data.requestId as string | undefined),
        });
        output(res, () => success(`Product ${productInfo.productNo} created (submit it for review to take effect).`));
      }),
    );

  product
    .command('batch-create <appId>')
    .description('Batch-create products (--data: {"products": [ProductImportInfo, …]})')
    .requiredOption('-d, --data <json>', dataHelp('{"products": […]}'))
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        const { products, requestId } = parseProducts(parseData(opts.data));
        await confirmAction(`Batch-create ${products.length} product(s) for app ${appId}?`, opts.yes);
        const res = await client.pms.batchCreateProducts({
          appId,
          products,
          requestId: opts.requestId ?? requestId,
        });
        output(res, () => renderBatch(res));
      }),
    );

  product
    .command('get <appId>')
    .description('Query one product\'s details (--product-no or --product-id)')
    .option('--product-no <no>', 'developer-defined product number')
    .option('--product-id <id>', 'system-generated product id')
    .option('--country <cc>', 'convert prices to this country, e.g. CN')
    .action(
      withClient(async (client, opts, appId) => {
        if (!opts.productNo && !opts.productId) {
          throw new Error('Missing required option --product-no or --product-id.');
        }
        const res = await client.pms.getProduct({
          appId,
          productNo: opts.productNo,
          productId: opts.productId,
          country: opts.country,
        });
        output(res, () => {
          if (res.product) printKeyValue(res.product as Record<string, unknown>);
          else note('(no product returned)');
        });
      }),
    );

  product
    .command('list <appId>')
    .description('Query products by conditions')
    .requiredOption('--country <cc>', 'convert prices to this country, e.g. CN')
    .option('--product-no <nos>', 'product numbers, comma-separated')
    .option('--name <name>', 'fuzzy product-name keyword')
    .option('--purchase-type <types>', 'comma-separated: consumable,auto_subscription,non_consumable,non_renewing_subscription')
    .option('--status <states>', 'comma-separated: active,inactive,delete,drafts,toBeSubmitted,underReview,rejected')
    .option('--order-by <json>', 'sort, e.g. \'{"price":"asc","updateTime":"desc"}\'')
    .option('--begin-time <ts>', 'updated-after, yyyy-MM-dd HH:mm:ss')
    .option('--end-time <ts>', 'updated-before, yyyy-MM-dd HH:mm:ss')
    .option('--group-id <id>', 'restrict to one subscription group')
    .option('--page <n>', 'page number (default 1)', parseIntFlag(1))
    .option('--size <n>', 'page size (default 20, max 300)', parseIntFlag(1, 300))
    .option('--request-id <id>', 'override the auto-generated requestId')
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.pms.queryProducts({
          appId,
          country: opts.country,
          productNo: opts.productNo,
          productName: opts.name,
          purchaseType: opts.purchaseType,
          status: opts.status,
          orderBy: jsonObjectFlag(opts.orderBy, 'order-by'),
          beginTime: opts.beginTime,
          endTime: opts.endTime,
          groupId: opts.groupId,
          pageNum: opts.page,
          pageSize: opts.size,
          requestId: opts.requestId,
        });
        output(res, () => {
          note(`Total: ${res.totalNumber ?? 0}`);
          printTable((res.products ?? []) as Array<Record<string, unknown>>, [
            { key: 'productNo' },
            { key: 'productName' },
            { key: 'purchaseType' },
            { key: 'status' },
            { key: 'price' },
            { key: 'currency' },
            { key: 'updateTime' },
          ]);
        });
      }),
    );

  product
    .command('update <appId>')
    .description('Update one product (ProductInfo from --data; productNo/purchaseType are immutable)')
    .requiredOption('-d, --data <json>', dataHelp('ProductInfo'))
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        const data = parseData(opts.data);
        const productInfo = { appId, ...data } as unknown as ProductInfo;
        await confirmAction(`Update product "${productInfo.productNo}" of app ${appId}?`, opts.yes);
        const res = await client.pms.updateProduct({
          appId,
          product: productInfo,
          requestId: opts.requestId ?? (data.requestId as string | undefined),
        });
        output(res, () => success(`Product ${productInfo.productNo} updated.`));
      }),
    );

  product
    .command('batch-update <appId>')
    .description('Batch-update products (--data: {"products": [ProductImportInfo, …]})')
    .requiredOption('-d, --data <json>', dataHelp('{"products": […]}'))
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        const { products, requestId } = parseProducts(parseData(opts.data));
        await confirmAction(`Batch-update ${products.length} product(s) of app ${appId}?`, opts.yes);
        const res = await client.pms.batchUpdateProducts({
          appId,
          products,
          requestId: opts.requestId ?? requestId,
        });
        output(res, () => renderBatch(res));
      }),
    );

  product
    .command('activate <appId> <productNos...>')
    .description('Batch-activate products (only inactive ones can be activated)')
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, productNos) => {
        const nos = (productNos as unknown as string[]).flatMap((s) => s.split(',').map((x) => x.trim())).filter(Boolean);
        await confirmAction(`Activate ${nos.length} product(s) of app ${appId}?`, opts.yes);
        const res = await client.pms.activateProducts({ appId, products: nos, requestId: opts.requestId });
        output(res, () => renderBatch(res));
      }),
    );

  product
    .command('deactivate <appId> <productNos...>')
    .description('Batch-deactivate products (only active ones can be deactivated)')
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, productNos) => {
        const nos = (productNos as unknown as string[]).flatMap((s) => s.split(',').map((x) => x.trim())).filter(Boolean);
        await confirmAction(`Deactivate ${nos.length} product(s) of app ${appId}? They go off sale.`, opts.yes);
        const res = await client.pms.deactivateProducts({ appId, products: nos, requestId: opts.requestId });
        output(res, () => renderBatch(res));
      }),
    );

  product
    .command('check <appId>')
    .description('Check whether the app has any active (online) product')
    .action(
      withClient(async (client, _opts, appId) => {
        const res = await client.pms.isProductActive({ appId });
        output(res, () => {
          const active = res.checkInfos?.some((c) => c.checkItem === '201' && c.checkResult === '1');
          printKeyValue({ 'Has active products': active === undefined ? '—' : active ? 'yes' : 'no' });
        });
      }),
    );

  product
    .command('review <appId> <productIds...>')
    .description('Submit products for review (system-generated product IDs, max 20 per call)')
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, productIds) => {
        const ids = (productIds as unknown as string[]).flatMap((s) => s.split(',').map((x) => x.trim())).filter(Boolean);
        if (ids.length > 20) throw new Error(`At most 20 product IDs per review submission (got ${ids.length}).`);
        await confirmAction(`Submit ${ids.length} product(s) of app ${appId} for review?`, opts.yes);
        const res = await client.pms.reviewProduct({ appId, productIdList: ids, requestId: opts.requestId });
        output(res, () => success(`Submitted ${ids.length} product(s) for review.`));
      }),
    );

  // ---- Promotions --------------------------------------------------------------

  const promotion = pms.command('promotion').description('Promotions (free trials, introductory prices, …)');

  promotion
    .command('create <appId>')
    .description('Create a promotion (ProductPromotionInfo from --data)')
    .requiredOption('-d, --data <json>', dataHelp('ProductPromotionInfo'))
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        const data = parseData(opts.data);
        await confirmAction(`Create promotion "${data.promotionTitle ?? ''}" for app ${appId}?`, opts.yes);
        const res = await client.pms.createPromotion({
          appId,
          promotion: data as unknown as ProductPromotionInfo,
          requestId: opts.requestId ?? (data.requestId as string | undefined),
        });
        output(res, () => {
          success('Promotion created.');
          printKeyValue({ promotionId: res.promotionId ?? '—' });
        });
      }),
    );

  promotion
    .command('update <appId>')
    .description('Update a promotion (running promotions: only endDate/status can change)')
    .requiredOption('-d, --data <json>', dataHelp('ProductPromotionInfo (promotionId required)'))
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId) => {
        const data = parseData(opts.data);
        if (!data.promotionId) throw new Error('--data must contain "promotionId".');
        await confirmAction(`Update promotion ${data.promotionId} of app ${appId}?`, opts.yes);
        const res = await client.pms.updatePromotion({
          appId,
          promotion: data as unknown as ProductPromotionInfo,
          requestId: opts.requestId ?? (data.requestId as string | undefined),
        });
        output(res, () => success(`Promotion ${data.promotionId} updated.`));
      }),
    );

  promotion
    .command('get <appId> <promotionId>')
    .description('Query one promotion\'s details')
    .action(
      withClient(async (client, _opts, appId, promotionId) => {
        const res = await client.pms.getPromotion({ appId, promotionId });
        output(res, () => {
          if (res.promotion) printKeyValue(res.promotion as Record<string, unknown>);
          else note('(no promotion returned)');
        });
      }),
    );

  promotion
    .command('list <appId>')
    .description('Query promotions by conditions')
    .option('--product-no <no>', 'restrict to one product')
    .option('--strategy <strategy>', 'trial | introductory | pay-up-front | single-promotion')
    .option('--promotion-type <n>', '0=new-user (default), 1=custom audience, 4=win-back', parseIntFlag(0, 4))
    .option('--offer-id <id>', 'custom-audience offer id')
    .option('--order-by <json>', 'sort, e.g. \'{"createTime":"asc","updateTime":"desc"}\'')
    .option('--filter-by <json>', 'filter, e.g. \'{"status":["0","1"]}\'')
    .option('--page <n>', 'page number (default 1)', parseIntFlag(1))
    .option('--size <n>', 'page size (default 20, max 300)', parseIntFlag(1, 300))
    .option('--request-id <id>', 'override the auto-generated requestId')
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.pms.queryPromotions({
          appId,
          productNo: opts.productNo,
          strategy: opts.strategy,
          promotionType: opts.promotionType,
          offerId: opts.offerId,
          orderBy: jsonObjectFlag(opts.orderBy, 'order-by'),
          filterBy: jsonObjectFlag(opts.filterBy, 'filter-by'),
          pageNum: opts.page,
          pageSize: opts.size,
          requestId: opts.requestId,
        });
        output(res, () => {
          note(`Total: ${res.totalNumber ?? 0}`);
          printTable((res.productPromotions ?? []) as Array<Record<string, unknown>>, [
            { key: 'promotionId' },
            { key: 'promotionTitle' },
            { key: 'strategy' },
            { key: 'promotionStatus' },
            { key: 'status' },
            { key: 'startDate' },
            { key: 'endDate' },
          ]);
        });
      }),
    );

  promotion
    .command('activate <appId> <promotionIds...>')
    .description('Batch-bring promotions online (max 100 ids)')
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, promotionIds) => {
        const ids = (promotionIds as unknown as string[]).flatMap((s) => s.split(',').map((x) => x.trim())).filter(Boolean);
        if (ids.length > 100) throw new Error(`At most 100 promotion IDs per call (got ${ids.length}).`);
        await confirmAction(`Bring ${ids.length} promotion(s) of app ${appId} online?`, opts.yes);
        const res = await client.pms.activatePromotions({ appId, promotions: ids, requestId: opts.requestId });
        output(res, () => renderBatch(res));
      }),
    );

  promotion
    .command('deactivate <appId> <promotionIds...>')
    .description('Batch-take promotions offline (max 100 ids)')
    .option('--immediate-end', 'end the promotions immediately (rewrites endDate)')
    .option('--request-id <id>', 'override the auto-generated requestId')
    .option('-y, --yes', 'skip the confirmation prompt')
    .action(
      withClient(async (client, opts, appId, promotionIds) => {
        const ids = (promotionIds as unknown as string[]).flatMap((s) => s.split(',').map((x) => x.trim())).filter(Boolean);
        if (ids.length > 100) throw new Error(`At most 100 promotion IDs per call (got ${ids.length}).`);
        await confirmAction(`Take ${ids.length} promotion(s) of app ${appId} offline?`, opts.yes);
        const res = await client.pms.deactivatePromotions({
          appId,
          promotions: ids,
          immediateEnd: opts.immediateEnd ? '1' : undefined,
          requestId: opts.requestId,
        });
        output(res, () => renderBatch(res));
      }),
    );

  // ---- Misc --------------------------------------------------------------------

  pms
    .command('app-types <appId>')
    .description('Query which product types the associated app already has')
    .requiredOption(
      '--purchase-type <types>',
      'comma-separated: consumable,auto_subscription,non_consumable,non_renewing_subscription',
    )
    .action(
      withClient(async (client, opts, appId) => {
        const res = await client.pms.getAppProductTypes({ appId, purchaseType: opts.purchaseType });
        output(res, () => printKeyValue(res as Record<string, unknown>));
      }),
    );
}
