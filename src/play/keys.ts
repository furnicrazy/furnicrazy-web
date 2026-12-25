import { keep, recall } from '../kept.ts';
import { words } from '../words/index.ts';

/** Everything a player can do in a match. One key each, and the player may change all of them. */
export type Action = 'up' | 'down' | 'left' | 'right' | 'attack' | 'skill' | 'jump' | 'use' | 'hide';
export type Bindings = Record<Action, string>;

export const ACTIONS: { id: Action; usual: string }[] = [
  { id: 'up', usual: 'ArrowUp' },
  { id: 'down', usual: 'ArrowDown' },
  { id: 'left', usual: 'ArrowLeft' },
  { id: 'right', usual: 'ArrowRight' },
  { id: 'attack', usual: 'KeyZ' },
  { id: 'skill', usual: 'KeyX' },
  { id: 'jump', usual: 'Space' },
  { id: 'use', usual: 'KeyC' },
  { id: 'hide', usual: 'KeyV' },
];
/** Keys the pages use themselves. */
const RESERVED = ['Escape', 'Enter', 'NumpadEnter', 'Tab'];

export const usualBindings = () => Object.fromEntries(ACTIONS.map((a) => [a.id, a.usual])) as Bindings;

/** A key that belongs to another action changes places with it, so that no action is ever without a key. */
export function rebind(bindings: Bindings, action: Action, code: string): Bindings {
  if (RESERVED.includes(code)) return bindings;
  const next = { ...bindings, [action]: code };
  const other = ACTIONS.find((a) => a.id !== action && bindings[a.id] === code);
  if (other) next[other.id] = bindings[action];
  return next;
}

export const actionOf = (bindings: Bindings, code: string) => ACTIONS.find((a) => bindings[a.id] === code)?.id;

const NAMES: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ...words.keys.names,
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
};
export const keyName = (code: string) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, words.keys.numpad);

const STORE = 'furnicrazy.keys';
export function loadBindings(): Bindings {
  const bindings = usualBindings();
  const saved = recall(STORE);
  if (!saved || typeof saved !== 'object') return bindings;
  for (const { id } of ACTIONS) {
    const code = (saved as Record<string, unknown>)[id];
    if (typeof code === 'string') bindings[id] = code;
  }
  return bindings;
}
export const saveBindings = (bindings: Bindings) => keep(STORE, bindings);
