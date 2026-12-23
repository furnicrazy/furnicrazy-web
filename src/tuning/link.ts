import { dialsOf } from 'furnicrazy-core/content';
import type { Difference } from './change.ts';
import { draft, type Carried } from './draft.ts';

/** The changes of a draft as the end of an address: to go on with on another device, or to show to somebody. */
const MARK = '#draft?';

export const linkEnd = (list: Difference[]) => MARK + list.map(({ owner, dial: { key } }) => `${owner}.${key}=${draft.value[owner]?.[key] ?? ''}`).join('&');

/** Null if there are none. What this version does not know is left out. */
export function readLink(end: string): Carried[] | null {
  if (!end.startsWith(MARK)) return null;
  return [...new URLSearchParams(end.slice(MARK.length))].flatMap(([name, text]) => {
    const [, owner, key] = /^(\w+)\.(.+)$/.exec(name) ?? [];
    const value = text === '' ? null : Number(text);
    if (!owner || !key || Number.isNaN(value) || !dialsOf(owner).some((d) => d.key === key)) return [];
    return [{ owner, key, value }];
  });
}
