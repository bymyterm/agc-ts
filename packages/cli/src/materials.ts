import type { MaterialValue, ReleaseMaterials } from './config-schema';

/** Unwrap a {@link MaterialValue} into its files and AGC `showType` (0 portrait, 1 landscape). */
export function unwrapMaterial<T>(value: MaterialValue<T>): { files: T; showType: number } {
  if (typeof value === 'object' && value !== null && !Array.isArray(value) && 'files' in value) {
    const wrapped = value as { files: T; landscape?: boolean };
    return { files: wrapped.files, showType: wrapped.landscape ? 1 : 0 };
  }
  return { files: value as T, showType: 0 };
}

/**
 * AGC rejects an app-file-info update where screenshots and intro videos for
 * the same language/device have different orientations — the doc's rule names
 * those two lists — so catch it client-side. Recommendation material
 * (rcmdVideo/rcmdPics) is exempt: it is inherently 4:3 landscape and AGC does
 * not hold it to this rule.
 *
 * Returns one message per conflicting language/device (empty = no conflict);
 * the release workflow throws on the first via {@link assertMaterialOrientations}.
 */
export function findMaterialOrientationConflicts(materials: ReleaseMaterials): string[] {
  const conflicts: string[] = [];
  const showTypeByTarget = new Map<string, { showType: number; label: string }>();
  const note = (map: Record<string, Record<number | string, MaterialValue<unknown>>> | undefined, label: string) => {
    for (const [lang, byDevice] of Object.entries(map ?? {})) {
      for (const [deviceType, raw] of Object.entries(byDevice)) {
        const { showType } = unwrapMaterial(raw);
        const key = `${lang}/${deviceType}`;
        const prev = showTypeByTarget.get(key);
        if (prev && prev.showType !== showType) {
          const name = (s: number) => (s ? 'landscape' : 'portrait');
          conflicts.push(
            `Mixed orientations for ${key}: ${label} is ${name(showType)} but ${prev.label} is ${name(prev.showType)}. ` +
              'AGC requires materials updated together for one language/device to share an orientation.',
          );
        } else {
          showTypeByTarget.set(key, { showType, label });
        }
      }
    }
  };
  note(materials.screenshots, 'screenshots');
  note(materials.introVideos, 'introVideos');
  return conflicts;
}

/** Throw on the first orientation conflict — see {@link findMaterialOrientationConflicts}. */
export function assertMaterialOrientations(materials: ReleaseMaterials): void {
  const [first] = findMaterialOrientationConflicts(materials);
  if (first) throw new Error(first);
}
