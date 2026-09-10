import { randomUUID } from 'node:crypto';
import { BaseResource } from './base';
import { AgcApiError } from '../errors';
import type { ApiClientAuth } from '../auth/apiClient';
import type { AgcResponse } from '../types';
import type { HttpClient, RequestOptions } from '../http';

/**
 * Product Management System (PMS) API — manage IAP products for HarmonyOS
 * apps: subscription groups, products (consumables / auto-renewing
 * subscriptions / …) and promotions (free trials, introductory prices, …).
 *
 * All endpoints live under
 * `https://connect-api.cloud.huawei.com/api/pms/product-price-service/v2/manage`.
 *
 * Auth notes:
 * - PMS requires **API Client** auth (OAuth2 `client_credentials`): the
 *   exchanged `access_token` rides `Authorization: Bearer`, `client_id` is
 *   sent as its own header, and `appId` is mandatory on every call. The API
 *   Client must be team-level (project = N/A) with an administrator role —
 *   a project-scoped client gets 403 on every call.
 * - PMS rejects Service Account JWTs (401 `client token auth failed`).
 *   When no {@link ApiClientAuth} is configured, requests fall back to the
 *   Service Account auth of the shared {@link HttpClient} and will fail.
 * - Caller role must be one of: account holder, administrator, APP
 *   administrator, or operations (运营).
 * - Responses use the PMS envelope `{ error: { errorCode, errorMsg }, ... }`
 *   instead of the Connect `ret` envelope; a non-zero `errorCode` (including
 *   `-2` "partial success" on batch calls — the per-item details stay
 *   attached on `AgcApiError.response`) throws {@link AgcApiError}.
 * - Every request body carries a `requestId` (unique per request, ≤64 chars);
 *   one is generated automatically unless the caller supplies their own.
 */
export class PmsResource extends BaseResource {
  constructor(http: HttpClient, private readonly apiClientAuth?: ApiClientAuth) {
    super(http);
  }
  // ---- Subscription groups -------------------------------------------------

  /** POST /pms/product-price-service/v2/manage/product/group — create a subscription group. */
  createGroup(params: { appId: string; group: ProductGroupInfo; requestId?: string }): Promise<CreateGroupResponse> {
    return this.call<CreateGroupResponse>('POST', GROUP_PATH, params.appId, {
      body: { requestId: requestId(params), resource: params.group },
    });
  }

  /** PUT /pms/product-price-service/v2/manage/product/group — update a subscription group. */
  updateGroup(params: { appId: string; group: ProductGroupInfo; requestId?: string }): Promise<PmsResponse> {
    return this.call<PmsResponse>('PUT', GROUP_PATH, params.appId, {
      body: { requestId: requestId(params), resource: params.group },
    });
  }

  /** POST /pms/product-price-service/v2/manage/product/group/list — list subscription groups. */
  listGroups(params: {
    appId: string;
    pageNum?: number;
    pageSize?: number;
    /** JSON object string, e.g. `{"name":"desc","createTime":"asc"}`. */
    orderBy?: string;
    requestId?: string;
  }): Promise<GroupListResponse> {
    const { appId, requestId: rid, ...rest } = params;
    return this.call<GroupListResponse>('POST', `${GROUP_PATH}/list`, appId, {
      body: { requestId: requestId(params), ...rest },
    });
  }

  /** PUT /pms/product-price-service/v2/manage/product/group/level — update subscription group levels. */
  updateGroupLevel(params: {
    appId: string;
    groupId: string;
    productGroupInfoList: ProductGroupLevelInfo[];
    requestId?: string;
  }): Promise<PmsResponse> {
    const { appId, requestId: rid, ...rest } = params;
    return this.call<PmsResponse>('PUT', `${GROUP_PATH}/level`, appId, {
      body: { requestId: requestId(params), ...rest },
    });
  }

  // ---- Products --------------------------------------------------------------

  /** POST /pms/product-price-service/v2/manage/product — create one product. */
  createProduct(params: { appId: string; product: ProductInfo; requestId?: string }): Promise<PmsResponse> {
    return this.call<PmsResponse>('POST', PRODUCT_PATH, params.appId, {
      body: { requestId: requestId(params), product: params.product },
    });
  }

  /** POST /pms/product-price-service/v2/manage/product/batchImportProducts — batch-create products. */
  batchCreateProducts(params: {
    appId: string;
    products: ProductImportInfo[];
    requestId?: string;
  }): Promise<BatchProductsResponse> {
    return this.call<BatchProductsResponse>('POST', `${PRODUCT_PATH}/batchImportProducts`, params.appId, {
      body: { requestId: requestId(params), products: params.products },
    });
  }

  /** GET /pms/product-price-service/v2/manage/product — query one product's details. */
  getProduct(params: {
    appId: string;
    /** At least one of `productNo` / `productId` is required. */
    productNo?: string;
    productId?: string;
    /** Convert prices to this country's price for display, e.g. `CN`. */
    country?: string;
  }): Promise<ProductResponse> {
    const { appId, ...query } = params;
    return this.call<ProductResponse>('GET', PRODUCT_PATH, appId, { query: { ...query } });
  }

  /** POST /pms/product-price-service/v2/manage/product/list — query products by conditions. */
  queryProducts(params: {
    appId: string;
    /** Convert prices to this country's price for display (mandatory), e.g. `CN`. */
    country: string;
    /** Comma-separated product numbers; omit to query all products of the app. */
    productNo?: string;
    /** Fuzzy product-name keyword (no `|` characters). */
    productName?: string;
    /** Comma-separated purchase types. */
    purchaseType?: string;
    /** Comma-separated statuses: active,inactive,delete,drafts,toBeSubmitted,underReview,rejected. */
    status?: string;
    /** JSON object string, e.g. `{"price":"asc","updateTime":"desc"}`. */
    orderBy?: string;
    /** Update-time range start, `yyyy-MM-dd HH:mm:ss`. */
    beginTime?: string;
    /** Update-time range end, `yyyy-MM-dd HH:mm:ss`. */
    endTime?: string;
    pageNum?: number;
    /** Default 20, max 300. */
    pageSize?: number;
    /** Restrict to one subscription group. */
    groupId?: string;
    requestId?: string;
  }): Promise<ProductListResponse> {
    const { appId, requestId: rid, ...rest } = params;
    return this.call<ProductListResponse>('POST', `${PRODUCT_PATH}/list`, appId, {
      body: { requestId: requestId(params), ...rest },
    });
  }

  /** PUT /pms/product-price-service/v2/manage/product — update one product. */
  updateProduct(params: { appId: string; product: ProductInfo; requestId?: string }): Promise<PmsResponse> {
    return this.call<PmsResponse>('PUT', PRODUCT_PATH, params.appId, {
      body: { requestId: requestId(params), resource: params.product },
    });
  }

  /** PUT /pms/product-price-service/v2/manage/product/batchImportProducts — batch-update products. */
  batchUpdateProducts(params: {
    appId: string;
    products: ProductImportInfo[];
    requestId?: string;
  }): Promise<BatchProductsResponse> {
    return this.call<BatchProductsResponse>('PUT', `${PRODUCT_PATH}/batchImportProducts`, params.appId, {
      body: { requestId: requestId(params), products: params.products },
    });
  }

  /** PUT /pms/product-price-service/v2/manage/product/batchActive — activate (only inactive products). */
  activateProducts(params: {
    appId: string;
    /** Product numbers (productNo). */
    products: string[];
    requestId?: string;
  }): Promise<BatchProductsResponse> {
    return this.call<BatchProductsResponse>('PUT', `${PRODUCT_PATH}/batchActive`, params.appId, {
      body: { requestId: requestId(params), products: params.products },
    });
  }

  /** PUT /pms/product-price-service/v2/manage/product/batchDeactive — deactivate (only active products). */
  deactivateProducts(params: {
    appId: string;
    /** Product numbers (productNo). */
    products: string[];
    requestId?: string;
  }): Promise<BatchProductsResponse> {
    return this.call<BatchProductsResponse>('PUT', `${PRODUCT_PATH}/batchDeactive`, params.appId, {
      body: { requestId: requestId(params), products: params.products },
    });
  }

  /** GET /pms/product-price-service/v2/manage/product/check — does the app have any active product? */
  isProductActive(params: { appId: string }): Promise<ProductCheckResponse> {
    return this.call<ProductCheckResponse>('GET', `${PRODUCT_PATH}/check`, params.appId);
  }

  /**
   * POST /pms/product-price-service/v2/manage/product/review — submit products
   * for review (HarmonyOS NEXT only; max 20 system-generated product IDs per call).
   */
  reviewProduct(params: {
    appId: string;
    /** System-generated product IDs (`id` from the product detail), max 20. */
    productIdList: string[];
    requestId?: string;
  }): Promise<PmsResponse> {
    return this.call<PmsResponse>('POST', `${PRODUCT_PATH}/review`, params.appId, {
      body: { requestId: requestId(params), productIdList: params.productIdList },
    });
  }

  // ---- Promotions ------------------------------------------------------------

  /** POST /pms/product-price-service/v2/manage/product/promotion — create a promotion. */
  createPromotion(params: {
    appId: string;
    promotion: ProductPromotionInfo;
    requestId?: string;
  }): Promise<CreatePromotionResponse> {
    return this.call<CreatePromotionResponse>('POST', PROMOTION_PATH, params.appId, {
      body: { requestId: requestId(params), resource: params.promotion },
    });
  }

  /** PUT /pms/product-price-service/v2/manage/product/promotion — update a promotion. */
  updatePromotion(params: {
    appId: string;
    promotion: ProductPromotionInfo;
    requestId?: string;
  }): Promise<PmsResponse> {
    return this.call<PmsResponse>('PUT', PROMOTION_PATH, params.appId, {
      body: { requestId: requestId(params), resource: params.promotion },
    });
  }

  /** GET /pms/product-price-service/v2/manage/product/promotion — query one promotion's details. */
  getPromotion(params: { appId: string; promotionId: string }): Promise<PromotionResponse> {
    return this.call<PromotionResponse>('GET', PROMOTION_PATH, params.appId, {
      query: { promotionId: params.promotionId },
    });
  }

  /** POST /pms/product-price-service/v2/manage/product/promotion/list — query promotions by conditions. */
  queryPromotions(params: {
    appId: string;
    /** Restrict to one product's promotions. */
    productNo?: string;
    /** Reserved by AGC, currently unused. */
    promotionId?: string;
    strategy?: PromotionStrategy | string;
    pageNum?: number;
    /** Default 20, max 300. */
    pageSize?: number;
    /** JSON object string, e.g. `{"createTime":"asc","updateTime":"desc"}`. */
    orderBy?: string;
    /**
     * JSON object string, e.g. `{"status":["0","1"],"startDate":{"1621843475000":"1631435475000"}}`.
     * Keys: `status` (0 running / 1 not started / 2 ended), `startDate`, `endDate`, `date`.
     */
    filterBy?: string;
    /** 0 = new-user (default), 1 = custom audience, 4 = win-back. */
    promotionType?: number;
    /** Only for custom-audience promotions; unique per product, `[0-9a-zA-Z]` ≤64. */
    offerId?: string;
    requestId?: string;
  }): Promise<PromotionListResponse> {
    const { appId, requestId: rid, ...rest } = params;
    return this.call<PromotionListResponse>('POST', `${PROMOTION_PATH}/list`, appId, {
      body: { requestId: requestId(params), ...rest },
    });
  }

  /** PUT /pms/product-price-service/v2/manage/product/promotion/batchActive — bring promotions online (≤100 ids). */
  activatePromotions(params: {
    appId: string;
    /** Promotion IDs (≤32 chars each, ≤100 per call). */
    promotions: string[];
    requestId?: string;
  }): Promise<BatchPromotionsResponse> {
    return this.call<BatchPromotionsResponse>('PUT', `${PROMOTION_PATH}/batchActive`, params.appId, {
      body: { requestId: requestId(params), promotions: params.promotions },
    });
  }

  /** PUT /pms/product-price-service/v2/manage/product/promotion/batchDeactive — take promotions offline (≤100 ids). */
  deactivatePromotions(params: {
    appId: string;
    /** Promotion IDs (≤32 chars each, ≤100 per call). */
    promotions: string[];
    /** `"1"` ends the promotions immediately (rewrites endDate); omit/other values keep endDate. */
    immediateEnd?: string;
    requestId?: string;
  }): Promise<BatchPromotionsResponse> {
    const { appId, requestId: rid, ...rest } = params;
    return this.call<BatchPromotionsResponse>('PUT', `${PROMOTION_PATH}/batchDeactive`, appId, {
      body: { requestId: requestId(params), ...rest },
    });
  }

  // ---- Misc ------------------------------------------------------------------

  /**
   * GET /pms/product-price-service/v2/manage/application/basic — query which
   * product types the associated app already has (and whether it is linked).
   * Unlike the other PMS endpoints the response is a bare object without the
   * `error` envelope.
   */
  getAppProductTypes(params: {
    appId: string;
    /** Comma-separated purchase types to check. */
    purchaseType: string;
  }): Promise<AppProductTypesResponse> {
    return this.call<AppProductTypesResponse>('GET', '/pms/product-price-service/v2/manage/application/basic', params.appId, {
      query: { purchaseType: params.purchaseType, appId: params.appId },
    });
  }

  /**
   * Shared request helper: injects the PMS auth headers and checks the `error`
   * envelope. With an {@link ApiClientAuth} configured, `Authorization` is the
   * exchanged access token and `client_id` the API Client's id; otherwise it
   * falls back to the Service Account defaults of the shared HttpClient
   * (which PMS rejects — configure `apiClient` credentials).
   */
  private async call<T extends PmsResponse>(
    method: string,
    path: string,
    appId: string,
    options: RequestOptions = {},
  ): Promise<T> {
    const headers: Record<string, string> = { appId, ...options.headers };
    if (this.apiClientAuth) {
      headers.client_id = this.apiClientAuth.clientId;
      headers.Authorization = `Bearer ${await this.apiClientAuth.getToken()}`;
    } else if (this.http.clientId) {
      headers.client_id = this.http.clientId;
    }
    const res = await this.http.request<T>(method, path, { ...options, headers });
    assertPmsError(res, method, path);
    return res;
  }
}

const PRODUCT_PATH = '/pms/product-price-service/v2/manage/product';
const GROUP_PATH = `${PRODUCT_PATH}/group`;
const PROMOTION_PATH = `${PRODUCT_PATH}/promotion`;

/** Caller-supplied requestId wins; otherwise mint one (UUID hex is 32 chars, within the 64-char cap). */
function requestId(params: { requestId?: string }): string {
  return params.requestId ?? randomUUID().replace(/-/g, '');
}

/**
 * Throw an {@link AgcApiError} when the PMS `error` envelope carries a
 * non-zero `errorCode`. A missing `error` object (e.g. the application/basic
 * endpoint) is treated as success.
 */
export function assertPmsError(data: PmsResponse, method: string, path: string): void {
  const error = data.error;
  if (error && typeof error.errorCode === 'number' && error.errorCode !== 0) {
    throw new AgcApiError(
      `PMS API error ${error.errorCode}: ${error.errorMsg ?? 'unknown error'} (${method} ${path})`,
      error.errorCode,
      method,
      path,
      data,
    );
  }
}

// ---- Request models ---------------------------------------------------------

export type PurchaseType =
  | 'consumable'
  | 'auto_subscription'
  | 'non_consumable'
  | 'non_renewing_subscription';

export type PromotionStrategy = 'trial' | 'introductory' | 'pay-up-front' | 'single-promotion';

/** ProductGroupInfo — subscription group (create omits `groupId`, update requires it). */
export interface ProductGroupInfo {
  /** Group ID, system-generated. Required on update, omit on create. */
  groupId?: string;
  /** Group name, ≤30 chars. */
  groupName: string;
  /** Group status (the update endpoint cannot change it): `active`. */
  status?: string;
  [key: string]: unknown;
}

/** ProductGroupLevelInfo — one product's level inside a subscription group. */
export interface ProductGroupLevelInfo {
  /** System-generated product ID. */
  productId: string;
  /** Subscription level — monotonically increasing from 1. */
  subLevel: number | string;
  [key: string]: unknown;
}

/** ProductLanguageInfo — localized product name/description. */
export interface ProductLanguageInfo {
  /** Locale, e.g. `zh_CN`, `en_US`. */
  locale: string;
  /** ≤55 chars, no `|`. */
  productName: string;
  /** ≤100 chars, no `|`. */
  productDesc: string;
  [key: string]: unknown;
}

/** ProductPriceInfo — custom per-country price (a price schedule entry). */
export interface ProductPriceInfo {
  /** Country code, default `CN`. */
  country?: string;
  /** Price in cents (e.g. ¥1.99 → `"199"`). */
  price: string;
  /** Schedule start (ms epoch), default: now. Schedules must be contiguous. */
  startDate?: number;
  /** Schedule end (ms epoch), default: forever. */
  endDate?: number;
  /** Price-adjustment tag. */
  tag?: string;
  [key: string]: unknown;
}

/** DefaultProductPriceInfo — default price block of a batch-imported product. */
export interface DefaultProductPriceInfo {
  /** Country code, default `CN`. */
  country?: string;
  /** Original price in cents; required once the product is online. */
  price?: string;
  /** Payment currency, e.g. `CNY`. */
  currency?: string;
  [key: string]: unknown;
}

/** PromotionLanguageInfo — localized promotion title/description. */
export interface PromotionLanguageInfo {
  /** Locale, e.g. `zh_CN`, `en_US`. */
  locale: string;
  title: string;
  desc?: string;
  [key: string]: unknown;
}

/** PromotionPriceInfo — custom per-country promotion price. */
export interface PromotionPriceInfo {
  /** Promotion price in cents; required for introductory / single-promotion / pay-up-front. */
  price?: string;
  /** Country code, default `CN`. */
  country: string;
  [key: string]: unknown;
}

/** PromotionInfo — promotion embedded in a batch product create/update. */
export interface PromotionInfo {
  /** Omit on batch create; required on update. */
  promotionId?: string;
  promotionTitle: string;
  /** Start time, ms epoch. */
  startDate: number;
  /** End time, ms epoch. */
  endDate?: number;
  /** `active` | `inactive`, default `inactive`. */
  status?: string;
  strategy: PromotionStrategy | string;
  /** Default promotion price in cents; required for introductory / pay-up-front. */
  price?: string;
  numberOfUnits?: number;
  periodUnit?: string;
  languages?: PromotionLanguageInfo[];
  promotionPrice: PromotionPriceInfo[];
  [key: string]: unknown;
}

/**
 * ProductInfo — product definition for the single create/update endpoints.
 * `productNo` and `purchaseType` are immutable after creation. New products
 * must be submitted for review ({@link PmsResource.reviewProduct}) before
 * they take effect.
 */
export interface ProductInfo {
  /** Developer-defined product ID, unique within the app. `[A-Za-z0-9_.]`, must start with a letter/digit, ≤148 chars. */
  productNo: string;
  appId: string;
  /** ≤55 chars, no `|`. */
  productName: string;
  purchaseType: PurchaseType | string;
  /** Reserved by AGC, currently unused. */
  status?: string;
  /** Default payment currency, e.g. `CNY`. */
  currency: string;
  /** Default country code, e.g. `CN`. */
  country: string;
  /** Reserved by AGC (`N` default / `Y`). */
  isNeedApprove?: string;
  /** Default price in cents (FX-converted). Once set on create, mandatory on update. */
  defaultPrice?: string;
  /** Auto-subscription only: force price increase on existing subscribers (0 no / 1 yes, default 0). */
  force?: number;
  /** Default locale, e.g. `zh_CN`. */
  defaultLocale: string;
  /** ≤100 chars, no `|`. */
  productDesc: string;
  languages?: ProductLanguageInfo[];
  /** Custom prices; requires `defaultPrice`. Update only touches the listed countries. */
  prices?: ProductPriceInfo[];
  /** Subscription group ID — mandatory for `auto_subscription`, immutable. */
  subGroupId?: string;
  /** Subscription period length — mandatory for `auto_subscription`, immutable. */
  subPeriod?: number;
  /** ISO-8601 period unit D/W/M/Y — mandatory for `auto_subscription`, immutable. */
  subPeriodUnit?: string;
  /** In-app screenshot ID — required before review/activation. */
  reviewResourceId?: string;
  reviewNote?: string;
  /** In-app path to the purchase page — required before review/activation. */
  reviewPath?: string;
  /** Sales countries; HarmonyOS 5.0+ currently supports China only. */
  salesCountry?: string[];
  /** Auto-add new sales countries (0 no / 1 yes, default 0). */
  autoAddSaleCountry?: number;
  /** Price includes tax (used in the API examples; undocumented in the model page). */
  taxIncluded?: number;
  [key: string]: unknown;
}

/** ProductImportInfo — product definition for the batch create/update endpoints. */
export interface ProductImportInfo {
  productNo: string;
  /** `drafts` — supported on batch create only. */
  status?: string;
  productName: string;
  productDesc: string;
  purchaseType: PurchaseType | string;
  /** Subscription group ID — mandatory for `auto_subscription`, immutable. */
  subGroupId?: string;
  /** Subscription period length — mandatory for `auto_subscription`, immutable. */
  subPeriod?: number | string;
  /** ISO-8601 period unit D/W/M/Y — mandatory for `auto_subscription`, immutable. */
  subPeriodUnit?: string;
  force?: number;
  defaultLocale: string;
  /** Defaults to `{ country: "CN", currency: "CNY" }` when omitted. */
  defaultPriceInfo?: DefaultProductPriceInfo;
  languages?: ProductLanguageInfo[];
  /** Custom prices; requires `defaultPriceInfo.price`. */
  prices?: ProductPriceInfo[];
  /** Promotion to create/update alongside; not supported for consumable / non_consumable / non_renewing_subscription. */
  promotion?: PromotionInfo;
  reviewResourceId?: string;
  reviewNote?: string;
  reviewPath?: string;
  salesCountry?: string[];
  autoAddSaleCountry?: number;
  [key: string]: unknown;
}

/**
 * ProductPromotionInfo — promotion definition for the create/update promotion
 * endpoints. A running promotion only allows changing `endDate` and `status`.
 */
export interface ProductPromotionInfo {
  /** System-generated; omit on create, mandatory on update. */
  promotionId?: string;
  /** System-generated product ID; required when `productNo` is absent. Immutable. */
  productId?: string;
  /** Product number; required when `productId` is absent. Immutable. */
  productNo?: string;
  /** Start time, ms epoch. */
  startDate: number;
  /** End time, ms epoch. */
  endDate?: number;
  /** `active` (default) | `inactive`; cannot be `inactive` on create. */
  status?: string;
  strategy: PromotionStrategy | string;
  promotionTitle: string;
  defaultLocale: string;
  promotionDesc?: string;
  /** Offer period unit D/W/M/Y — auto-subscription products only. */
  periodUnit?: string;
  /** Offer period count — auto-subscription products only. */
  numberOfUnits?: number;
  /** Payment currency — required for introductory / single-promotion / pay-up-front. */
  currency?: string;
  /** Default country code — required for introductory / single-promotion / pay-up-front. */
  country?: string;
  /** Default price in cents — required for introductory / single-promotion / pay-up-front. */
  defaultPrice?: string;
  /** Per-country promotion prices; the promotion is ineffective without them. */
  prices: PromotionPriceInfo[];
  languages?: PromotionLanguageInfo[];
  /** 0 = new-user (default), 1 = custom audience, 4 = win-back. Create-only. */
  promotionType?: number;
  /** Custom-audience promotions only; unique per product, `[0-9a-zA-Z]` ≤64. Immutable. */
  offerId?: string;
  /** Win-back promotions only: interval period count 0–12. Immutable. */
  betweenOffersNumOfUnits?: number;
  /** Win-back promotions only: interval unit, `M`. Immutable. */
  betweenOffersPeriodUnit?: string;
  [key: string]: unknown;
}

// ---- Response models (all fields optional — the API adds fields over time) --

/** PMS error object (`{ errorCode, errorMsg }`); errorCode 0 = success, -2 = partial success. */
export interface PmsErrorResult {
  errorCode?: number;
  errorMsg?: string | null;
  [key: string]: unknown;
}

/** The PMS envelope; payload fields sit next to `error`. */
export interface PmsResponse extends AgcResponse {
  error?: PmsErrorResult;
}

export interface CreateGroupResponse extends PmsResponse {
  /** The created groupId on success. */
  result?: string;
}

/** SimpleProductGroupInfo — summary row of a subscription group. */
export interface SimpleProductGroupInfo {
  appId?: string;
  groupId?: string;
  groupName?: string;
  totalProductNumber?: number;
  effectiveProductNumber?: number;
  [key: string]: unknown;
}

export interface GroupListResponse extends PmsResponse {
  totalNumber?: number;
  simpleGroups?: SimpleProductGroupInfo[];
}

/** CountryPriceInfo — resolved per-country price (read model). */
export interface CountryPriceInfo {
  price?: number;
  taxRate?: string;
  taxValue?: string;
  currencyCode?: string;
  country?: string;
  countryChName?: string;
  countryEnName?: string;
  startDate?: number;
  endDate?: number;
  tag?: string;
  [key: string]: unknown;
}

/** ProductDetailInfo — full product record (read model). */
export interface ProductDetailInfo {
  /** System-generated product ID. */
  id?: string;
  productNo?: string;
  productName?: string;
  /** Price in cents. */
  price?: string;
  purchaseType?: string;
  /** Fixed 7 = IAP. */
  resourceType?: number;
  localPrice?: string;
  /** `yyyy-MM-dd HH:mm:ss`. */
  updateTime?: string;
  /** active | inactive | delete | drafts | toBeSubmitted | underReview | rejected. */
  status?: string;
  currency?: string;
  country?: string;
  defaultLocale?: string;
  productDesc?: string;
  /** 1 = an effective promotion exists. */
  isPromotion?: number;
  groupId?: string;
  groupName?: string;
  periodUnit?: string;
  numberOfUnits?: number;
  developerId?: string;
  /** Not returned by the list endpoint. */
  languages?: ProductLanguageInfo[];
  /** Not returned by the list endpoint. */
  prices?: CountryPriceInfo[];
  prodSource?: string;
  reviewResourceId?: string;
  reviewNote?: string;
  reviewPath?: string;
  /** 1 = first release, 2 = change. */
  productOnShelfType?: string;
  salesCountry?: string[];
  autoAddSaleCountry?: number;
  [key: string]: unknown;
}

export interface ProductResponse extends PmsResponse {
  product?: ProductDetailInfo;
}

export interface ProductListResponse extends PmsResponse {
  totalNumber?: number;
  products?: ProductDetailInfo[];
}

/** ProductImportErrorInfo — per-item failure of a batch product operation. */
export interface ProductImportErrorInfo {
  productNo?: string;
  errorCode?: number;
  errorReason?: string;
  [key: string]: unknown;
}

export interface BatchProductsResponse extends PmsResponse {
  failedNumber?: number;
  successNumber?: number;
  resultInfo?: ProductImportErrorInfo[];
}

/** ProductCheckInfo — one check row; `checkItem` is fixed to `"201"`. */
export interface ProductCheckInfo {
  checkItem?: string;
  /** `1` = active products exist, `0` = none. */
  checkResult?: string;
  [key: string]: unknown;
}

export interface ProductCheckResponse extends PmsResponse {
  checkInfos?: ProductCheckInfo[];
}

export interface CreatePromotionResponse extends PmsResponse {
  promotionId?: string;
}

/** PromotionIntroductoryInfo — free-trial country info (read model). */
export interface PromotionIntroductoryInfo {
  periodUnit?: string;
  numberOfUnits?: number;
  country?: string;
  countryChName?: string;
  countryEnName?: string;
  [key: string]: unknown;
}

/** ProductPromotionDetailInfo — full promotion record (read model). */
export interface ProductPromotionDetailInfo {
  promotionId?: string;
  productId?: string;
  startDate?: number;
  endDate?: number;
  /** 0 running | 1 not started | 2 ended. */
  status?: number;
  /** active | delete | inactive. */
  promotionStatus?: string;
  strategy?: string;
  promotionTitle?: string;
  defaultLocale?: string;
  promotionDesc?: string;
  createId?: string;
  createTime?: string;
  updateId?: string;
  updateTime?: string;
  periodUnit?: string;
  numberOfUnits?: number;
  defaultPrice?: string;
  country?: string;
  currency?: string;
  introductory?: PromotionIntroductoryInfo[];
  prices?: CountryPriceInfo[];
  languages?: PromotionLanguageInfo[];
  /** 0 = new-user, 1 = custom audience, 4 = win-back. */
  promotionType?: number;
  offerId?: string;
  betweenOffersNumOfUnits?: number;
  betweenOffersPeriodUnit?: string;
  [key: string]: unknown;
}

export interface PromotionResponse extends PmsResponse {
  promotion?: ProductPromotionDetailInfo;
}

/** ProductPromotions — promotion summary row (list read model). */
export interface ProductPromotions {
  promotionId?: string;
  productId?: string;
  startDate?: number;
  endDate?: number;
  /** 0 running | 1 not started | 2 ended. */
  status?: number;
  /** active | delete | inactive. */
  promotionStatus?: string;
  strategy?: string;
  promotionTitle?: string;
  defaultLocale?: string;
  promotionDesc?: string;
  createId?: string;
  createTime?: string;
  updateId?: string;
  updateTime?: string;
  periodUnit?: string;
  numberOfUnits?: number;
  defaultTier?: string;
  defaultPrice?: string;
  promotionCountryCount?: number;
  promotionType?: number;
  offerId?: string;
  betweenOffersNumOfUnits?: number;
  betweenOffersPeriodUnit?: string;
  [key: string]: unknown;
}

export interface PromotionListResponse extends PmsResponse {
  totalNumber?: number;
  productPromotions?: ProductPromotions[];
}

/** PromotionErrorInfo — per-item failure of a batch promotion operation. */
export interface PromotionErrorInfo {
  promotionId?: string;
  errorReason?: string;
  [key: string]: unknown;
}

export interface BatchPromotionsResponse extends PmsResponse {
  failedNumber?: number;
  successNumber?: number;
  resultInfo?: PromotionErrorInfo[];
}

/** Response of the application/basic endpoint (no `error` envelope). */
export interface AppProductTypesResponse extends PmsResponse {
  /** Semicolon-separated type codes: 0 consumable, 2 auto_subscription, 3 non_consumable, 4 non_renewing_subscription. */
  productTypeList?: string;
  /** `android` | `harmony`. */
  packageType?: string;
  /** 0 = linked to the app, 1 = not linked. */
  isCheckProductType?: number;
}
