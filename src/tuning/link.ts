import { dialsOf } from 'furnicrazy-core/content';
import type { Difference } from './change.ts';
import { draft, type Carried } from './draft.ts';

/** The changes of a draft as the end of an address: to go on with on another device, or to show to somebody. */
const MARK = '#draft?';

export const linkEnd = (list: Difference[]) => MARK + list.map(({ owner, dial: { key } }) => `${owner}.${key}=${draft.value[owner]?.[key] ?? ''}`).join('&');

/** Null if there are none. Anybody can write an address, so what is unknown or out of bounds is left out. */
export function readLink(end: string): Carried[] | null {
  if (!end.startsWith(MARK)) return null;
  return [...new URLSearchParams(end.slice(MARK.length))].flatMap(([name, text]) => {
    const [, owner, key] = /^(\w+)\.(.+)$/.exec(name) ?? [];
    const dial = owner && dialsOf(owner).find((d) => d.key === key);
    if (!dial) return [];
    const value = text === '' ? null : Number(text);
    if (value !== null && !(value >= dial.least && value <= dial.most)) return [];
    return [{ owner, key: dial.key, value }];
  });
}
