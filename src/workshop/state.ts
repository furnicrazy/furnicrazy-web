import { computed, effect, signal } from '@preact/signals';
import { ADULT, allFurniture, allObjects, BASE, COMMON, dialsOf, DOG, folk, SHARED, type DialValue } from 'furnicrazy-core/content';
import { changes, draft, mistakes, type Carried } from '../tuning/draft.ts';
import { readLink } from '../tuning/link.ts';
import type { Slot } from '../tuning/measure.ts';
import { odditiesOf, odditiesOfAdult, odditiesOfDog, type Oddity } from '../tuning/oddities.ts';
import { inWords } from '../tuning/problems.ts';
import { published } from '../tuning/published.ts';
import { adviceFor } from './advice.ts';
import type { Look, Move, Options } from './bench.ts';
import { attackersOf, FACTS, topicOf, tryOut, type Tried } from './facts.ts';

export type View = 'tune' | 'compare' | 'versions';
export const VIEWS: { id: View; name: string }[] = [
  { id: 'tune', name: '調數值' },
  { id: 'compare', name: '並排比較' },
  { id: 'versions', name: '版本與發布' },
];

/** Everything on the shelf, in groups. */
export const SHELF = [
  { name: '傢俱', items: [{ id: SHARED, name: '所有傢俱共用' }, ...allFurniture.map(({ id, name }) => ({ id, name }))] },
  { name: '人和狗', items: folk.map(({ id, name }) => ({ id, name })) },
  { name: '房子的東西', items: allObjects.map((o) => ({ id: o.rules.id, name: o.name })) },
];
const isOnShelf = (id: string) => SHELF.some((g) => g.items.some((i) => i.id === id));
export const isFurniture = (id: string) => allFurniture.some((f) => f.id === id);
export const isReady = (id: string) => allFurniture.some((f) => f.id === id && f.ready);
/** Whether it is one of the abilities of a piece of furniture, which may follow the shared number. */
export const isAbility = (id: string, dial: DialValue) => isFurniture(id) && dial.group === COMMON;
export const hasNumbers = (id: string) => dialsOf(id).length > 0;

/** Changes that came with the address. */
export const offered = signal<Carried[] | null>(null);
function place(): { view: View; owner: string | null } {
  const carried = readLink(location.hash);
  if (carried) {
    offered.value = carried;
    // Read once: a reload must not offer them again.
    history.replaceState(null, '', '#versions');
    return { view: 'versions', owner: null };
  }
  const [first = ''] = location.hash.slice(1).split('/');
  return { view: VIEWS.find((v) => v.id === first)?.id ?? 'tune', owner: isOnShelf(first) ? first : null };
}
const start = place();
export const view = signal<View>(start.view);
export const owner = signal(start.owner ?? allFurniture[0]!.id);
/** Shown in the preview: the shared numbers have no body of their own. */
const modelFor = (id: string, now: string) => {
  const { kinds } = folk.find((one) => one.id === id) ?? { kinds: [id] };
  return id === SHARED || kinds.includes(now) ? now : kinds[0]!;
};
export const model = signal(modelFor(owner.value, allFurniture[0]!.id));

/** On a phone the page scrolls as a whole; another view begins at its top. */
const toTop = () => document.querySelector('.office')?.scrollTo(0, 0);
export function open(next: View) {
  view.value = next;
  toTop();
}
export function show(id: string) {
  toTop();
  owner.value = id;
  view.value = 'tune';
  model.value = modelFor(id, model.value);
}
effect(() => {
  const hash = `#${view.value === 'tune' ? owner.value : view.value}`;
  if (hash !== location.hash) history.replaceState(null, '', hash);
});
addEventListener('hashchange', () => {
  const next = place();
  if (next.owner) show(next.owner);
  else view.value = next.view;
});

/** How the picture was chosen to be. */
export const chosen = signal({ look: 'above' as Look, slow: false, compare: false, decoy: true, awake: true, body: false, sight: false });
export const choose = (part: Partial<typeof chosen.value>) => (chosen.value = { ...chosen.value, ...part });

const looksBack = signal(false);
/** The published numbers are shown for once, to compare; only as long as there is a difference. */
export const showsPublished = computed(() => looksBack.value && changes.value.length > 0);
export const lookBack = (on: boolean) => (looksBack.value = on);
/** What the preview runs on. */
export const shownNumbers = computed(() => (showsPublished.value ? published.value : draft.value));

/** Trying everything out takes a while, too long for every step of a slider. */
const SETTLE_MS = 90;
/** What the numbers come to for whoever is shown, with the draft and as published. */
export const effects = signal<{ id: string; now: Tried; before: Tried } | null>(null);
/** What is being looked at: the results are about this. */
export const aspect = signal('移動');
/** What every piece of furniture has: the same abilities, and two attacks in which it differs from all others. */
export const TABS = [COMMON, '攻擊', '特殊攻擊'];
export const tab = signal(COMMON);
/** The picture and the results go along with what is to be tuned. */
export function openTab(name: string) {
  tab.value = name;
  aspect.value = name === COMMON ? '移動' : name;
}
let settling = 0;
effect(() => {
  // Read at once, so that this runs again when any of it changes.
  const [now, before, id] = [draft.value, published.value, model.value];
  clearTimeout(settling);
  settling = setTimeout(() => {
    effects.value = isFurniture(id) ? { id, now: tryOut(now, id), before: tryOut(before, id) } : null;
  }, SETTLE_MS) as unknown as number;
});

/** The attack that is being looked at, if it is one. */
export const slot = computed<Slot | null>(() => (aspect.value === '攻擊' ? 'attack' : aspect.value === '特殊攻擊' ? 'skill' : null));
/** Everything about the picture: on the floor stands what is being tuned. */
export const options = computed<Options>(() => {
  const { body, sight, ...rest } = chosen.value;
  const tried = effects.value?.id === model.value ? effects.value[showsPublished.value ? 'before' : 'now'] : null;
  const reach = slot.value ? (tried?.measured[slot.value]?.reach ?? null) : null;
  return { ...rest, marks: { slot: slot.value, reach, body, sight } };
});

/** What to turn instead, where a number was turned up in vain. */
const advice = signal<{ id: string; list: Oddity[] } | null>(null);
effect(() => {
  const [now, before, id] = [draft.value, published.value, owner.value];
  if (!isFurniture(id)) return;
  const stop = new AbortController();
  const timer = setTimeout(async () => {
    const found = await adviceFor(id, now, before, stop.signal);
    if (!stop.signal.aborted) advice.value = { id, list: found };
  }, SETTLE_MS * 3);
  return () => {
    clearTimeout(timer);
    stop.abort();
  };
});

export const dials = computed(() => dialsOf(owner.value, draft.value));
export const publishedDials = computed(() => new Map(dialsOf(owner.value, published.value).map((d) => [d.key, d])));
export const sharedDials = computed(() => new Map(dialsOf(SHARED, draft.value).map((d) => [d.key, d])));
export const sharedValue = (key: string) => sharedDials.value.get(key)!.value;
export const changedOf = (id: string) => changes.value.filter((c) => c.owner === id).length;
/** Numbers of `id` that were turned themselves, not merely moved along with the shared ones. */
export const turnedOf = (id: string) => new Set(changes.value.filter((c) => c.owner === id).map((c) => c.dial.key));

const speedOf = (id: string) => dialsOf(id, draft.value).find((d) => d.key === 'speed')!.value;
export const oddities = computed<Oddity[]>(() => {
  const id = owner.value;
  if (id === ADULT) {
    return odditiesOfAdult(
      speedOf(ADULT),
      allFurniture.filter((f) => f.ready).map((f) => ({ name: f.name, speed: speedOf(f.id) })),
    );
  }
  if (id === DOG) return odditiesOfDog(dials.value);
  if (!isFurniture(id) && id !== SHARED) return [];
  // Until what has just been turned is tried out, what was found before stands.
  const tried = effects.value;
  const around = {
    framed: sharedValue('framed'),
    hp: sharedValue('hp'),
    speed: sharedValue('speed'),
    weight: sharedValue('mass') / BASE.mass,
    adult: speedOf(ADULT),
    attackers: tried ? attackersOf(tried.now.numbers) : [],
  };
  return [
    ...odditiesOf(dials.value, tried?.id === id ? tried.now.measured : null, around, id === SHARED),
    ...(advice.value?.id === id ? advice.value.list : []),
  ];
});
/** What is not allowed about one number, in words. */
export const mistakeOf = (id: string, key: string) => {
  const issue = mistakes.value.find((i) => i.startsWith(`${id}.${key}: `));
  return issue ? inWords(issue) : null;
};

/** What shows best what a number does. */
export function demonstrationOf(dial: DialValue): Move | null {
  const topic = topicOf(dial);
  if (topic === '攻擊') return 'attack';
  if (topic === '特殊攻擊') return 'skill';
  if (topic === '跳') return 'jump';
  if (topic === '摔下來') return 'fall';
  if (['speed', 'turn'].includes(dial.key)) return 'walk';
  if (dial.key === 'hideSeconds') return 'hide';
  return null;
}
/** Turns the picture to what is being tuned. */
export function lookAt(dial: DialValue) {
  lookBack(false);
  if (topicOf(dial) in FACTS) aspect.value = topicOf(dial);
  if (dial.key === 'framed') aspect.value = '視野';
  const { look, sight } = chosen.value;
  const seesSight = aspect.value === '視野';
  if (sight !== seesSight) choose({ sight: seesSight });
  // Only in the size it has in the game does this change anything.
  if (dial.key === 'framed' && look !== 'game') choose({ look: 'game' });
}
