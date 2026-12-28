import { signal } from '@preact/signals';
import { known, PUBLISHED, readPublished, type Numbers } from 'furnicrazy-core/content';
import { keep, recall } from '../kept.ts';

/** Where the numbers that everybody plays with are kept. The game server reads the same file. */
const ADDRESS = 'https://raw.githubusercontent.com/beethoreven/furnicrazy-core/main/content/tuning.json';

const STORE = 'furnicrazy.published';
/** For this long after a change, the address above may still give the numbers from before it. */
const BEHIND_MS = 5 * 60_000;

/** What was kept may be damaged, or from another version: only what belongs to somebody counts. */
export const ownersIn = (kept: unknown): Numbers =>
  Object.fromEntries(Object.entries(kept ?? {}).filter(([, values]) => values !== null && typeof values === 'object'));
/** The same without what this page does not know. */
export const soundNumbers = (kept: unknown): Numbers => known(ownersIn(kept));

function lastRead(): { numbers: Numbers; sureUntil: number } {
  const { numbers, sureUntil } = (recall(STORE) ?? {}) as { numbers?: Numbers; sureUntil?: number };
  return { numbers: numbers && typeof numbers === 'object' ? soundNumbers(numbers) : PUBLISHED, sureUntil: Number(sureUntil) || 0 };
}
const kept = lastRead();
let { sureUntil } = kept;

/** The numbers that everybody plays with, as far as this page knows: those read last, or else those that came with it. */
export const published = signal(kept.numbers);
/** What is wrong with the published file, so that it is not used; null if it could not be read at all. */
export const publishedProblem = signal<string[] | null>([]);
/** Numbers in it that this page does not know. */
export const publishedUnknown = signal<string[]>([]);

/**
 * Takes over a published file, unless something in it is not allowed: the game does the same. `isNewest` if it is
 * certain that nothing newer has been published.
 */
export function take(text: string, isNewest = false): boolean {
  const read = readPublished(text);
  if (!read.numbers) {
    publishedProblem.value = read.issues;
    return false;
  }
  publishedProblem.value = [];
  publishedUnknown.value = read.skipped;
  if (isNewest) sureUntil = Date.now() + BEHIND_MS;
  const isOther = JSON.stringify(read.numbers) !== JSON.stringify(published.peek());
  if (isOther || isNewest) keep(STORE, { numbers: read.numbers, sureUntil });
  if (isOther) published.value = read.numbers;
  return true;
}

// Every tab works from the same published numbers. If one of them still had older ones, putting a number back to what it was
// before would look like no change there, and be lost.
if (typeof addEventListener === 'function') {
  addEventListener('storage', (e) => {
    if (e.key !== STORE) return;
    const theirs = lastRead();
    if (theirs.sureUntil < sureUntil) return;
    ({ sureUntil } = theirs);
    if (JSON.stringify(theirs.numbers) !== JSON.stringify(published.peek())) published.value = theirs.numbers;
  });
}

/** Looks for newer ones. */
export async function readNewest(): Promise<void> {
  if (Date.now() < sureUntil) return;
  try {
    const response = await fetch(ADDRESS, { signal: AbortSignal.timeout(8000) });
    // Meanwhile GitHub itself may have said what is newest.
    if (Date.now() < sureUntil) return;
    if (response.ok) take(await response.text());
    // Without a file, nothing has been published yet.
    else publishedProblem.value = response.status === 404 ? [] : null;
  } catch {
    publishedProblem.value = null;
  }
}
