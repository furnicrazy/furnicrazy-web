import { computed, effect, signal } from '@preact/signals';
import { readPublished, readTuning, type Numbers } from 'furnicrazy-core/content';
import { differences, rebase, release, restore, toFile, turnTo } from './change.ts';
import { published } from './published.ts';

/** What a room calls the numbers that somebody is tuning. */
export const DRAFT_NAME = '我調的數值';
const STORE = 'furnicrazy.tuning';
const VERSIONS = 'furnicrazy.tuning.versions';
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

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
/** False if the browser did not keep it. */
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Kept numbers may be from an older version of the page: what it no longer knows is left out. */
const sound = (numbers: Numbers | undefined): Numbers =>
  readPublished(JSON.stringify({ format: 'tuning', formatVersion: 1, name: 'x', numbers }))?.numbers ?? {};

function readState(): State {
  const kept = read<State>(STORE);
  return kept ? { numbers: sound(kept.numbers), basedOn: sound(kept.basedOn) } : { numbers: published.value, basedOn: published.value };
}

const state = signal(readState());
/** Whether everything so far could be kept in this browser. */
export const isKept = signal(true);
export const clashes = signal<{ owner: string; key: string }[]>([]);
const undoable = signal<State[]>([]);
const redoable = signal<State[]>([]);

/** The numbers as they are being tuned, complete. */
export const draft = computed(() => state.value.numbers);
/** What the draft changes about the numbers that everybody plays with. */
export const changes = computed(() => differences(published.value, draft.value));
export const canUndo = computed(() => undoable.value.length > 0);
export const canRedo = computed(() => redoable.value.length > 0);
const readVersions = () => {
  const kept = read<Version[]>(VERSIONS);
  return Array.isArray(kept) ? kept : [];
};
export const versions = signal<Version[]>(readVersions());

function keep(next: State) {
  state.value = next;
  isKept.value = write(STORE, next);
}
let lastTurn = { what: '', at: 0 };
function change(numbers: Numbers, what = '') {
  const now = performance.now();
  if (!what || what !== lastTurn.what || now - lastTurn.at > SAME_TURN_MS) undoable.value = [...undoable.value, state.value].slice(-MOST_UNDO);
  lastTurn = { what, at: now };
  redoable.value = [];
  keep({ ...state.value, numbers });
}

export const turn = (owner: string, key: string, value: number) => change(turnTo(draft.value, published.value, owner, key, value), `${owner}.${key}`);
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
  keep(before);
}
export function redo() {
  const after = redoable.value.at(-1);
  if (!after) return;
  redoable.value = redoable.value.slice(0, -1);
  undoable.value = [...undoable.value, state.value];
  lastTurn = { what: '', at: 0 };
  keep(after);
}

export function saveVersion(name: string, at: Date) {
  const version = { id: at.toISOString(), name, at: at.toISOString(), numbers: draft.value };
  const next = [version, ...versions.value].slice(0, MOST_VERSIONS);
  versions.value = next;
  return write(VERSIONS, next);
}
export function dropVersion(id: string) {
  versions.value = versions.value.filter((v) => v.id !== id);
  write(VERSIONS, versions.value);
}
/** Goes back to earlier numbers, which can itself be undone. */
export const useNumbers = (numbers: Numbers) => change(sound(numbers));

/** Takes over a file. Returns what is wrong with it, or an empty list. */
export function open(text: string): string[] {
  const { tuning, issues } = readTuning(text);
  if (tuning) change(tuning.numbers);
  return issues;
}
export const draftFile = (name: string) => toFile(name, draft.value);

/** Called once the newest published numbers are known, and whenever they change. */
effect(() => {
  const newest = published.value;
  const { numbers, basedOn } = state.peek();
  if (JSON.stringify(basedOn) === JSON.stringify(newest)) return;
  // Who has not changed anything has nothing to keep either.
  if (JSON.stringify(numbers) === JSON.stringify(basedOn)) {
    state.value = { numbers: newest, basedOn: newest };
    return;
  }
  const moved = rebase(numbers, basedOn, newest);
  clashes.value = moved.clashes;
  keep({ numbers: moved.numbers, basedOn: newest });
});
if (typeof addEventListener === 'function') {
  // Another tab of the same browser works on the same draft.
  addEventListener('storage', (e) => {
    if (e.key === STORE) state.value = readState();
    if (e.key === VERSIONS) versions.value = readVersions();
  });
}
