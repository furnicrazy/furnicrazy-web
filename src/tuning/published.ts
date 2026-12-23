import { signal } from '@preact/signals';
import { PUBLISHED, readPublished } from 'furnicrazy-core/content';

/** Where the numbers that everybody plays with are kept. The game server reads the same file. */
const ADDRESS = 'https://raw.githubusercontent.com/beethoreven/furnicrazy-core/main/content/tuning.json';

/** The numbers that everybody plays with: those that came with the page, until newer ones have been read. */
export const published = signal(PUBLISHED);

/** Looks for newer ones. Returns whether they could be read. */
export async function readNewest(): Promise<boolean> {
  try {
    const response = await fetch(ADDRESS, { signal: AbortSignal.timeout(8000) });
    const read = response.ok ? readPublished(await response.text()) : null;
    if (read) published.value = read.numbers;
    return read !== null;
  } catch {
    return false;
  }
}
