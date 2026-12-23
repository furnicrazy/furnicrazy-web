/** Everything a player can do in a match. One key each, and the player may change all of them. */
export type Action = 'up' | 'down' | 'left' | 'right' | 'attack' | 'skill' | 'jump' | 'use' | 'hide';
export type Bindings = Record<Action, string>;

export const ACTIONS: { id: Action; name: string; usual: string }[] = [
  { id: 'up', name: '往上', usual: 'ArrowUp' },
  { id: 'down', name: '往下', usual: 'ArrowDown' },
  { id: 'left', name: '往左', usual: 'ArrowLeft' },
  { id: 'right', name: '往右', usual: 'ArrowRight' },
  { id: 'attack', name: '攻擊', usual: 'KeyZ' },
  { id: 'skill', name: '特殊攻擊', usual: 'KeyX' },
  { id: 'jump', name: '跳', usual: 'Space' },
  { id: 'use', name: '特殊行為', usual: 'KeyC' },
  { id: 'hide', name: '躲回去', usual: 'KeyV' },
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
  Space: '空白鍵',
  ShiftLeft: '左 Shift',
  ShiftRight: '右 Shift',
  ControlLeft: '左 Ctrl',
  ControlRight: '右 Ctrl',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
};
export const keyName = (code: string) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, '數字鍵 ');

const STORE = 'furnicrazy.keys';
export function loadBindings(): Bindings {
  const bindings = usualBindings();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    if (saved && typeof saved === 'object') {
      for (const { id } of ACTIONS) {
        const code = (saved as Record<string, unknown>)[id];
        if (typeof code === 'string') bindings[id] = code;
      }
    }
  } catch {
    // Storage may be blocked or damaged; the usual keys always work.
  }
  return bindings;
}
export function saveBindings(bindings: Bindings) {
  try {
    localStorage.setItem(STORE, JSON.stringify(bindings));
  } catch {
    // Not kept for next time, but still in use now.
  }
}
