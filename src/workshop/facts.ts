import { fitsBeneath } from 'furnicrazy-core';
import { allFurniture, allObjects, COMMON, dialsOf, readyFurniture, SHARED, type Dial, type Numbers } from 'furnicrazy-core/content';
import { ownerName } from '../tuning/change.ts';
import { measure, outline, rulesFor, type Measured, type Outline, type Strike } from '../tuning/measure.ts';
import { usesToBreak } from '../tuning/oddities.ts';
import { digits } from './typing.ts';

/** Something that all the numbers together come to, in words. */
export interface Fact {
  name: string;
  about: string;
  text: string;
  unit?: string;
}
/** One set of numbers, and what it comes to for one piece of furniture. */
export interface Tried {
  numbers: Numbers;
  measured: Measured;
}
export const tryOut = (numbers: Numbers, id: string): Tried => ({ numbers, measured: measure(rulesFor(numbers), id) });

const remembered = new WeakMap<Numbers, { name: string; attack: Outline }[]>();
/** Every finished piece with its attack. */
export function attackersOf(numbers: Numbers) {
  let list = remembered.get(numbers);
  if (!list) {
    const rules = rulesFor(numbers);
    list = readyFurniture().flatMap((id) => {
      const attack = outline(rules, id, 'attack');
      return attack ? [{ name: ownerName(id), attack }] : [];
    });
    remembered.set(numbers, list);
  }
  return list;
}

const brief = (v: number) => digits(Number(v.toFixed(2)));
/** A few numbers as one: 「5」 if they agree, 「4～5」 otherwise. */
const span = (values: number[]) => [...new Set([Math.min(...values), Math.max(...values)])].map(brief).join('～');

const things = allObjects.map((o) => ({ name: o.name, height: o.rules.top / 100, stand: o.rules.stand })).toSorted((a, b) => a.height - b.height);
const UPSTAIRS = { name: '二樓', height: 2.6 };
const listed = (list: { name: string }[], otherwise: string) => list.map((t) => t.name).join('、') || otherwise;
const climbable = (up: number) => listed(things.filter((t) => t.stand && t.height <= up + 1e-6), '沒有'); // prettier-ignore

/** Some attacks are wider at close quarters than farther off. */
const spreadOf = ({ spread, spreadNear }: Strike) => (Math.abs(spread - spreadNear) < 6 ? String(spread) : `貼身 ${spreadNear}，遠一點 ${spread}`);

/** Who can be hit from where, when one stands higher than the other. */
function ofLevels(numbers: Numbers, id: string, slot: 'attack' | 'skill'): Fact[] {
  const dials = dialsOf(id, numbers).filter((d) => d.key.startsWith(`${slot}.`));
  // What only draws somebody in hurts nobody.
  const hurting = dials.filter((d) => d.key.endsWith('.damage') && d.value > 0).map((d) => d.key.replace(/damage$/, ''));
  const most = (which: string) => Math.max(0, ...dials.filter((d) => hurting.some((h) => d.key === h + which)).map((d) => d.value));
  if (hurting.length === 0) return [];
  return [
    { name: '站在地板上，打得到上面的人', about: '對方站在這些東西上面', text: climbable(most('reachUp')) },
    { name: '站在上面，打得到地板上的人', about: '自己站在這些東西上面', text: climbable(most('reachDown')) },
  ];
}

function ofStrike(s: Strike, hp: number): Fact[] {
  const { damage } = s;
  const again = { name: '多久能再用', about: '從按下到可以再按', text: brief(s.again), unit: '秒' };
  const moving: Fact[] = [
    ...(s.draws > 0 ? [{ name: '吸得到多遠', about: '從身體前緣算起，對方在這個距離內會被吸過來', text: brief(s.draws), unit: '公尺' }] : []),
    ...(s.shoves >= 0.05 ? [{ name: '把對方推開多遠', about: '對方站在正前方不動', text: brief(s.shoves), unit: '公尺' }] : []),
    { name: '邊走邊用，會前進多遠', about: '從按下到收招完，一直按著方向鍵', text: brief(s.walks), unit: '公尺' },
  ];
  if (damage <= 0) return [again, ...moving];
  return [
    { name: '真的打得到多遠', about: '從身體前緣算起，對方站著不動', text: brief(s.reach), unit: '公尺' },
    { name: '打得到的角度', about: '以正前方為中心，對方在這個角度裡才會受傷', text: spreadOf(s), unit: '度' },
    { name: '逃不掉的距離', about: '你一直往前追，對方看到預備動作才閃，離這麼近的話往哪邊閃都會被打到', text: brief(s.inescapable), unit: '公尺' },
    ...moving,
    { name: '用一次的傷害', about: '對方站在前面不動，一次總共受到多少', text: brief(damage) },
    { name: '幾次打壞一件', about: `每次都打中，打壞血量 ${brief(hp)} 的傢俱要用幾次`, text: String(usesToBreak(damage, hp)!.uses), unit: '次' },
    { name: '按下後多久打到', about: '對方就站在正前方的時候', text: brief(s.startsAfter!), unit: '秒' },
    again,
  ];
}

/** For whoever can go beneath other furniture. */
function ofDiving(numbers: Numbers, id: string): Fact[] {
  const rules = rulesFor(numbers);
  const under = rules.actions[rules.kinds[id]!.slots.skill ?? '']?.phases.find((p) => p.under);
  if (!under) return [];
  const { size } = allFurniture.find((f) => f.id === id)!;
  const covers = allFurniture.filter((f) => f.ready && fitsBeneath(size, f.size));
  return [{ name: '鑽得進去的', about: '比它高出 10 公分以上的傢俱，真的假的都可以', text: listed(covers, '沒有') }];
}

/** What a number is about: one part of the abilities, or a whole attack. */
export const topicOf = ({ group, part }: Dial) => (group === COMMON && part ? part : group);

/** By topic: what its numbers come to. */
export const FACTS: Record<string, (tried: Tried, id: string) => Fact[]> = {
  攻擊: ({ measured, numbers }, id) =>
    measured.attack ? [...ofStrike(measured.attack, valueOf(numbers, SHARED, 'hp')), ...ofLevels(numbers, id, 'attack')] : [],
  特殊攻擊({ measured, numbers }, id) {
    if (!measured.skill) return [];
    const climb = dialsOf(id, numbers).find((d) => d.key.startsWith('skill.') && d.key.endsWith('climb'))?.value;
    return [
      ...ofStrike(measured.skill, valueOf(numbers, SHARED, 'hp')),
      ...ofLevels(numbers, id, 'skill'),
      ...(climb === undefined ? [] : [{ name: '跳得上去的東西', about: '從地板上', text: climbable(climb) }]),
      ...ofDiving(numbers, id),
    ];
  },
  移動: ({ measured, numbers }, id) => [
    { name: '走 5 公尺', about: '在空地上', text: brief(measured.walk), unit: '秒' },
    { name: '轉半圈', about: '往反方向走的時候', text: brief(180 / valueOf(numbers, id, 'turn')), unit: '秒' },
    { name: '不用跳就上得去的東西', about: '從地板上', text: climbable(valueOf(numbers, id, 'stepUp')) },
  ],
  身體({ measured, numbers }, id) {
    const hp = valueOf(numbers, id, 'hp');
    const uses = attackersOf(numbers).flatMap((a) => usesToBreak(a.attack.damage, hp)?.uses ?? []);
    return [
      { name: '挨幾次攻擊會壞', about: '被做好的傢俱用普通攻擊打中', ...(uses.length > 0 ? { text: span(uses), unit: '次' } : { text: '不會壞' }) },
      { name: '推著別人走多快', about: '推一件一般的傢俱', text: brief(measured.pushes), unit: '公尺／秒' },
      { name: '被人推著走多快', about: '被一件一般的傢俱推', text: brief(measured.pushed), unit: '公尺／秒' },
    ];
  },
  躲藏和拉門: ({ numbers }, id) => [
    {
      name: '躲好之前，別人走得到',
      about: '躲到一半會被看見，這段時間別人用一般速度能走多遠',
      text: brief(valueOf(numbers, id, 'hideSeconds') * valueOf(numbers, SHARED, 'speed')),
      unit: '公尺',
    },
    { name: '拉開一半的門', about: '一直按住', text: brief(valueOf(numbers, id, 'doorSeconds') / 2), unit: '秒' },
  ],
  視野({ numbers }, id) {
    const [sight, eye] = [valueOf(numbers, id, 'sight'), valueOf(numbers, id, 'eye')];
    return [
      { name: '看到人走過來，多久會到身邊', about: '對方用一般的走路速度', text: brief(sight / valueOf(numbers, SHARED, 'speed')), unit: '秒' },
      { name: '視線越得過的東西', about: '比眼睛低的東西，只擋住它後面的一小段', text: listed(things.filter((t) => t.height < eye), '沒有') }, // prettier-ignore
    ];
  },
  跳: ({ numbers }, id) => [
    { name: '跳得上去的東西', about: '從地板上', text: climbable(Math.max(valueOf(numbers, id, 'jump.climb'), valueOf(numbers, id, 'stepUp'))) },
  ],
  摔下來({ numbers }, id) {
    const [safe, dizzy] = [valueOf(numbers, id, 'safeFall'), valueOf(numbers, id, 'dizzySeconds')];
    const during = ({ attack: a }: { attack: Outline }) =>
      a.startsAfter === null || dizzy < a.startsAfter ? 0 : 1 + Math.floor((dizzy - a.startsAfter) / a.again);
    return [
      { name: '從哪裡掉下來會暈', about: '掉到地板上', text: listed([...things.filter((t) => t.stand), UPSTAIRS].filter((t) => t.height > safe), '都不會') }, // prettier-ignore
      { name: '暈倒時會多挨幾次', about: '對方就在旁邊，一直用普通攻擊', text: span(attackersOf(numbers).map(during)), unit: '次' },
    ];
  },
};
const valueOf = (numbers: Numbers, owner: string, key: string) => dialsOf(owner, numbers).find((d) => d.key === key)?.value ?? 0;
