import { basename } from 'node:path';
import type { AgcClient } from '@byterm/agc-sdk';
import { PackageCompileState } from '@byterm/agc-sdk';
import { assertMaterialOrientations, unwrapMaterial } from './materials';
import { buildTestUpdate, findTestConfigIssues, resolveTestType, TEST_TYPES } from './test-plan';
import type {
  CompileWaitConfig,
  LangDeviceFiles,
  LangDeviceVideos,
  ReleaseConfig,
  ReleaseLanguageInfo,
  ReleaseReviewInfo,
  TestConfig,
} from './config-schema';

/** Progress sink — the CLI wires this to `progress()`. */
export type Log = (message: string) => void;

export interface ReleaseSummary {
  appId: string;
  objectId: string;
  packageId?: string;
  compileState?: string;
  /** Languages that received a language-info update (listing text and/or notes). */
  languages?: string[];
  /** Whether review-support info (remark / demo account) was updated. */
  reviewUpdated?: boolean;
  materials?: { icons: number; screenshots: number; introVideos?: number; rcmdVideos?: number; rcmdPics?: number };
  releaseTime?: string;
  submitted: boolean;
}

export interface TestSummary {
  appId: string;
  versionId: string;
  /** AGC test type: 3 = invitation, 4 = public. */
  testType: number;
  objectId: string;
  packageId: string;
  compileState?: string;
  /** False when the compile wait was skipped: bind later with `test update --pkg-id`. */
  packageBound: boolean;
  submitted: boolean;
}

function labelState(status: number | undefined): string {
  switch (status) {
    case PackageCompileState.Ready:
      return 'ready';
    case PackageCompileState.Parsing:
      return 'parsing';
    case PackageCompileState.Failed:
      return 'failed';
    default:
      return String(status ?? 'unknown');
  }
}

/** Resolve a config's target appId (directly or via package name). */
async function resolveAppId(client: AgcClient, cfg: { appId?: string; packageName?: string }): Promise<string> {
  if (cfg.appId) return cfg.appId;
  if (cfg.packageName) {
    const res = await client.publishing.getAppIdByPackage({ packageName: cfg.packageName });
    const id = res.appids?.[0]?.value;
    if (!id) throw new Error(`Could not resolve an appId for package "${cfg.packageName}".`);
    return id;
  }
  throw new Error('config must set either "appId" or "packageName".');
}

/** Normalize update notes into per-language entries. */
async function resolveNotes(
  client: AgcClient,
  appId: string,
  cfg: ReleaseConfig,
): Promise<Record<string, string>> {
  if (!cfg.notes) return {};
  if (typeof cfg.notes === 'string') {
    let lang = cfg.notesLang;
    if (!lang) {
      const info = await client.publishing.getAppInfo({ appId });
      lang = info.appInfo?.defaultLang;
      if (!lang) throw new Error('Could not resolve a language for notes; set "notesLang".');
    }
    return { [lang]: cfg.notes };
  }
  return cfg.notes;
}

/**
 * Merge `notes` (a `newFeatures` shorthand) and `languages` into one
 * per-language `app-language-info` update map. For the same language,
 * `languages` fields win over `notes`.
 */
async function resolveLanguageUpdates(
  client: AgcClient,
  appId: string,
  cfg: ReleaseConfig,
): Promise<Record<string, ReleaseLanguageInfo>> {
  const updates: Record<string, ReleaseLanguageInfo> = {};
  for (const [lang, newFeatures] of Object.entries(await resolveNotes(client, appId, cfg))) {
    updates[lang] = { newFeatures };
  }
  for (const [lang, info] of Object.entries(cfg.languages ?? {})) {
    updates[lang] = { ...updates[lang], ...info };
  }
  return updates;
}

/** Map the config's `review` block onto AGC `app-info` field names. */
function buildReviewBody(review: ReleaseReviewInfo): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (review.remark !== undefined) body.appRemark = review.remark;
  if (review.testUserName !== undefined) body.testUserName = review.testUserName;
  if (review.testUserPassword !== undefined) body.testUserPassword = review.testUserPassword;
  return body;
}

/** Upload every material file and build an app-file-info list (appIconList/screenShotList/rcmdPicList). */
async function buildMaterialList(
  client: AgcClient,
  appId: string,
  map: LangDeviceFiles<string | string[]>,
  cnMainland: 0 | 1 | undefined,
  label: string,
  log: Log,
): Promise<{ list: Array<Record<string, unknown>>; count: number }> {
  const list: Array<Record<string, unknown>> = [];
  let count = 0;
  for (const [lang, byDevice] of Object.entries(map)) {
    const fileInfoList: Array<Record<string, unknown>> = [];
    for (const [deviceType, raw] of Object.entries(byDevice)) {
      const { files, showType } = unwrapMaterial(raw);
      const paths = Array.isArray(files) ? files : [files];
      const objectIdList: string[] = [];
      for (const filePath of paths) {
        log(`Uploading ${label} (${lang}/${deviceType}) ${filePath}…`);
        const { objectId } = await client.upload.uploadFile({ appId, filePath, chineseMainlandFlag: cnMainland });
        objectIdList.push(objectId);
        count++;
      }
      fileInfoList.push({ deviceType: Number(deviceType), objectIdList, showType });
    }
    list.push({ lang, fileInfoList });
  }
  return { list, count };
}

/**
 * Upload video+poster pairs and build an app-file-info list
 * (introVideoList/rcmdVideoList). AGC requires each video immediately followed
 * by its poster in `objectIdList`.
 */
async function buildVideoList(
  client: AgcClient,
  appId: string,
  map: LangDeviceVideos,
  cnMainland: 0 | 1 | undefined,
  label: string,
  maxPairs: number,
  log: Log,
): Promise<{ list: Array<Record<string, unknown>>; count: number }> {
  const list: Array<Record<string, unknown>> = [];
  let count = 0;
  for (const [lang, byDevice] of Object.entries(map)) {
    const fileInfoList: Array<Record<string, unknown>> = [];
    for (const [deviceType, raw] of Object.entries(byDevice)) {
      const { files: pairs, showType } = unwrapMaterial(raw);
      if (pairs.length > maxPairs) {
        throw new Error(
          `${label}: at most ${maxPairs} video(s) per language/device — ${lang}/${deviceType} has ${pairs.length}.`,
        );
      }
      const objectIdList: string[] = [];
      for (const pair of pairs) {
        log(`Uploading ${label} (${lang}/${deviceType}) ${pair.video}…`);
        const video = await client.upload.uploadFile({ appId, filePath: pair.video, chineseMainlandFlag: cnMainland });
        objectIdList.push(video.objectId);
        log(`Uploading ${label} poster (${lang}/${deviceType}) ${pair.poster}…`);
        const poster = await client.upload.uploadFile({ appId, filePath: pair.poster, chineseMainlandFlag: cnMainland });
        objectIdList.push(poster.objectId);
        count++;
      }
      fileInfoList.push({ deviceType: Number(deviceType), objectIdList, showType });
    }
    list.push({ lang, fileInfoList });
  }
  return { list, count };
}

/** Poll until the package has compiled; throws on failure or timeout. */
async function waitForCompile(
  client: AgcClient,
  appId: string,
  packageId: string,
  compile: CompileWaitConfig | undefined,
  log: Log,
): Promise<string> {
  log('Waiting for package to compile…');
  const states = await client.publishing.waitForPackageCompile(
    { appId, pkgIds: packageId },
    {
      initialDelayMs: (compile?.initialDelay ?? 0) * 1000,
      pollIntervalMs: (compile?.pollInterval ?? 15) * 1000,
      timeoutMs: (compile?.timeout ?? 600) * 1000,
      onPoll: (s, elapsed) =>
        log(`  …${Math.round(elapsed / 1000)}s: ${s.map((x) => `${x.pkgId}=${labelState(x.successStatus)}`).join(', ')}`),
    },
  );
  return labelState(states[0]?.successStatus);
}

/** Submit-body fields for a phased release; empty when `description` is not set. */
export function phasedSubmitFields(description: string | undefined): {
  releasePhase?: number;
  phasedReleaseDescription?: string;
} {
  if (description === undefined) return {};
  if (!description || description.length > 500) {
    throw new Error('A phased release needs a description of 1-500 characters.');
  }
  return { releasePhase: 3, phasedReleaseDescription: description };
}

/** Run the production release workflow. */
export async function runRelease(client: AgcClient, cfg: ReleaseConfig, log: Log): Promise<ReleaseSummary> {
  const phasedFields = phasedSubmitFields(cfg.phased);
  const appId = await resolveAppId(client, cfg);
  const fileName = cfg.fileName ?? basename(cfg.file);

  log(`Uploading ${cfg.file}…`);
  const { objectId } = await client.upload.uploadFile({
    appId,
    filePath: cfg.file,
    fileName,
    chineseMainlandFlag: cfg.cnMainland,
  });

  log(`Binding package (objectId ${objectId})…`);
  const bound = await client.publishing.updatePackageInfo(appId, { fileName, objectId });
  const packageId = bound.packageId;

  // Language info (listing text + update notes)
  const langUpdates = await resolveLanguageUpdates(client, appId, cfg);
  const langs = Object.keys(langUpdates);
  for (const lang of langs) {
    log(`Updating ${lang} language info…`);
    await client.publishing.updateLanguageInfo(appId, { lang, ...langUpdates[lang] });
  }

  // Review-support info
  let reviewUpdated = false;
  if (cfg.review) {
    const body = buildReviewBody(cfg.review);
    if (Object.keys(body).length) {
      log('Updating review-support info…');
      await client.publishing.updateAppInfo(appId, body);
      reviewUpdated = true;
    }
  }

  // Materials (icon / screenshots / videos / recommendation images)
  let materials: ReleaseSummary['materials'];
  const mats = cfg.materials;
  if (mats && (mats.icon || mats.screenshots || mats.introVideos || mats.rcmdVideo || mats.rcmdPics)) {
    assertMaterialOrientations(mats);
    const body: Record<string, unknown> = {};
    const counts: NonNullable<ReleaseSummary['materials']> = { icons: 0, screenshots: 0 };
    if (mats.icon) {
      const { list, count } = await buildMaterialList(client, appId, mats.icon, cfg.cnMainland, 'icon', log);
      body.appIconList = list;
      counts.icons = count;
    }
    if (mats.screenshots) {
      const { list, count } = await buildMaterialList(client, appId, mats.screenshots, cfg.cnMainland, 'screenshot', log);
      body.screenShotList = list;
      counts.screenshots = count;
    }
    if (mats.introVideos) {
      const { list, count } = await buildVideoList(client, appId, mats.introVideos, cfg.cnMainland, 'intro video', 3, log);
      body.introVideoList = list;
      counts.introVideos = count;
    }
    if (mats.rcmdVideo) {
      const { list, count } = await buildVideoList(client, appId, mats.rcmdVideo, cfg.cnMainland, 'recommendation video', 1, log);
      body.rcmdVideoList = list;
      counts.rcmdVideos = count;
    }
    if (mats.rcmdPics) {
      const { list, count } = await buildMaterialList(client, appId, mats.rcmdPics, cfg.cnMainland, 'recommendation image', log);
      body.rcmdPicList = list;
      counts.rcmdPics = count;
    }
    log('Binding materials…');
    await client.publishing.updateFileInfo(appId, body);
    materials = counts;
  }

  // Compile wait
  let compileState: string | undefined;
  const wait = cfg.compile?.wait ?? true;
  if (wait && packageId) {
    compileState = await waitForCompile(client, appId, packageId, cfg.compile, log);
  }

  // Submit
  let submitted = false;
  if (cfg.submit) {
    log('Submitting for review…');
    await client.publishing.submitPublish({
      appId,
      releaseTime: cfg.releaseTime,
      ...phasedFields,
      ...cfg.submitBody,
    });
    submitted = true;
  }

  return {
    appId,
    objectId,
    packageId,
    compileState,
    languages: langs.length ? langs : undefined,
    reviewUpdated: reviewUpdated || undefined,
    materials,
    releaseTime: cfg.releaseTime,
    submitted,
  };
}

/** Run the test-version workflow. */
export async function runTest(client: AgcClient, cfg: TestConfig, log: Log): Promise<TestSummary> {
  const issues = findTestConfigIssues(cfg);
  if (issues.length) {
    throw new Error(`Invalid test settings:\n${issues.map((i) => `  ${i.path}: ${i.message}`).join('\n')}`);
  }
  const appId = await resolveAppId(client, cfg);
  const fileName = cfg.fileName ?? basename(cfg.file);
  const testType = resolveTestType(cfg);

  log(`Creating test version for app ${appId}…`);
  const { versionId } = await client.testing.createVersion(appId, {
    releaseType: cfg.releaseType ?? 6,
    testType,
    testDesc: cfg.desc,
    onshelfSelfDetect: testType === TEST_TYPES.public || cfg.selfCheck === false ? 0 : 1,
  });
  if (!versionId) throw new Error('AGC did not return a versionId for the new test version.');
  log(`  versionId ${versionId}`);

  log(`Uploading ${cfg.file}…`);
  const { objectId } = await client.upload.uploadFile({
    appId,
    filePath: cfg.file,
    fileName,
    chineseMainlandFlag: cfg.cnMainland,
  });

  log(`Adding package (objectId ${objectId})…`);
  const added = await client.testing.addPackage(appId, {
    distributeMode: cfg.distributeMode ?? 1,
    file: { fileName, objectId },
  });
  const packageId = added.pkgVersion?.[0];
  if (!packageId) throw new Error('AGC did not return a package id (pkgVersion) for the added package.');
  log(`  packageId ${packageId}`);

  // AGC only accepts a compiled package, so without the wait it stays unbound.
  const wait = cfg.compile?.wait ?? true;
  const compileState = wait ? await waitForCompile(client, appId, packageId, cfg.compile, log) : undefined;

  const update = buildTestUpdate(cfg, versionId, wait ? packageId : undefined);
  if (Object.keys(update).length > 1) {
    log(wait ? 'Binding package and test settings…' : 'Updating test settings…');
    await client.testing.updateVersion(appId, update);
  }

  let submitted = false;
  if (cfg.submit) {
    log('Submitting test version for review…');
    await client.testing.submitVersion(appId, versionId);
    submitted = true;
  }

  return { appId, versionId, testType, objectId, packageId, compileState, packageBound: wait, submitted };
}
