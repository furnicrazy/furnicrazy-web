import type { DialValue } from 'furnicrazy-core/content';
import { REACTION_SECONDS, type Measured, type Strike } from './measure.ts';

/** Something that is allowed, but probably not meant. */
export interface Oddity {
  /** The numbers it comes from; it is shown at the first of them that is there. */
  keys: string[];
  text: string;
}

const COUNTER_HEIGHT = 0.9;

export interface Around {
  /** How far the picture reaches. */
  framed: number;
  /** What ordinary furniture has. */
  hp: number;
  speed: number;
  /** How fast the adult runs. */
  adult: number;
}

/** For furniture and for the numbers it shares; nobody plays the people of the house. */
export function odditiesOf(dials: DialValue[], measured: Measured | null, { framed, hp, speed, adult }: Around): Oddity[] {
  const value = (key: string) => dials.find((d) => d.key === key)?.value;
  const odd: Oddity[] = [];
  const sight = value('sight');
  for (const slot of ['attack', 'skill'] as const) {
    const strike: Strike | null | undefined = measured?.[slot];
    const windup = value(`${slot}.windup.seconds`);
    const hurts = dials.filter((d) => d.key.startsWith(`${slot}.`) && d.key.endsWith('.damage') && d.value > 0).map((d) => d.key);
    if (hurts.length > 0 && windup !== undefined && windup < REACTION_SECONDS) {
      odd.push({ keys: [`${slot}.windup.seconds`], text: `預備不到 ${REACTION_SECONDS} 秒，對方幾乎來不及躲。` });
    }
    for (const d of dials) {
      if (d.key.startsWith(`${slot}.`) && d.key.endsWith('.pull') && d.value >= speed) {
        odd.push({ keys: [d.key], text: `吸得比一般傢俱走路（${speed}）還快，被吸住就走不掉。` });
      }
    }
    if (!strike) continue;
    if (hurts.length > 0 && strike.damage === 0) odd.push({ keys: hurts, text: '照現在的數字，站在正前方也打不到人。' });
    if (strike.damage >= hp) odd.push({ keys: hurts, text: `用一次就能打壞血量 ${hp} 的傢俱。` });
    if (sight !== undefined && strike.reach > sight) odd.push({ keys: ['sight', ...hurts], text: '打得到的地方，比看得到的還遠。' });
    if (strike.damage > 0 && strike.again - strike.lasts < 0.15) odd.push({ keys: [`${slot}.cooldown`], text: '幾乎沒有冷卻，可以一直打不停。' });
  }
  if (sight !== undefined && sight > framed) odd.push({ keys: ['sight'], text: `畫面上下只到 ${framed} 公尺，再遠的地方要左右才看得到。` });
  const own = value('speed');
  if (own !== undefined && own >= adult) odd.push({ keys: ['speed'], text: `跑得比大人（${adult}）還快，「寶寶在家」的大人追不到。` });
  const safeFall = value('safeFall');
  if (safeFall !== undefined && safeFall < COUNTER_HEIGHT) odd.push({ keys: ['safeFall'], text: `從流理台（${COUNTER_HEIGHT} 公尺）下來就會暈。` });
  return odd;
}

/** How many uses break somebody, and from what damage on it would be one fewer. */
export function usesToBreak(damage: number, hp: number): { uses: number; fewerFrom: number | null } | null {
  if (damage <= 0) return null;
  const uses = Math.ceil(hp / damage);
  return { uses, fewerFrom: uses > 1 ? Math.ceil(hp / (uses - 1)) : null };
}
