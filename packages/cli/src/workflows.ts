import { basename } from 'node:path';
import type { AgcClient } from '@byterm/agc-sdk';
import { PackageCompileState } from '@byterm/agc-sdk';
import type { ReleaseConfig, TestConfig, LangDeviceFiles } from './config-schema';

/** Progress sink — the CLI wires this to `progress()`. */
export type Log = (message: string) => void;

export interface ReleaseSummary {
  appId: string;
  objectId: string;
  packageId?: string;
  compileState?: string;
  notesLangs?: string[];
  materials?: { icons: number; screenshots: number };
  releaseTime?: string;
  submitted: boolean;
}

export interface TestSummary {
  appId: string;
  versionId?: string;
  objectId: string;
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

/** Upload every material file and build an app-file-info list (appIconList/screenShotList). */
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
    for (const [deviceType, files] of Object.entries(byDevice)) {
      const paths = Array.isArray(files) ? files : [files];
      const objectIdList: string[] = [];
      for (const filePath of paths) {
        log(`Uploading ${label} (${lang}/${deviceType}) ${filePath}…`);
        const { objectId } = await client.upload.uploadFile({ appId, filePath, chineseMainlandFlag: cnMainland });
        objectIdList.push(objectId);
        count++;
      }
      fileInfoList.push({ deviceType: Number(deviceType), objectIdList, showType: 0 });
    }
    list.push({ lang, fileInfoList });
  }
  return { list, count };
}

/** Run the production release workflow. */
export async function runRelease(client: AgcClient, cfg: ReleaseConfig, log: Log): Promise<ReleaseSummary> {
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

  // Update notes
  const notes = await resolveNotes(client, appId, cfg);
  const notesLangs = Object.keys(notes);
  for (const lang of notesLangs) {
    log(`Setting update notes for ${lang}…`);
    await client.publishing.updateLanguageInfo(appId, { lang, newFeatures: notes[lang] });
  }

  // Materials (icon / screenshots)
  let materials: ReleaseSummary['materials'];
  if (cfg.materials?.icon || cfg.materials?.screenshots) {
    const body: Record<string, unknown> = {};
    let icons = 0;
    let screenshots = 0;
    if (cfg.materials.icon) {
      const { list, count } = await buildMaterialList(client, appId, cfg.materials.icon, cfg.cnMainland, 'icon', log);
      body.appIconList = list;
      icons = count;
    }
    if (cfg.materials.screenshots) {
      const { list, count } = await buildMaterialList(
        client,
        appId,
        cfg.materials.screenshots,
        cfg.cnMainland,
        'screenshot',
        log,
      );
      body.screenShotList = list;
      screenshots = count;
    }
    log('Binding materials…');
    await client.publishing.updateFileInfo(appId, body);
    materials = { icons, screenshots };
  }

  // Compile wait
  let compileState: string | undefined;
  const wait = cfg.compile?.wait ?? true;
  if (wait && packageId) {
    log('Waiting for package to compile…');
    const states = await client.publishing.waitForPackageCompile(
      { appId, pkgIds: packageId },
      {
        initialDelayMs: (cfg.compile?.initialDelay ?? 0) * 1000,
        pollIntervalMs: (cfg.compile?.pollInterval ?? 15) * 1000,
        timeoutMs: (cfg.compile?.timeout ?? 600) * 1000,
        onPoll: (s, elapsed) =>
          log(`  …${Math.round(elapsed / 1000)}s: ${s.map((x) => `${x.pkgId}=${labelState(x.successStatus)}`).join(', ')}`),
      },
    );
    compileState = labelState(states[0]?.successStatus);
  }

  // Submit
  let submitted = false;
  if (cfg.submit) {
    log('Submitting for review…');
    await client.publishing.submitPublish({ appId, releaseTime: cfg.releaseTime, ...cfg.submitBody });
    submitted = true;
  }

  return {
    appId,
    objectId,
    packageId,
    compileState,
    notesLangs: notesLangs.length ? notesLangs : undefined,
    materials,
    releaseTime: cfg.releaseTime,
    submitted,
  };
}

/** Run the test-version workflow. */
export async function runTest(client: AgcClient, cfg: TestConfig, log: Log): Promise<TestSummary> {
  const appId = await resolveAppId(client, cfg);
  const fileName = cfg.fileName ?? basename(cfg.file);

  log(`Creating test version for app ${appId}…`);
  const created = await client.testing.createVersion(appId, {
    releaseType: cfg.releaseType ?? 6,
    testType: cfg.testType,
    testDesc: cfg.desc,
    onshelfSelfDetect: 1,
  });
  const versionId = created.versionId;

  log(`Uploading ${cfg.file}…`);
  const { objectId } = await client.upload.uploadFile({
    appId,
    filePath: cfg.file,
    fileName,
    chineseMainlandFlag: cfg.cnMainland,
  });

  log(`Attaching package (objectId ${objectId})…`);
  await client.testing.addPackage(appId, {
    distributeMode: cfg.distributeMode ?? 1,
    file: { fileName, objectId },
  });

  let submitted = false;
  if (cfg.submit) {
    if (!versionId) throw new Error('Cannot submit: AGC did not return a versionId.');
    log('Submitting test version for review…');
    await client.testing.submitVersion(appId, versionId);
    submitted = true;
  }

  return { appId, versionId, objectId, submitted };
}
