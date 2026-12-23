import { known, readPublished, withNames, type Numbers } from 'furnicrazy-core/content';
import { signal } from '@preact/signals';
import { keep, recall } from '../kept.ts';
import { publishedProblem, take } from './published.ts';

const REPOSITORY = 'beethoreven/furnicrazy-core';
const FILE = 'content/tuning.json';
/** Where the owner puts new numbers. Only who may write to the repository can save there. */
export const EDIT_ADDRESS = `https://github.com/${REPOSITORY}/edit/main/${FILE}`;
export const HISTORY_ADDRESS = `https://github.com/${REPOSITORY}/commits/main/${FILE}`;
/** Told by GitHub, which knows nothing of numbers. */
const USUAL_NOTE = /^(Update|Create) tuning\.json$/;
/** One more is asked for, to tell what the last of them changed. */
export const MOST_LISTED = 30;
/** How many are looked through for the last good one. */
const MOST_BACK = 10;

/** One time the published numbers were changed. */
export interface Release {
  id: string;
  /** ISO time. */
  at: string;
  /** What was written about it, if anything was. */
  note: string;
}

async function ask(address: string): Promise<Response> {
  // Right after publishing, what the browser remembers is out of date.
  const response = await fetch(address, { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return response;
}

/** Newest first. Throws if GitHub does not answer, or was asked too often. */
async function releases(): Promise<Release[]> {
  const response = await ask(`https://api.github.com/repos/${REPOSITORY}/commits?path=${FILE}&per_page=${MOST_LISTED + 1}`);
  const commits = (await response.json()) as { sha: string; commit: { message: string; committer: { date: string } } }[];
  return commits.map(({ sha, commit }) => {
    const note = commit.message.split('\n')[0]!.trim();
    return { id: sha, at: commit.committer.date, note: USUAL_NOTE.test(note) ? '' : note };
  });
}

const STORE = 'furnicrazy.releases';
type Files = Record<string, string>;
/** The files of earlier versions, by version: they never change. */
const files = signal<Files>((recall(STORE) as Files | null) ?? {});
async function fileOf(id: string): Promise<string> {
  const known = files.peek()[id];
  if (known !== undefined) return known;
  const text = await (await ask(`https://raw.githubusercontent.com/${REPOSITORY}/${id}/${FILE}`)).text();
  files.value = { ...files.peek(), [id]: text };
  return text;
}
/** Reads the files of these versions, as far as they are not there yet. Those of others are forgotten. */
export async function readFiles(list: Release[]) {
  await Promise.all(list.map((r) => fileOf(r.id)));
  files.value = Object.fromEntries(list.map((r) => [r.id, files.peek()[r.id]!]));
  keep(STORE, files.peek());
}

export interface Edition {
  /** As they were published then, even if some of them would not be allowed any more; null if there are none. */
  numbers: Numbers | null;
  /** Whether the game would use them now. */
  isGood: boolean;
  /** How many of them the game does not have any more. */
  lost: number;
}
const count = (numbers: Numbers) => Object.values(numbers).reduce((sum, values) => sum + Object.keys(values).length, 0);
/** How many of these numbers the game does not have any more. */
export const lostOf = (numbers: Numbers) => count(withNames(numbers)) - count(known(numbers));
/** Undefined until its file has been read. */
export function editionOf({ id }: Release): Edition | undefined {
  const text = files.value[id];
  if (text === undefined) return undefined;
  try {
    const { numbers } = JSON.parse(text) as { numbers?: Numbers };
    if (!numbers || typeof numbers !== 'object') throw new Error('not a tuning');
    return { numbers: known(numbers), isGood: readPublished(text).numbers !== null, lost: lostOf(numbers) };
  } catch {
    return { numbers: null, isGood: false, lost: 0 };
  }
}

/** Reads the newest numbers past every cache. If there is a mistake in them, those before count, like in the game. */
export async function catchUp(): Promise<Release[]> {
  const all = await releases();
  let problem: string[] | null = null;
  for (const { id } of all.slice(0, MOST_BACK)) {
    if (take(await fileOf(id), true)) break;
    problem ??= publishedProblem.peek();
  }
  if (problem) publishedProblem.value = problem;
  return all;
}
