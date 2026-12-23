import { signal } from '@preact/signals';
import type { SceneFile } from 'furnicrazy-core';

const STORE = 'furnicrazy.house';

function read(): SceneFile | null {
  try {
    const file: unknown = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    return file && typeof file === 'object' && 'format' in file ? (file as SceneFile) : null;
  } catch {
    return null;
  }
}

/** The house that was drawn in this browser, if there is one. Also follows what is drawn in another tab. */
export const drawnHouse = signal(read());
addEventListener('storage', (e) => {
  if (e.key === STORE) drawnHouse.value = read();
});

export function keepHouse(file: SceneFile) {
  drawnHouse.value = file;
  try {
    localStorage.setItem(STORE, JSON.stringify(file));
    return true;
  } catch {
    return false;
  }
}
