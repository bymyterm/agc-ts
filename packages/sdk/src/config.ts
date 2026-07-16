/**
 * Site / data-processing-location configuration.
 *
 * AGC hosts the Connect API on region-specific domains. The domain used must
 * match the project's configured data processing location.
 */

export type AgcSite = 'CN' | 'DE' | 'SG' | 'RU';

/** Base API host per site (the `/api` prefix is appended by the client). */
export const SITE_DOMAINS: Record<AgcSite, string> = {
  CN: 'https://connect-api.cloud.huawei.com',
  DE: 'https://connect-api-dre.cloud.huawei.com',
  SG: 'https://connect-api-dra.cloud.huawei.com',
  RU: 'https://connect-api-drru.cloud.huawei.com',
};

/** Resolve a site or explicit base URL into a normalized API base (no trailing slash, no `/api`). */
export function resolveBaseUrl(siteOrUrl: AgcSite | string = 'CN'): string {
  const fromSite = SITE_DOMAINS[siteOrUrl as AgcSite];
  const base = fromSite ?? siteOrUrl;
  return base.replace(/\/+$/, '');
}
