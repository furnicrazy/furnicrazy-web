import { signal } from '@preact/signals';
import { sceneSchema, type SceneFile } from 'furnicrazy-core';
import { keep, recall } from '../kept.ts';

const STORE = 'furnicrazy.house';

/**
 * A house file as long as nothing is missing from it, or null. Numbers that are too large or too small are no reason: so is
 * every house now and then while it is being drawn.
 */
export function wholeHouse(file: unknown): SceneFile | null {
  const parsed = sceneSchema.safeParse(file);
  if (parsed.success) return file as SceneFile;
  const isMissing = parsed.error.issues.some(
    ({ code, path }) =>
      code === 'invalid_type' || (code === 'too_small' && (path.length > 1 ? typeof valueAt(file, path) === 'object' : path[0] === 'storeys')),
  );
  return isMissing ? null : (file as SceneFile);
}
const valueAt = (file: unknown, path: PropertyKey[]) => path.reduce<unknown>((value, key) => (value as Record<PropertyKey, unknown> | null)?.[key], file);

const read = () => wholeHouse(recall(STORE));

/** The house that was drawn in this browser, if there is one. Also follows what is drawn in another tab. */
export const drawnHouse = signal(read());
if (typeof addEventListener === 'function') {
  addEventListener('storage', (e) => {
    if (e.key === STORE) drawnHouse.value = read();
  });
}

/** False if the browser did not keep it. */
export function keepHouse(file: SceneFile): boolean {
  drawnHouse.value = file;
  return keep(STORE, file);
}
