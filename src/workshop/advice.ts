import { dialsOf, type DialValue, type Numbers } from 'furnicrazy-core/content';
import { restore, turnTo } from '../tuning/change.ts';
import { reachOf, rulesFor, type Slot } from '../tuning/measure.ts';
import type { Oddity } from '../tuning/oddities.ts';
import { digits, stepped } from './typing.ts';

/** Numbers that say how far an attack goes. */
const FAR = /^(attack|skill)\..*\.(range|length|grow|dash|reach|far)$/;
/** Numbers that never change how far it goes. */
const NEVER = /\.(damage|knock|again|reachUp|reachDown|cooldown|stays)$/;
/** Metres that count as farther. */
const FARTHER = 0.05;
const STEPS = 5;
const MOST_NAMED = 3;

/** Lets the page answer in between: trying everything out takes a moment on a phone. */
const breathe = () => new Promise((r) => setTimeout(r, 0));

/**
 * For every distance that was turned up without the attack getting any farther: what would help instead. Found by
 * turning every other number of the attack a little and trying it out.
 */
export async function adviceFor(id: string, numbers: Numbers, before: Numbers, stop: AbortSignal): Promise<Oddity[]> {
  const was = new Map(dialsOf(id, before).map((d) => [d.key, d.value]));
  const dials = dialsOf(id, numbers);
  const found: Oddity[] = [];
  for (const d of dials) {
    if (!FAR.test(d.key) || d.value <= was.get(d.key)!) continue;
    const slot = d.key.split('.')[0] as Slot;
    const reach = (n: Numbers) => reachOf(rulesFor(n), id, slot);
    const now = reach(numbers);
    if (now === 0 || now - reach(restore(numbers, before, id, d.key)) > FARTHER) continue;
    const others = dials.filter((o) => o.key.startsWith(`${slot}.`) && o.key !== d.key && !NEVER.test(o.key));
    const helpful: { dial: DialValue; gain: number }[] = [];
    for (const dial of others) {
      await breathe();
      if (stop.aborted) return [];
      const more = stepped(dial.value, STEPS, dial);
      const gain = more > dial.value ? reach(turnTo(numbers, id, dial.key, more)) - now : 0;
      if (gain >= FARTHER) helpful.push({ dial, gain });
    }
    helpful.sort((a, b) => b.gain - a.gain);
    const named = helpful.slice(0, MOST_NAMED).map((h) => nameAmong(h.dial, dials, slot));
    const text = `真的打得到多遠沒有變，還是 ${digits(Number(now.toFixed(2)))} 公尺。${named.length > 0 ? `要更遠，可以調${named.join('、')}。` : ''}`;
    found.push({ keys: [d.key], text });
  }
  return found;
}

/** With the part it belongs to only where another one is called the same. */
function nameAmong(dial: DialValue, all: DialValue[], slot: Slot): string {
  const isShared = all.some((d) => d !== dial && d.name === dial.name && !d.rare && d.key.startsWith(`${slot}.`));
  return isShared && dial.part ? `「${dial.part}」的${dial.name}` : `「${dial.name}」`;
}
