import { allFurniture, allNpcs, dialsOf, onlyChanges, SHARED, tuningOwners, type DialValue, type Numbers } from 'furnicrazy-core/content';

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

/** Gives up the number's own value, so that it follows the shared one or, in an attack, its file. */
export const release = (draft: Numbers, owner: string, key: string) => put(draft, owner, key, undefined);

/** Gives one number a value of its own, the one it has now: it no longer moves along with the shared one. */
export const detach = (draft: Numbers, owner: string, key: string) => put(draft, owner, key, dialsOf(owner, draft).find((d) => d.key === key)?.value);

/** Turns one number. Set to what it would be without a value of its own, it has none, and follows again. */
export function turnTo(draft: Numbers, owner: string, key: string, value: number): Numbers {
  const without = release(draft, owner, key);
  const there = dialsOf(owner, without).find((d) => d.key === key)?.value;
  return there === value ? without : put(draft, owner, key, value);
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
/**
 * What somebody would notice who goes from one set of numbers to another. A number that only follows a changed shared
 * one is not listed, nor a value of its own that changes nothing or is the same in both.
 */
export function differences(earlier: Numbers, later: Numbers): Difference[] {
  const [before, after] = [onlyChanges(earlier), onlyChanges(later)];
  const isKept = (owner: string, key: string) => valueOf(earlier, owner, key) !== undefined && valueOf(earlier, owner, key) === valueOf(later, owner, key);
  return tuningOwners().flatMap((owner) => {
    const keys = new Set([...Object.keys(before[owner] ?? {}), ...Object.keys(after[owner] ?? {})]);
    if (keys.size === 0) return [];
    const was = new Map(dialsOf(owner, before).map((d) => [d.key, d]));
    return dialsOf(owner, after)
      .filter((d) => keys.has(d.key) && valueOf(before, owner, d.key) !== valueOf(after, owner, d.key) && !isKept(owner, d.key))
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

/** The draft as it is to be published: without values that change nothing, unless they were published on purpose. */
export function toPublish(draft: Numbers, published: Numbers): Numbers {
  let kept = onlyChanges(draft);
  for (const [owner, values] of Object.entries(draft)) {
    for (const [key, v] of Object.entries(values)) if (valueOf(published, owner, key) === v) kept = put(kept, owner, key, v);
  }
  return kept;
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
