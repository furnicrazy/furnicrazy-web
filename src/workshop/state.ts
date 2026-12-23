import { computed, effect, signal } from '@preact/signals';
import { ADULT, allFurniture, allNpcs, allObjects, dialsOf, SHARED, type DialValue } from 'furnicrazy-core/content';
import { changes, draft, mistakes } from '../tuning/draft.ts';
import { measure, rulesFor, type Measured } from '../tuning/measure.ts';
import { odditiesOf, type Oddity } from '../tuning/oddities.ts';
import { inWords } from '../tuning/problems.ts';
import { published } from '../tuning/published.ts';
import type { Move, Options } from './bench.ts';

export type View = 'tune' | 'compare' | 'versions';
export const VIEWS: { id: View; name: string }[] = [
  { id: 'tune', name: '調數值' },
  { id: 'compare', name: '並排比較' },
  { id: 'versions', name: '版本與發布' },
];

/** Everything on the shelf, in groups. */
export const SHELF = [
  { name: '傢俱', items: [{ id: SHARED, name: '所有傢俱共用' }, ...allFurniture.map(({ id, name }) => ({ id, name }))] },
  { name: '人物', items: allNpcs.map(({ id, name }) => ({ id, name })) },
  { name: '房子的東西', items: allObjects.map((o) => ({ id: o.rules.id, name: o.name })) },
];
const isOnShelf = (id: string) => SHELF.some((g) => g.items.some((i) => i.id === id));
export const isFurniture = (id: string) => allFurniture.some((f) => f.id === id);
export const isReady = (id: string) => allFurniture.some((f) => f.id === id && f.ready);
export const hasNumbers = (id: string) => dialsOf(id).length > 0;

function place(): { view: View; owner: string | null } {
  const [first = ''] = location.hash.slice(1).split('/');
  return { view: VIEWS.find((v) => v.id === first)?.id ?? 'tune', owner: isOnShelf(first) ? first : null };
}
const start = place();
export const view = signal<View>(start.view);
export const owner = signal(start.owner ?? allFurniture[0]!.id);
/** Shown in the preview: the shared numbers have no body of their own. */
export const model = signal(owner.value === SHARED ? allFurniture[0]!.id : owner.value);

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
  if (id !== SHARED) model.value = id;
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

export const options = signal<Options>({
  look: 'above',
  slow: false,
  compare: false,
  decoy: true,
  awake: true,
  marks: { slot: 'attack', reach: null, body: false, sight: false },
});
export const setOptions = (part: Partial<Options>) => (options.value = { ...options.value, ...part });

const looksBack = signal(false);
/** The published numbers are shown for once, to compare; only as long as there is a difference. */
export const showsPublished = computed(() => looksBack.value && changes.value.length > 0);
export const lookBack = (on: boolean) => (looksBack.value = on);
/** What the preview runs on. */
export const shownNumbers = computed(() => (showsPublished.value ? published.value : draft.value));

/** Trying everything out takes a while, too long for every step of a slider. */
const SETTLE_MS = 90;
/** What the numbers come to for whoever is shown, with the draft and as published. */
export const effects = signal<{ id: string; now: Measured; before: Measured } | null>(null);
let settling = 0;
effect(() => {
  // Read at once, so that this runs again when any of it changes.
  const [now, before, id] = [draft.value, published.value, model.value];
  clearTimeout(settling);
  settling = setTimeout(() => {
    effects.value = isFurniture(id) ? { id, now: measure(rulesFor(now), id), before: measure(rulesFor(before), id) } : null;
  }, SETTLE_MS) as unknown as number;
});

export const dials = computed(() => dialsOf(owner.value, draft.value));
export const publishedDials = computed(() => new Map(dialsOf(owner.value, published.value).map((d) => [d.key, d])));
export const sharedDials = computed(() => new Map(dialsOf(SHARED, draft.value).map((d) => [d.key, d])));
export const sharedValue = (key: string) => sharedDials.value.get(key)!.value;
export const changedOf = (id: string) => changes.value.filter((c) => c.owner === id).length;
/** Numbers of `id` that were turned themselves, not merely moved along with the shared ones. */
export const turnedOf = (id: string) => new Set(changes.value.filter((c) => c.owner === id).map((c) => c.dial.key));

const adultSpeed = computed(() => dialsOf(ADULT, draft.value).find((d) => d.key === 'speed')!.value);
export const oddities = computed<Oddity[]>(() => {
  const id = owner.value;
  if (!isFurniture(id) && id !== SHARED) return [];
  const measured = effects.value?.id === id ? effects.value.now : null;
  return odditiesOf(dials.value, measured, { framed: sharedValue('framed'), hp: sharedValue('hp'), speed: sharedValue('speed'), adult: adultSpeed.value });
});
/** What is not allowed about one number, in words. */
export const mistakeOf = (id: string, key: string) => {
  const issue = mistakes.value.find((i) => i.startsWith(`${id}.${key}: `));
  return issue ? inWords(issue) : null;
};

/** What shows best what a number does. */
export function demonstrationOf(dial: DialValue): Move | null {
  if (dial.group === '攻擊') return 'attack';
  if (dial.group === '特殊攻擊') return 'skill';
  if (dial.group === '跳') return 'jump';
  if (dial.group === '摔下來') return 'fall';
  if (['speed', 'turn'].includes(dial.key)) return 'walk';
  if (dial.key === 'hideSeconds') return 'hide';
  return null;
}
/** Turns the picture to what is being tuned. */
export function lookAt(dial: DialValue) {
  lookBack(false);
  const { marks, look } = options.value;
  const slot = dial.group === '特殊攻擊' ? 'skill' : dial.group === '攻擊' ? 'attack' : marks.slot;
  const sight = dial.group === '視野' || dial.key === 'framed';
  if (slot !== marks.slot || sight !== marks.sight) setOptions({ marks: { ...marks, slot, sight } });
  // Only in the size it has in the game does this change anything.
  if (dial.key === 'framed' && look !== 'game') setOptions({ look: 'game' });
}
