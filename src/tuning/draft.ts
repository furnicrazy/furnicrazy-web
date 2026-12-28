import { computed, effect, signal } from '@preact/signals';
import { readTuning, type Numbers } from 'furnicrazy-core/content';
import { inTab, keep, recall } from '../kept.ts';
import { detach, differences, rebase, release, restore, toFile, toPublish, turnTo } from './change.ts';
import { ownersIn, published, soundNumbers } from './published.ts';

/** What a room calls the numbers that somebody is tuning. */
export const DRAFT_NAME = '我調的數值';
const STORE = 'furnicrazy.tuning';
const VERSIONS = 'furnicrazy.tuning.versions';
const UNDO = 'furnicrazy.tuning.undo';
const MOST_VERSIONS = 60;
const MOST_UNDO = 100;
/** Turning the same number again within this time is one step for undo. */
const SAME_TURN_MS = 1200;

interface State {
  numbers: Numbers;
  /** The published numbers it started from. */
  basedOn: Numbers;
}
/** One thing that was done. */
interface Step {
  before: Numbers;
  after: Numbers;
}
export interface Version {
  id: string;
  name: string;
  /** ISO time. */
  at: string;
  numbers: Numbers;
}

/** Kept numbers may be from another version of the page. What is wrong with them is to be seen, not dropped. */
const sound = soundNumbers;
const soundState = (s: Partial<State> | null): State => ({ numbers: sound(s?.numbers), basedOn: sound(s?.basedOn) });

/** Moves something kept from earlier on to the published numbers as they are now. */
const upToDate = ({ numbers, basedOn }: State): State => ({ numbers: rebase(numbers, basedOn, published.peek()).numbers, basedOn: published.peek() });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function readState(): State {
  const kept = recall(STORE) as State | null;
  return kept ? soundState(kept) : { numbers: published.peek(), basedOn: published.peek() };
}

const state = signal(readState());
/** Whether everything so far could be kept in this browser. */
export const isKept = signal(true);
const clashing = signal<{ owner: string; key: string }[]>([]);
/** Kept for as long as the tab is open, so that a change can still be undone after trying it in a match. */
function readSteps(): { undo: Step[]; redo: Step[] } {
  const kept = recall(UNDO, inTab) as { undo?: Step[]; redo?: Step[] } | null;
  const sounds = (list: Step[] | undefined) => (Array.isArray(list) ? list.map((s) => ({ before: sound(s?.before), after: sound(s?.after) })) : []);
  return { undo: sounds(kept?.undo), redo: sounds(kept?.redo) };
}
const steps = readSteps();
const undoable = signal<Step[]>(steps.undo);
const redoable = signal<Step[]>(steps.redo);

/** The numbers as they are being tuned, complete. */
export const draft = computed(() => state.value.numbers);
/** What the draft changes about the numbers that everybody plays with. */
export const changes = computed(() => differences(published.value, draft.value));
/** Numbers that were changed here and, to something else, in the published ones as well; until one of the two gives way. */
export const clashes = computed(() => clashing.value.filter((c) => changes.value.some((d) => d.owner === c.owner && d.dial.key === c.key)));
export const canUndo = computed(() => undoable.value.length > 0);
export const canRedo = computed(() => redoable.value.length > 0);
/** Whether something that was kept is a version, whatever numbers are in it. */
function isVersion(kept: unknown): kept is Version {
  const { id, name, at } = (kept ?? {}) as Partial<Version>;
  return typeof id === 'string' && typeof name === 'string' && !Number.isNaN(Date.parse(at ?? ''));
}
const readVersions = () => {
  const kept = recall(VERSIONS);
  return Array.isArray(kept) ? kept.filter(isVersion).map((v) => ({ ...v, numbers: ownersIn(v.numbers) })) : [];
};
export const versions = signal<Version[]>(readVersions());

function settle(next: State) {
  state.value = next;
  isKept.value = keep(STORE, next);
  keep(UNDO, { undo: undoable.peek(), redo: redoable.peek() }, inTab);
}
let lastTurn = { what: '', at: 0 };
/** Remembers a step. Turning the same number on and on is one. */
function remember(after: Numbers, what = '') {
  const now = performance.now();
  const goesOn = what !== '' && what === lastTurn.what && now - lastTurn.at <= SAME_TURN_MS;
  const last = undoable.value.at(-1);
  lastTurn = { what, at: now };
  undoable.value =
    goesOn && last ? [...undoable.value.slice(0, -1), { ...last, after }] : [...undoable.value, { before: state.value.numbers, after }].slice(-MOST_UNDO);
  redoable.value = [];
}
function change(numbers: Numbers, what = '') {
  if (same(numbers, state.peek().numbers)) return;
  remember(numbers, what);
  settle({ ...state.value, numbers });
}

export const turn = (owner: string, key: string, value: number) => change(turnTo(draft.value, owner, key, value), `${owner}.${key}`);
export const putBack = (owner: string, key: string) => change(restore(draft.value, published.value, owner, key));
export const follow = (owner: string, key: string) => change(release(draft.value, owner, key));
export const goOwnWay = (owner: string, key: string) => change(detach(draft.value, owner, key));
/** All of them at once, or those of one owner. */
export function putAllBack(owner?: string) {
  if (!owner) return change(published.value);
  const { [owner]: _, ...others } = draft.value;
  const theirs = published.value[owner];
  change(theirs ? { ...others, [owner]: theirs } : others);
}
/** Goes through the steps in `from` until one makes a difference, and puts them into `into`. */
function go(from: typeof undoable, into: typeof undoable, target: (s: Step) => [from: Numbers, to: Numbers]) {
  lastTurn = { what: '', at: 0 };
  for (let step = from.value.at(-1); step; step = from.value.at(-1)) {
    from.value = from.value.slice(0, -1);
    into.value = [...into.value, step];
    const now = state.value.numbers;
    // Only what the step itself changed: other numbers may have been published since.
    const [was, is] = target(step);
    const { numbers } = rebase(is, was, now);
    if (same(numbers, now)) continue;
    settle({ ...state.value, numbers });
    return;
  }
}
export const undo = () => go(undoable, redoable, (s) => [s.after, s.before]);
export const redo = () => go(redoable, undoable, (s) => [s.before, s.after]);

export function saveVersion(name: string, at: Date) {
  const version = { id: at.toISOString(), name, at: at.toISOString(), numbers: draft.value };
  const next = [version, ...versions.value].slice(0, MOST_VERSIONS);
  versions.value = next;
  return keep(VERSIONS, next);
}
export function dropVersion(id: string) {
  versions.value = versions.value.filter((v) => v.id !== id);
  keep(VERSIONS, versions.value);
}
/** Goes back to earlier numbers, which can itself be undone. */
export const useNumbers = (numbers: Numbers) => change(sound(numbers));

/** Takes over a file. Returns what is wrong with it, or an empty list. */
export function open(text: string): string[] {
  const { tuning, issues } = readTuning(text);
  if (tuning) change(tuning.numbers);
  return issues;
}
export const draftFile = (name: string) => toFile(name, toPublish(draft.value, published.value));

/** Some numbers to set, or, without a value, to follow again. */
export interface Carried {
  owner: string;
  key: string;
  value: number | null;
}
const withCarried = (numbers: Numbers, list: Carried[]) =>
  list.reduce((n, { owner, key, value }) => (value === null ? release(n, owner, key) : turnTo(n, owner, key, value)), numbers);
/** What the draft would become with changes from elsewhere. */
export const changedBy = (list: Carried[]) => differences(draft.value, withCarried(draft.value, list));
export const carry = (list: Carried[]) => change(withCarried(draft.value, list));
/** Why the draft cannot be played with, if it cannot; each one begins with whose number it is about. */
export const mistakes = computed(() => readTuning(draftFile(DRAFT_NAME)).issues);

/** Whenever other numbers have been published, the draft moves on to them. */
effect(() => {
  const newest = published.value;
  const { numbers, basedOn } = state.peek();
  if (same(basedOn, newest)) return;
  // Who has not changed anything has nothing to keep either.
  if (same(numbers, basedOn)) {
    state.value = { numbers: newest, basedOn: newest };
    return;
  }
  const moved = rebase(numbers, basedOn, newest);
  clashing.value = moved.clashes;
  settle({ numbers: moved.numbers, basedOn: newest });
});
if (typeof addEventListener === 'function') {
  // Another tab of the same browser works on the same draft. What it did can be undone here like anything else.
  addEventListener('storage', (e) => {
    if (e.key === VERSIONS) versions.value = readVersions();
    if (e.key !== STORE) return;
    const theirs = upToDate(readState());
    if (same(theirs.numbers, state.peek().numbers)) return;
    remember(theirs.numbers);
    state.value = theirs;
  });
}
