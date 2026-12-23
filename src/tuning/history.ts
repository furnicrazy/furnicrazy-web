import { known, type Numbers } from 'furnicrazy-core/content';
import { take } from './published.ts';

const REPOSITORY = 'beethoreven/furnicrazy-core';
const FILE = 'content/tuning.json';
/** Where the owner puts new numbers. Only who may write to the repository can save there. */
export const EDIT_ADDRESS = `https://github.com/${REPOSITORY}/edit/main/${FILE}`;
export const HISTORY_ADDRESS = `https://github.com/${REPOSITORY}/commits/main/${FILE}`;

/** One time the published numbers were changed. */
export interface Release {
  id: string;
  /** ISO time. */
  at: string;
  /** What was written about it. */
  note: string;
}

async function ask(address: string): Promise<Response> {
  // Right after publishing, what the browser remembers is out of date.
  const response = await fetch(address, { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return response;
}

/** Newest first. Throws if GitHub does not answer, or was asked too often. */
export async function releases(): Promise<Release[]> {
  const response = await ask(`https://api.github.com/repos/${REPOSITORY}/commits?path=${FILE}&per_page=30`);
  const commits = (await response.json()) as { sha: string; commit: { message: string; committer: { date: string } } }[];
  return commits.map(({ sha, commit }) => ({ id: sha, at: commit.committer.date, note: commit.message.split('\n')[0]!.trim() }));
}

const fileOf = async ({ id }: Release) => (await ask(`https://raw.githubusercontent.com/${REPOSITORY}/${id}/${FILE}`)).text();

/** The numbers as they were published then, even if some of them would not be allowed any more. */
export async function numbersOf(release: Release): Promise<Numbers> {
  const { numbers } = JSON.parse(await fileOf(release)) as { numbers?: Numbers };
  if (!numbers || typeof numbers !== 'object') throw new Error('not a tuning');
  return known(numbers);
}

/** Reads the newest numbers past every cache, right after they were published. */
export async function catchUp(): Promise<Release[]> {
  const all = await releases();
  if (all[0]) take(await fileOf(all[0]), true);
  return all;
}
