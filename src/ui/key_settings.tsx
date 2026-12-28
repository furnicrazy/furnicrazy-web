import { useLayoutEffect, useState } from 'preact/hooks';
import { ACTIONS, keyName, type Action } from '../play/keys.ts';
import { words } from '../words/index.ts';
import { bindings, bindKey, resetKeys } from './store.ts';

export function KeySettings() {
  const [waiting, setWaiting] = useState<Action | null>(null);
  // Listens as soon as the button says so. After the next frame would be too late for a quick hand.
  useLayoutEffect(() => {
    if (!waiting) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') bindKey(waiting, e.code);
      setWaiting(null);
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [waiting]);
  return (
    <div class="keys">
      {ACTIONS.map(({ id }) => (
        <button
          type="button"
          key={id}
          aria-pressed={waiting === id}
          onClick={(e) => {
            e.currentTarget.blur();
            setWaiting(waiting === id ? null : id);
          }}
        >
          <span>{words.keys.actions[id]}</span>
          <kbd>{waiting === id ? words.keys.press : keyName(bindings.value[id])}</kbd>
        </button>
      ))}
      <button type="button" class="quiet" onClick={resetKeys}>
        {words.keys.reset}
      </button>
    </div>
  );
}
