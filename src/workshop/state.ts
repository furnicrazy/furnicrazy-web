import { computed, effect, signal } from '@preact/signals';
import { allFurniture, allNpcs, allObjects, dialsOf, SHARED, type DialValue } from 'furnicrazy-core/content';
import { changes, draft } from '../tuning/draft.ts';
import { measure, rulesFor, type Measured } from '../tuning/measure.ts';
import { odditiesOf } from '../tuning/oddities.ts';
import { published } from '../tuning/published.ts';
import type { Move, Options } from './bench.ts';

export type View = 'tune' | 'compare' | 'versions';
export const VIEWS: { id: View; name: string }[] = [
  { id: 'tune', name: '調數值' },
  { id: 'compare', name: '並排比較' },
  { id: 'versions', name: '版本與發布' },
];

/** Everything on the shelf, in groups. Whoever has numbers of their own comes with them. */
export const SHELF = [
  { name: '傢俱', items: [{ id: SHARED, name: '所有傢俱共用' }, ...allFurniture.map(({ id, name }) => ({ id, name }))] },
  { name: '人物', items: allNpcs.map(({ id, name }) => ({ id, name })) },
  { name: '房子的東西', items: allObjects.map((o) => ({ id: o.rules.id, name: o.name })) },
];
const isOnShelf = (id: string) => SHELF.some((g) => g.items.some((i) => i.id === id));
export const isFurniture = (id: string) => allFurniture.some((f) => f.id === id);
export const hasNumbers = (id: string) => dialsOf(id).length > 0;

function place(): { view: View; owner: string | null } {
  const [first = ''] = location.hash.slice(1).split('/');
  const view = VIEWS.find((v) => v.id === first)?.id ?? 'tune';
  return { view, owner: isOnShelf(first) ? first : null };
}
const start = place();
export const view = signal<View>(start.view);
export const owner = signal(start.owner ?? allFurniture[0]!.id);
/** Shown in the preview: the shared numbers have no body of their own. */
export const model = signal(isFurniture(owner.value) || !hasNumbers(owner.value) || owner.value !== SHARED ? owner.value : allFurniture[0]!.id);
if (model.value === SHARED) model.value = allFurniture[0]!.id;

export function show(id: string) {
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

/** Trying everything out takes a few milliseconds each, too long for every step of a slider. */
const SETTLE_MS = 90;
function settled<T>(work: () => T, first: T) {
  const result = signal(first);
  let timer = 0;
  effect(() => {
    // Read at once, so that this runs again when any of it changes.
    void [draft.value, published.value, model.value];
    clearTimeout(timer);
    timer = setTimeout(() => (result.value = work()), SETTLE_MS) as unknown as number;
  });
  return result;
}
/** What the numbers come to for whoever is shown, with the draft and as published. */
export const effects = settled<{ id: string; now: Measured; before: Measured } | null>(() => {
  const id = model.peek();
  if (!isFurniture(id)) return null;
  return { id, now: measure(rulesFor(draft.peek()), id), before: measure(rulesFor(published.peek()), id) };
}, null);

export const dials = computed(() => dialsOf(owner.value, draft.value));
export const publishedDials = computed(() => new Map(dialsOf(owner.value, published.value).map((d) => [d.key, d])));
export const sharedDials = computed(() => new Map(dialsOf(SHARED, draft.value).map((d) => [d.key, d])));
export const changedOf = (id: string) => changes.value.filter((c) => c.owner === id).length;
/** Numbers of the one shown that were turned themselves, not merely moved along with the shared ones. */
export const turned = computed(() => new Set(changes.value.filter((c) => c.owner === owner.value).map((c) => c.dial.key)));
/** The least health of any furniture that can be played. */
export const weakest = computed(() =>
  Math.min(...allFurniture.filter((f) => f.ready).map((f) => dialsOf(f.id, draft.value).find((d) => d.key === 'hp')!.value)),
);
export const oddities = computed(() => {
  const measured = effects.value?.id === owner.value ? effects.value.now : null;
  return odditiesOf(dials.value, measured, sharedDials.value.get('framed')!.value, weakest.value);
});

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
/** Turns the marks on the floor to what is being tuned. */
export function lookAt(dial: DialValue) {
  const { marks } = options.value;
  const slot = dial.group === '特殊攻擊' ? 'skill' : dial.group === '攻擊' ? 'attack' : marks.slot;
  const sight = dial.group === '視野' || dial.key === 'framed';
  if (slot !== marks.slot || sight !== marks.sight) setOptions({ marks: { ...marks, slot, sight } });
}
