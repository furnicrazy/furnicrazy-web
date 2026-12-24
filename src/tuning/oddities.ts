import type { DialValue } from 'furnicrazy-core/content';
import { REACTION_SECONDS, type Measured, type Outline } from './measure.ts';

/** Something that is allowed, but probably not meant. */
export interface Oddity {
  /** The numbers it comes from; it is shown at the first of them that is there. */
  keys: string[];
  text: string;
}

const COUNTER_HEIGHT = 0.9;
/** If it takes longer than this to break somebody who only stands there, matches do not come to an end. */
const ENDLESS_SECONDS = 60;

export interface Around {
  /** How far the picture reaches. */
  framed: number;
  /** What ordinary furniture has. */
  hp: number;
  speed: number;
  /** How many times as heavy it is as what shoves and pulls are counted for. */
  weight: number;
  /** How fast the adult runs. */
  adult: number;
  /** Every finished piece with its attack. */
  attackers: { name: string; attack: Outline }[];
}

/** How many uses break somebody, and from what damage on it would be one fewer. */
export function usesToBreak(damage: number, hp: number): { uses: number; fewerFrom: number | null } | null {
  if (damage <= 0) return null;
  const uses = Math.ceil(hp / damage);
  return { uses, fewerFrom: uses > 1 ? Math.ceil(hp / (uses - 1)) : null };
}
/** Seconds to break somebody who only stands there; infinite if it never hurts. */
export function secondsFor({ damage, startsAfter, again }: Outline, hp: number): number {
  const needed = usesToBreak(damage, hp);
  return needed ? (startsAfter ?? 0) + (needed.uses - 1) * again : Infinity;
}

/** For furniture and for the numbers it shares. */
export function odditiesOf(dials: DialValue[], measured: Measured | null, { framed, hp, speed, weight, adult, attackers }: Around, isShared = false): Oddity[] {
  const value = (key: string) => dials.find((d) => d.key === key)?.value;
  const odd: Oddity[] = [];
  const sight = value('sight');
  for (const slot of ['attack', 'skill'] as const) {
    const strike = isShared ? null : measured?.[slot];
    const windup = value(`${slot}.windup.seconds`);
    const harm = dials.filter((d) => d.key.startsWith(`${slot}.`) && d.key.endsWith('.damage'));
    const hurts = harm.filter((d) => d.value > 0).map((d) => d.key);
    if (hurts.length > 0 && windup !== undefined && windup < REACTION_SECONDS) {
      odd.push({ keys: [`${slot}.windup.seconds`], text: `預備不到 ${REACTION_SECONDS} 秒，對方幾乎來不及躲。` });
    }
    for (const d of dials) {
      if (d.key.startsWith(`${slot}.`) && d.key.endsWith('.pull') && d.value / weight >= speed) {
        odd.push({ keys: [d.key], text: `吸得比一般傢俱走路（${speed}）還快，被吸住就走不掉。` });
      }
    }
    if (slot === 'attack' && harm.length > 0 && hurts.length === 0) odd.push({ keys: harm.map((d) => d.key).reverse(), text: '傷害都是 0，打不壞任何人。' });
    if (!strike) continue;
    if (hurts.length > 0 && strike.damage === 0) odd.push({ keys: hurts, text: '照現在的數字，站在正前方也打不到人。' });
    if (sight !== undefined && strike.reach > sight) odd.push({ keys: ['sight', ...hurts], text: '打得到的地方，比看得到的還遠。' });
    if (strike.damage > 0 && strike.again - strike.lasts < 0.15) odd.push({ keys: [`${slot}.cooldown`], text: '幾乎沒有冷卻，可以一直打不停。' });
    const needed = secondsFor(strike, hp);
    if (slot === 'attack' && Number.isFinite(needed) && needed > ENDLESS_SECONDS) {
      const why = strike.again > ENDLESS_SECONDS / 5 ? [`${slot}.cooldown`, ...hurts] : hurts;
      odd.push({ keys: why, text: `對方站著不動，也要 ${Math.round(needed)} 秒才打得壞。` });
    }
  }
  const own = value('hp');
  if (own !== undefined && attackers.length > 0) {
    const needed = attackers.map((a) => ({ name: a.name, seconds: secondsFor(a.attack, own) })).filter((a) => Number.isFinite(a.seconds));
    const slowest = needed.toSorted((a, b) => b.seconds - a.seconds)[0];
    const fastest = needed.toSorted((a, b) => a.seconds - b.seconds)[0];
    if (isShared && slowest && slowest.seconds > ENDLESS_SECONDS) {
      odd.push({ keys: ['hp'], text: `對方站著不動，${slowest.name}也要 ${Math.round(slowest.seconds)} 秒才打得壞。` });
    } else if (!isShared && fastest && fastest.seconds > ENDLESS_SECONDS) {
      odd.push({ keys: ['hp'], text: `站著不動讓人打，最快也要 ${Math.round(fastest.seconds)} 秒才會壞。` });
    }
  }
  if (sight !== undefined && sight > framed) odd.push({ keys: ['sight'], text: `畫面上下只到 ${framed} 公尺，再遠的地方要左右才看得到。` });
  const pace = value('speed');
  if (pace !== undefined && pace >= adult) odd.push({ keys: ['speed'], text: `跑得比大人（${adult}）還快，「寶寶在家」的大人追不到。` });
  const safeFall = value('safeFall');
  if (safeFall !== undefined && safeFall < COUNTER_HEIGHT) odd.push({ keys: ['safeFall'], text: `從流理台（${COUNTER_HEIGHT} 公尺）下來就會暈。` });
  return odd;
}

/** For the adult, who has to catch every one of these. */
export function odditiesOfAdult(speed: number, others: { name: string; speed: number }[]): Oddity[] {
  const faster = others.filter((o) => o.speed >= speed).toSorted((a, b) => b.speed - a.speed)[0];
  return faster ? [{ keys: ['speed'], text: `${faster.name}走路（${faster.speed}）比大人跑步還快，大人追不到。` }] : [];
}

/** For dogs, from which furniture has to be able to get away. */
export function odditiesOfDog(dials: DialValue[]): Oddity[] {
  const value = (key: string) => dials.find((d) => d.key === key)!.value;
  return [
    ...(value('share') >= 100 ? [{ keys: ['share'], text: '跟傢俱一樣快或更快，被追就甩不掉，只能躲到牠看不到的地方。' }] : []),
    ...(value('giveUp') <= value('sight') ? [{ keys: ['giveUp'], text: `牠看得到 ${value('sight')} 公尺，還沒追到這麼遠就放棄了。` }] : []),
    ...(['roam', 'rest'] as const).flatMap((span) =>
      value(`${span}.least`) > value(`${span}.most`) ? [{ keys: [`${span}.least`], text: '最小的比最大的還大，兩個要對調。' }] : [],
    ),
  ];
}
