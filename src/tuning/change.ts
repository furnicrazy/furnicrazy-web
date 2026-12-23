import { allFurniture, allNpcs, dialsOf, SHARED, tuningOwners, type DialValue, type Numbers } from 'furnicrazy-core/content';

/** Everything here works on plain copies: what is passed in stays as it is. */

export const ownerName = (owner: string) => (owner === SHARED ? '所有傢俱共用' : ([...allFurniture, ...allNpcs].find((c) => c.id === owner)?.name ?? owner));

const valueOf = (numbers: Numbers, owner: string, key: string) => numbers[owner]?.[key];

/** Sets one number, or takes it away with `undefined`, so that it has its usual value again. */
function put(numbers: Numbers, owner: string, key: string, value: number | undefined): Numbers {
  const values = { ...numbers[owner] };
  if (value === undefined) delete values[key];
  else values[key] = value;
  const { [owner]: _, ...others } = numbers;
  return Object.keys(values).length > 0 ? { ...others, [owner]: values } : others;
}

/** Takes one number back to what is published: its value there, or none of its own. */
export const restore = (draft: Numbers, published: Numbers, owner: string, key: string) => put(draft, owner, key, valueOf(published, owner, key));

/** Gives up the number's own value, so that it follows the shared one or its file. */
export const release = (draft: Numbers, owner: string, key: string) => put(draft, owner, key, undefined);

/** Turns one number. Turned back to where it would be without the change, it counts as not changed at all. */
export function turnTo(draft: Numbers, published: Numbers, owner: string, key: string, value: number): Numbers {
  const untouched = restore(draft, published, owner, key);
  const there = dialsOf(owner, untouched).find((d) => d.key === key)?.value;
  return there === value ? untouched : put(draft, owner, key, value);
}

export interface Difference {
  owner: string;
  dial: DialValue;
  from: number;
  to: number;
  /** Whether it follows the shared number before and after. */
  followed: boolean;
  follows: boolean;
}
/** What somebody would notice who goes from one set of numbers to another. A number that only follows a changed shared one is not listed. */
export function differences(before: Numbers, after: Numbers): Difference[] {
  return tuningOwners().flatMap((owner) => {
    const keys = new Set([...Object.keys(before[owner] ?? {}), ...Object.keys(after[owner] ?? {})]);
    if (keys.size === 0) return [];
    const was = new Map(dialsOf(owner, before).map((d) => [d.key, d]));
    return dialsOf(owner, after)
      .filter((d) => keys.has(d.key) && valueOf(before, owner, d.key) !== valueOf(after, owner, d.key))
      .map((dial) => ({ owner, dial, from: was.get(dial.key)!.value, to: dial.value, followed: was.get(dial.key)!.follows, follows: dial.follows }));
  });
}

/**
 * Moves a draft on to newer published numbers: whatever was changed in the draft stays, everything else is taken over.
 * `clashes` names the numbers that were changed on both sides, to different values.
 */
export function rebase(draft: Numbers, basedOn: Numbers, published: Numbers): { numbers: Numbers; clashes: { owner: string; key: string }[] } {
  let numbers: Numbers = {};
  const clashes: { owner: string; key: string }[] = [];
  for (const owner of new Set([draft, basedOn, published].flatMap((n) => Object.keys(n)))) {
    for (const key of new Set([draft, basedOn, published].flatMap((n) => Object.keys(n[owner] ?? {})))) {
      const [mine, base, theirs] = [draft, basedOn, published].map((n) => valueOf(n, owner, key));
      if (mine !== base && theirs !== base && mine !== theirs) clashes.push({ owner, key });
      numbers = put(numbers, owner, key, mine === base ? theirs : mine);
    }
  }
  return { numbers, clashes };
}

/** The file that is published or kept: always in the same order, so that two versions can be compared line by line. */
export function toFile(name: string, numbers: Numbers): string {
  const sorted = Object.fromEntries(
    tuningOwners()
      .filter((owner) => numbers[owner])
      .map((owner) => [
        owner,
        Object.fromEntries(
          dialsOf(owner)
            .filter((d) => d.key in numbers[owner]!)
            .map((d) => [d.key, numbers[owner]![d.key]]),
        ),
      ]),
  );
  return `${JSON.stringify({ format: 'tuning', formatVersion: 1, name, numbers: sorted }, null, 2)}\n`;
}
