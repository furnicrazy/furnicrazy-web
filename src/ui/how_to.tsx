import { useState } from 'preact/hooks';
import { dialsOf, modeFor, OWN } from 'furnicrazy-core/content';
import { keyName, type Action } from '../play/keys.ts';
import { published } from '../tuning/published.ts';
import { words } from '../words/index.ts';
import { isNew } from './newcomer.ts';
import { bindings, isTouch, pick, practising, room, settings } from './store.ts';

const w = words.howTo;
/** The game in a few sentences. Whatever depends on numbers or keys says what holds right now. */
export function HowTo() {
  const [open] = useState(isNew);
  // A room may play with numbers of its own, which nobody but the host has.
  const isUsual = !room.value || settings.value.numbers !== OWN;
  const own = Object.fromEntries(dialsOf(pick.value, published.value).map((d) => [d.key, d.value]));
  const mode = modeFor(room.value ? settings.value : practising.value);
  const key = (id: Action) => <kbd>{keyName(bindings.value[id])}</kbd>;
  return (
    <details class="how-to" open={open}>
      <summary>{w.title}</summary>
      <ol>
        <li>{w.aim}</li>
        <li>{w.points(mode)}</li>
        <li>{w.eyes}</li>
        <li>{w.hide(isTouch.value ? null : key, isUsual ? own.hideSeconds! : null)}</li>
        <li>{w.decoys}</li>
        <li>{w.remember}</li>
      </ol>
      {isTouch.value ? <p>{w.touch}</p> : <p class="keys-line">{w.keys(key)}</p>}
      <ul>
        <li>{w.edge}</li>
        <li>{w.high}</li>
        <li>{isUsual ? w.fall(own.safeFall!, own.dizzySeconds!) : w.fallSomewhere}</li>
        <li>{w.doors}</li>
      </ul>
    </details>
  );
}
