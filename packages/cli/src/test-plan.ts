import type { OpenTestInfo, UpdateTestVersionBody } from '@byterm/agc-sdk';
import type { ReleaseReviewInfo, TestConfig } from './config-schema';

/** AGC `testType` values behind the friendly `type` names. */
export const TEST_TYPES = { invitation: 3, public: 4 } as const;

/** AGC's limit on `testDesc`. */
const MAX_DESC_LENGTH = 50;

/** AGC's limits on the review-support fields. */
const MAX_REVIEW_LENGTH = { remark: 300, testUserName: 128, testUserPassword: 128 } as const;

/** Map a config's `review` block onto AGC field names. */
export function buildReviewBody(review: ReleaseReviewInfo = {}): Record<string, string> {
  const body: Record<string, string> = {};
  if (review.remark !== undefined) body.appRemark = review.remark;
  if (review.testUserName !== undefined) body.testUserName = review.testUserName;
  if (review.testUserPassword !== undefined) body.testUserPassword = review.testUserPassword;
  return body;
}

/** Effective AGC `testType`: explicit `testType`, else `type`, else invitation. */
export function resolveTestType(cfg: Pick<TestConfig, 'type' | 'testType'>): number {
  return cfg.testType ?? TEST_TYPES[cfg.type ?? 'invitation'];
}

/** Parse a config/flag time (epoch ms, or an ISO 8601 date) to epoch ms; NaN when malformed. */
export function parseTestTime(value: string | number): number {
  if (typeof value === 'number') return value;
  return /^\d+$/.test(value) ? Number(value) : Date.parse(value);
}

/**
 * Rules that span several test-config fields. Shared by `agc test validate`
 * and the workflow itself, which checks them before its first API call so a bad
 * config never leaves a half-prepared draft behind.
 */
export function findTestConfigIssues(cfg: TestConfig): Array<{ path: string; message: string }> {
  const issues: Array<{ path: string; message: string }> = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  if (cfg.type !== undefined && !Object.hasOwn(TEST_TYPES, cfg.type)) {
    add('type', 'must be "invitation" or "public"');
    return issues;
  }
  if (cfg.type && cfg.testType !== undefined && cfg.testType !== TEST_TYPES[cfg.type]) {
    add('testType', `conflicts with type "${cfg.type}" (${TEST_TYPES[cfg.type]}) — set only one`);
  }

  if (!cfg.desc) add('desc', 'a test description is required by AGC');
  else if (cfg.desc.length > MAX_DESC_LENGTH) {
    add('desc', `must be at most ${MAX_DESC_LENGTH} characters (got ${cfg.desc.length})`);
  }

  const testType = resolveTestType(cfg);
  if (testType === TEST_TYPES.invitation) {
    if (cfg.countries?.length) add('countries', 'only applies to public tests');
    if (cfg.installLimit !== undefined) add('installLimit', 'only applies to public tests');
  }
  if (testType === TEST_TYPES.public) {
    if (cfg.groupIds?.length) add('groupIds', 'only applies to invitation tests');
    if (cfg.selfCheck) add('selfCheck', 'only applies to invitation tests');
  }

  const hasStart = cfg.startTime !== undefined;
  const hasEnd = cfg.endTime !== undefined;
  if (hasStart !== hasEnd) {
    add(hasStart ? 'endTime' : 'startTime', 'startTime and endTime must be set together');
  } else if (hasStart && hasEnd) {
    const start = parseTestTime(cfg.startTime!);
    const end = parseTestTime(cfg.endTime!);
    if (Number.isNaN(start)) add('startTime', 'must be epoch milliseconds or an ISO 8601 date');
    if (Number.isNaN(end)) add('endTime', 'must be epoch milliseconds or an ISO 8601 date');
    if (end <= start) add('endTime', 'must be after startTime');
  } else if (cfg.groupIds?.length || cfg.installLimit !== undefined || cfg.notify !== undefined) {
    // AGC carries these inside openTestInfo, whose start/end are mandatory.
    add('startTime', 'startTime and endTime are required when setting groupIds, installLimit or notify');
  }

  for (const [key, max] of Object.entries(MAX_REVIEW_LENGTH)) {
    const length = cfg.review?.[key as keyof ReleaseReviewInfo]?.length ?? 0;
    if (length > max) add(`review.${key}`, `must be at most ${max} characters (got ${length})`);
  }

  if (cfg.submit && cfg.compile?.wait === false) {
    add('submit', 'cannot submit without waiting for compilation — the package is only bound once compiled');
  }
  return issues;
}

/** Build the update-version body; `pkgId` is omitted when the package is not ready to bind. */
export function buildTestUpdate(cfg: TestConfig, versionId: string, pkgId?: string): UpdateTestVersionBody {
  const body: UpdateTestVersionBody = { versionId };
  if (pkgId) body.pkgId = pkgId;
  const extInfo = buildReviewBody(cfg.review);
  if (Object.keys(extInfo).length) body.extInfo = extInfo;
  if (cfg.countries?.length) body.distCountryList = cfg.countries.join(',');

  if (cfg.startTime !== undefined && cfg.endTime !== undefined) {
    const info: OpenTestInfo = {
      startTime: parseTestTime(cfg.startTime),
      endTime: parseTestTime(cfg.endTime),
      testDesc: cfg.desc,
    };
    if (cfg.groupIds?.length || cfg.installLimit !== undefined || cfg.notify !== undefined) {
      info.testTaskInfo = {
        groupInfos: (cfg.groupIds ?? []).map((groupId) => ({ groupId })),
        displayArea: '1', // AppGallery test zone: the only documented value, mandatory for invitation tests
        ...(cfg.installLimit !== undefined ? { publicTestInstallLimit: cfg.installLimit } : {}),
        ...(cfg.notify !== undefined ? { needNotify: cfg.notify ? 1 : 0 } : {}),
      };
    }
    body.openTestInfo = info;
  }
  return body;
}
