import { useEffect, useState } from 'preact/hooks';
import { ACTIONS, keyName, type Action } from '../play/keys.ts';
import { bindings, bindKey, resetKeys } from './store.ts';

export function KeySettings() {
  const [waiting, setWaiting] = useState<Action | null>(null);
  useEffect(() => {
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
      {ACTIONS.map(({ id, name }) => (
        <button
          type="button"
          key={id}
          aria-pressed={waiting === id}
          onClick={(e) => {
            e.currentTarget.blur();
            setWaiting(waiting === id ? null : id);
          }}
        >
          <span>{name}</span>
          <kbd>{waiting === id ? '按一個鍵…' : keyName(bindings.value[id])}</kbd>
        </button>
      ))}
      <button type="button" class="quiet" onClick={resetKeys}>
        全部改回預設
      </button>
    </div>
  );
}
