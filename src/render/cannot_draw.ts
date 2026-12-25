import { signal } from '@preact/signals';

/** Whether this browser has failed to draw in three dimensions. Everything that is only text still works. */
export const cannotDraw = signal(false);

/** Runs whatever needs it, or returns null where the browser cannot. */
export function drawing<T>(work: () => T): T | null {
  try {
    return work();
  } catch (error) {
    console.error(error);
    cannotDraw.value = true;
    return null;
  }
}
