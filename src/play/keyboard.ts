import type { Intent } from 'furnicrazy-core';
import { actionOf, type Action, type Bindings } from './keys.ts';

/** What goes on for as long as the key is down. */
const HELD: Action[] = ['up', 'down', 'left', 'right', 'use'];

/** Turns keys into intents. Goes by the place of a key, so it also works while an input method is switched on. */
export class Keyboard {
  private readonly held = new Set<Action>();
  private pressed: Intent['press'];
  private readonly bindings: () => Bindings;
  private readonly isPlaying: () => boolean;

  /** `isPlaying` is false while the player types or a menu is open. */
  constructor(bindings: () => Bindings, isPlaying: () => boolean) {
    this.bindings = bindings;
    this.isPlaying = isPlaying;
    addEventListener('keydown', this.down);
    addEventListener('keyup', this.up);
    addEventListener('blur', this.release);
  }

  private down = (event: KeyboardEvent) => {
    if (!this.isPlaying() || event.metaKey || (event.ctrlKey && !event.code.startsWith('Control'))) return;
    const action = actionOf(this.bindings(), event.code);
    if (!action) return;
    event.preventDefault();
    if (event.repeat) return;
    if (HELD.includes(action)) this.held.add(action);
    else this.pressed = action as Intent['press'];
  };

  private up = (event: KeyboardEvent) => {
    const action = actionOf(this.bindings(), event.code);
    if (action) this.held.delete(action);
  };

  release = () => this.held.clear();

  /** What the player wants this tick. A press is handed over once. */
  take(): Intent {
    if (!this.isPlaying()) {
      this.release();
      this.pressed = undefined;
    }
    const on = (a: Action) => (this.held.has(a) ? 1 : 0);
    const intent: Intent = { mx: on('right') - on('left'), my: on('down') - on('up') };
    if (this.held.has('use')) intent.use = true;
    if (this.pressed) intent.press = this.pressed;
    this.pressed = undefined;
    return intent;
  }

  dispose() {
    removeEventListener('keydown', this.down);
    removeEventListener('keyup', this.up);
    removeEventListener('blur', this.release);
  }
}
