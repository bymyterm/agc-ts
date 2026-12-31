import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReleaseMaterials, TestConfig } from './config-schema';
import { findMaterialOrientationConflicts } from './materials';
import { findTestConfigIssues } from './test-plan';

/**
 * Local validation for `.agc/release.*` / `.agc/test.*` config files — the
 * checks behind `agc release validate` / `agc test validate`. Pure and
 * synchronous; file-existence warnings resolve paths against `process.cwd()`,
 * matching how `release run` / `test run` resolve them.
 */

export interface ConfigIssue {
  /** JSON-style path to the offending value, e.g. `materials.screenshots.zh-CN.4`. */
  path: string;
  message: string;
}

export interface ConfigValidation {
  errors: ConfigIssue[];
  warnings: ConfigIssue[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const RELEASE_KEYS = new Set([
  'appId', 'packageName', 'file', 'fileName', 'cnMainland', 'notes', 'notesLang',
  'languages', 'review', 'materials', 'releaseTime', 'phased', 'submitBody', 'submit', 'compile', 'site',
]);
const TEST_KEYS = new Set([
  'appId', 'packageName', 'file', 'fileName', 'cnMainland', 'releaseType',
  'type', 'testType', 'desc', 'distributeMode', 'startTime', 'endTime', 'groupIds', 'notify',
  'selfCheck', 'countries', 'installLimit', 'review', 'compile', 'submit', 'site',
]);
const LANGUAGE_KEYS = new Set(['appName', 'appDesc', 'briefInfo', 'newFeatures']);
const REVIEW_KEYS = new Set(['remark', 'testUserName', 'testUserPassword']);
const MATERIAL_KEYS = new Set(['icon', 'screenshots', 'introVideos', 'rcmdVideo', 'rcmdPics']);

/** Device types AGC documents today — anything else is a warning, not an error (AGC may add more). */
const KNOWN_DEVICE_TYPES = new Set(['4', '5', '8', '12', '14', '19']);

/** releaseTime as AGC expects it: UTC `yyyy-MM-ddTHH:mm:ssZZ` (e.g. 2026-08-01T00:00:00+0800). */
export const RELEASE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{4}$/;

class Collector {
  errors: ConfigIssue[] = [];
  warnings: ConfigIssue[] = [];

  error(path: string, message: string): void {
    this.errors.push({ path, message });
  }
  warning(path: string, message: string): void {
    this.warnings.push({ path, message });
  }
  result(): ConfigValidation {
    return { errors: this.errors, warnings: this.warnings };
  }
}

/**
 * Flag keys not in `allowed`. Keys starting with `_` are exempt at every
 * level — the JSON "comment key" convention (real configs use `_comment`,
 * `_introVideos`, …).
 */
function unknownKeys(obj: Record<string, unknown>, allowed: Set<string>, path: string, out: Collector): void {
  for (const key of Object.keys(obj)) {
    if (key.startsWith('_') || allowed.has(key)) continue;
    out.error(path ? `${path}.${key}` : key, `unknown key "${key}"`);
  }
}

/** Record a warning for a config file path that does not exist relative to cwd. */
function checkFileExists(path: string, filePath: string, out: Collector): void {
  if (!existsSync(resolve(process.cwd(), filePath))) {
    out.warning(path, `file not found: "${filePath}" (resolved relative to cwd)`);
  }
}

function checkAppIdOrPackage(cfg: Record<string, unknown>, out: Collector): void {
  const hasAppId = typeof cfg.appId === 'string' && cfg.appId !== '';
  const hasPackage = typeof cfg.packageName === 'string' && cfg.packageName !== '';
  if (!hasAppId && !hasPackage) {
    out.error('appId', 'config must set either "appId" or "packageName"');
  } else if (hasAppId && hasPackage) {
    out.warning('appId', 'both "appId" and "packageName" are set — appId wins, packageName is ignored');
  }
}

function checkFile(cfg: Record<string, unknown>, out: Collector): void {
  if (typeof cfg.file !== 'string' || cfg.file === '') {
    out.error('file', '"file" (package path) is required and must be a string');
  } else {
    checkFileExists('file', cfg.file, out);
  }
}

function checkCnMainland(value: unknown, out: Collector): void {
  if (value !== undefined && value !== 0 && value !== 1) {
    out.error('cnMainland', 'must be 0 or 1');
  }
}

/** Validate one material value (per language/device), including on-disk existence of its files. */
function checkMaterialValue(
  path: string,
  raw: unknown,
  kind: 'icon' | 'screenshots' | 'introVideos' | 'rcmdVideo' | 'rcmdPics',
  out: Collector,
): void {
  let files = raw;
  if (isPlainObject(raw)) {
    if (!('files' in raw)) {
      out.error(path, 'material value must be the bare file(s) or { files, landscape? }');
      return;
    }
    for (const key of Object.keys(raw)) {
      if (key !== 'files' && key !== 'landscape') {
        out.error(path, `unknown wrapper key "${key}" (only "files" and "landscape" are allowed)`);
      }
    }
    if ('landscape' in raw && typeof raw.landscape !== 'boolean') {
      out.error(`${path}.landscape`, 'must be a boolean');
    }
    files = raw.files;
  }

  if (kind === 'icon') {
    if (typeof files !== 'string' || files === '') {
      out.error(path, 'icon must be a single file path (string)');
    } else {
      checkFileExists(path, files, out);
    }
    return;
  }

  if (kind === 'screenshots' || kind === 'rcmdPics') {
    const paths = Array.isArray(files) ? files : [files];
    if (paths.length === 0 || paths.some((p) => typeof p !== 'string' || p === '')) {
      out.error(path, `${kind} must be a file path or a non-empty array of file paths (strings)`);
      return;
    }
    for (const p of paths as string[]) checkFileExists(path, p, out);
    return;
  }

  // introVideos / rcmdVideo: an array of { video, poster } pairs.
  if (!Array.isArray(files)) {
    out.error(path, `${kind} must be an array of { video, poster } pairs`);
    return;
  }
  const max = kind === 'introVideos' ? 3 : 1;
  if (files.length > max) {
    out.error(path, `${kind}: at most ${max} video pair(s) per language/device — got ${files.length}`);
  } else if (kind === 'rcmdVideo' && files.length !== 1) {
    out.error(path, `rcmdVideo: exactly 1 video pair per language/device — got ${files.length}`);
  }
  files.forEach((pair, i) => {
    const pairPath = `${path}[${i}]`;
    if (!isPlainObject(pair)) {
      out.error(pairPath, 'video entry must be a { video, poster } object');
      return;
    }
    for (const field of ['video', 'poster'] as const) {
      const value = pair[field];
      if (typeof value !== 'string' || value === '') {
        out.error(`${pairPath}.${field}`, `${kind} pair requires a "${field}" file path (string)`);
      } else {
        checkFileExists(`${pairPath}.${field}`, value, out);
      }
    }
  });
}

function checkMaterials(materials: unknown, out: Collector): void {
  if (!isPlainObject(materials)) {
    out.error('materials', 'must be an object');
    return;
  }
  unknownKeys(materials, MATERIAL_KEYS, 'materials', out);
  for (const [kind, map] of Object.entries(materials)) {
    if (kind.startsWith('_') || !MATERIAL_KEYS.has(kind)) continue;
    const kindPath = `materials.${kind}`;
    if (!isPlainObject(map)) {
      out.error(kindPath, 'must be an object keyed by language');
      continue;
    }
    for (const [lang, byDevice] of Object.entries(map)) {
      const langPath = `${kindPath}.${lang}`;
      if (!isPlainObject(byDevice)) {
        out.error(langPath, 'must be an object keyed by deviceType');
        continue;
      }
      for (const [deviceType, raw] of Object.entries(byDevice)) {
        const devicePath = `${langPath}.${deviceType}`;
        if (!/^\d+$/.test(deviceType)) {
          out.error(devicePath, `device key "${deviceType}" is not numeric`);
        } else if (!KNOWN_DEVICE_TYPES.has(deviceType)) {
          out.warning(devicePath, `unknown deviceType ${deviceType} (known: 4, 5, 8, 12, 14, 19 — AGC may add more)`);
        }
        checkMaterialValue(devicePath, raw, kind as 'icon' | 'screenshots' | 'introVideos' | 'rcmdVideo' | 'rcmdPics', out);
      }
    }
  }
  // Screenshots + intro videos for one language/device must share an orientation.
  for (const message of findMaterialOrientationConflicts(materials as ReleaseMaterials)) {
    out.error('materials', message);
  }
}

function checkLanguages(languages: unknown, out: Collector): void {
  if (!isPlainObject(languages)) {
    out.error('languages', 'must be an object keyed by language');
    return;
  }
  for (const [lang, info] of Object.entries(languages)) {
    const path = `languages.${lang}`;
    if (!isPlainObject(info)) {
      out.error(path, 'language info must be an object');
      continue;
    }
    unknownKeys(info, LANGUAGE_KEYS, path, out);
    for (const [key, value] of Object.entries(info)) {
      if (key.startsWith('_') || !LANGUAGE_KEYS.has(key)) continue;
      if (typeof value !== 'string') out.error(`${path}.${key}`, 'must be a string');
    }
  }
}

function checkReview(review: unknown, out: Collector): void {
  if (!isPlainObject(review)) {
    out.error('review', 'must be an object');
    return;
  }
  unknownKeys(review, REVIEW_KEYS, 'review', out);
  for (const [key, value] of Object.entries(review)) {
    if (key.startsWith('_') || !REVIEW_KEYS.has(key)) continue;
    if (typeof value !== 'string') out.error(`review.${key}`, 'must be a string');
  }
}

function checkCompile(compile: unknown, out: Collector): void {
  if (!isPlainObject(compile)) {
    out.error('compile', 'must be an object');
    return;
  }
  if (compile.wait !== undefined && typeof compile.wait !== 'boolean') {
    out.error('compile.wait', 'must be a boolean');
  }
  for (const key of ['initialDelay', 'pollInterval', 'timeout'] as const) {
    const value = compile[key];
    if (value !== undefined && (typeof value !== 'number' || value < 0)) {
      out.error(`compile.${key}`, 'must be a number >= 0');
    }
  }
}

/** Validate a `.agc/release.*` config. */
export function validateReleaseConfig(cfg: unknown): ConfigValidation {
  const out = new Collector();
  if (!isPlainObject(cfg)) {
    out.error('', 'config must be a plain object');
    return out.result();
  }
  unknownKeys(cfg, RELEASE_KEYS, '', out);
  checkAppIdOrPackage(cfg, out);
  checkFile(cfg, out);
  checkCnMainland(cfg.cnMainland, out);

  if (cfg.notes !== undefined) {
    const notes = cfg.notes;
    if (typeof notes !== 'string' && !(isPlainObject(notes) && Object.values(notes).every((v) => typeof v === 'string'))) {
      out.error('notes', 'must be a string or a record of per-language strings');
    }
  }
  if (cfg.notesLang !== undefined && typeof cfg.notesLang !== 'string') {
    out.error('notesLang', 'must be a string');
  }
  if (cfg.languages !== undefined) checkLanguages(cfg.languages, out);
  if (cfg.review !== undefined) checkReview(cfg.review, out);
  if (cfg.materials !== undefined) checkMaterials(cfg.materials, out);

  if (cfg.releaseTime !== undefined) {
    if (typeof cfg.releaseTime !== 'string' || !RELEASE_TIME_RE.test(cfg.releaseTime)) {
      out.error('releaseTime', 'must match yyyy-MM-ddTHH:mm:ssZZ (e.g. 2026-08-01T00:00:00+0800)');
    }
  }
  if (cfg.compile !== undefined) checkCompile(cfg.compile, out);

  if (cfg.phased !== undefined && (typeof cfg.phased !== 'string' || !cfg.phased || cfg.phased.length > 500)) {
    out.error('phased', 'must be a description of 1-500 characters');
  }

  // Submitting without any update notes is almost always a mistake.
  if (cfg.submit === true && cfg.notes === undefined) {
    const hasNewFeatures =
      isPlainObject(cfg.languages) &&
      Object.values(cfg.languages).some((info) => isPlainObject(info) && !!info.newFeatures);
    if (!hasNewFeatures) {
      out.warning('submit', 'submit is true but no update notes are set ("notes" or "languages.*.newFeatures")');
    }
  }
  return out.result();
}

/** Validate a `.agc/test.*` config. */
export function validateTestConfig(cfg: unknown): ConfigValidation {
  const out = new Collector();
  if (!isPlainObject(cfg)) {
    out.error('', 'config must be a plain object');
    return out.result();
  }
  unknownKeys(cfg, TEST_KEYS, '', out);
  checkAppIdOrPackage(cfg, out);
  checkFile(cfg, out);
  checkCnMainland(cfg.cnMainland, out);

  for (const key of ['releaseType', 'testType', 'distributeMode', 'installLimit'] as const) {
    if (cfg[key] !== undefined && typeof cfg[key] !== 'number') {
      out.error(key, 'must be a number');
    }
  }
  if (cfg.desc !== undefined && typeof cfg.desc !== 'string') {
    out.error('desc', 'must be a string');
  }
  for (const key of ['submit', 'notify', 'selfCheck'] as const) {
    if (cfg[key] !== undefined && typeof cfg[key] !== 'boolean') {
      out.error(key, 'must be a boolean');
    }
  }
  for (const key of ['startTime', 'endTime'] as const) {
    if (cfg[key] !== undefined && typeof cfg[key] !== 'string' && typeof cfg[key] !== 'number') {
      out.error(key, 'must be epoch milliseconds or an ISO 8601 date');
    }
  }
  if (cfg.review !== undefined) checkReview(cfg.review, out);
  for (const key of ['groupIds', 'countries'] as const) {
    const value = cfg[key];
    if (value !== undefined && !(Array.isArray(value) && value.every((v) => typeof v === 'string' && v))) {
      out.error(key, 'must be an array of non-empty strings');
    }
  }
  if (cfg.compile !== undefined) checkCompile(cfg.compile, out);
  if (cfg.site !== undefined && typeof cfg.site !== 'string') {
    out.error('site', 'must be a string');
  }
  // Cross-field rules assume well-typed fields.
  if (!out.errors.length) {
    for (const issue of findTestConfigIssues(cfg as unknown as TestConfig)) out.error(issue.path, issue.message);
  }
  return out.result();
}
