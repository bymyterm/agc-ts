/**
 * Library entry for `@byterm/agc-cli` — the typed helpers and config types consumed by
 * `.agc/release.ts` / `.agc/test.ts`.
 *
 * ```ts
 * import { defineRelease } from '@byterm/agc-cli';
 * export default defineRelease({ packageName: 'com.example.app', file: './entry.app' });
 * ```
 */
export { defineRelease, defineTest } from './config-schema';
export type {
  ReleaseConfig,
  TestConfig,
  ReleaseMaterials,
  ReleaseNotes,
  CompileWaitConfig,
  LangDeviceFiles,
} from './config-schema';
