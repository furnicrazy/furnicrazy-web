import { computed, effect, signal } from '@preact/signals';
import { known, onlyChanges, readTuning, type Numbers } from 'furnicrazy-core/content';
import { inTab, keep, recall } from '../kept.ts';
import { differences, rebase, release, restore, toFile, turnTo } from './change.ts';
import { published } from './published.ts';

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
export interface Version {
  id: string;
  name: string;
  /** ISO time. */
  at: string;
  numbers: Numbers;
}

/** Kept numbers may be from another version of the page. What is wrong with them is to be seen, not dropped. */
const sound = (numbers: unknown): Numbers => (numbers && typeof numbers === 'object' ? known(numbers as Numbers) : {});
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
function readUndo(): { undo: State[]; redo: State[] } {
  const kept = recall(UNDO, inTab) as { undo?: State[]; redo?: State[] } | null;
  const states = (list: State[] | undefined) => (Array.isArray(list) ? list.map(soundState) : []);
  return { undo: states(kept?.undo), redo: states(kept?.redo) };
}
const steps = readUndo();
const undoable = signal<State[]>(steps.undo);
const redoable = signal<State[]>(steps.redo);

/** The numbers as they are being tuned, complete. */
export const draft = computed(() => state.value.numbers);
/** What the draft changes about the numbers that everybody plays with. */
export const changes = computed(() => differences(published.value, draft.value));
/** Numbers that were changed here and, to something else, in the published ones as well; until one of the two gives way. */
export const clashes = computed(() => clashing.value.filter((c) => changes.value.some((d) => d.owner === c.owner && d.dial.key === c.key)));
export const canUndo = computed(() => undoable.value.length > 0);
export const canRedo = computed(() => redoable.value.length > 0);
const readVersions = () => {
  const kept = recall(VERSIONS);
  return Array.isArray(kept) ? (kept as Version[]) : [];
};
export const versions = signal<Version[]>(readVersions());

function settle(next: State) {
  state.value = next;
  isKept.value = keep(STORE, next);
  keep(UNDO, { undo: undoable.peek(), redo: redoable.peek() }, inTab);
}
let lastTurn = { what: '', at: 0 };
function change(numbers: Numbers, what = '') {
  if (same(numbers, state.peek().numbers)) return;
  const now = performance.now();
  if (!what || what !== lastTurn.what || now - lastTurn.at > SAME_TURN_MS) undoable.value = [...undoable.value, state.value].slice(-MOST_UNDO);
  lastTurn = { what, at: now };
  redoable.value = [];
  settle({ ...state.value, numbers });
}

export const turn = (owner: string, key: string, value: number) => change(turnTo(draft.value, owner, key, value), `${owner}.${key}`);
export const putBack = (owner: string, key: string) => change(restore(draft.value, published.value, owner, key));
export const follow = (owner: string, key: string) => change(release(draft.value, owner, key));
/** All of them at once, or those of one owner. */
export function putAllBack(owner?: string) {
  if (!owner) return change(published.value);
  const { [owner]: _, ...others } = draft.value;
  const theirs = published.value[owner];
  change(theirs ? { ...others, [owner]: theirs } : others);
}
export function undo() {
  const before = undoable.value.at(-1);
  if (!before) return;
  undoable.value = undoable.value.slice(0, -1);
  redoable.value = [...redoable.value, state.value];
  lastTurn = { what: '', at: 0 };
  settle(upToDate(before));
}
export function redo() {
  const after = redoable.value.at(-1);
  if (!after) return;
  redoable.value = redoable.value.slice(0, -1);
  undoable.value = [...undoable.value, state.value];
  lastTurn = { what: '', at: 0 };
  settle(upToDate(after));
}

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
export const draftFile = (name: string) => toFile(name, onlyChanges(draft.value));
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
    undoable.value = [...undoable.value, state.value].slice(-MOST_UNDO);
    redoable.value = [];
    lastTurn = { what: '', at: 0 };
    state.value = theirs;
  });
}
