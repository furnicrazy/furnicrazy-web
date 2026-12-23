import { signal } from '@preact/signals';
import type { SceneFile } from 'furnicrazy-core';
import { keep, recall } from '../kept.ts';

const STORE = 'furnicrazy.house';

function read(): SceneFile | null {
  const file = recall(STORE);
  return file && typeof file === 'object' && 'format' in file ? (file as SceneFile) : null;
}

/** The house that was drawn in this browser, if there is one. Also follows what is drawn in another tab. */
export const drawnHouse = signal(read());
addEventListener('storage', (e) => {
  if (e.key === STORE) drawnHouse.value = read();
});

export function keepHouse(file: SceneFile) {
  drawnHouse.value = file;
  return keep(STORE, file);
}
