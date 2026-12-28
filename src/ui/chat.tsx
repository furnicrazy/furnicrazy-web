import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { LIMITS } from 'furnicrazy-core/protocol';
import { words } from '../words/index.ts';
import { focus, isTouch, lines, tell, type Line, type Unsaid } from './store.ts';

const Said = ({ line }: { line: Line }) => (
  <li class={line.kind}>
    {line.from && <b>{line.from}</b>}
    {line.text}
  </li>
);

/** `inMatch`: only the last few lines, and the field appears with Enter. */
export function Chat({ inMatch = false, canTalk = true }: { inMatch?: boolean; canTalk?: boolean }) {
  const [text, setText] = useState('');
  const [unsaid, setUnsaid] = useState<Unsaid | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const open = !inMatch || focus.value === 'chat';
  const shown = inMatch && !open ? lines.value.slice(-4) : lines.value;

  useEffect(() => {
    if (!inMatch || !canTalk) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && focus.value === 'match') {
        e.preventDefault();
        focus.value = 'chat';
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [inMatch, canTalk]);
  // At once: after the next frame, the first letter would already be lost.
  useLayoutEffect(() => {
    if (inMatch && open) field.current?.focus();
  }, [open]);
  useEffect(() => {
    list.current?.scrollTo(0, list.current.scrollHeight);
  }, [lines.value, open]);

  const back = () => {
    setText('');
    setUnsaid(null);
    if (inMatch) focus.value = 'match';
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // Both keys also belong to the choice of a character; some browsers only show that through the old key code.
    if (e.isComposing || e.keyCode === 229 || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    // With this very press the keys go back to the match, which would take it for one of its own.
    e.stopPropagation();
    if (e.key === 'Escape') return back();
    e.preventDefault();
    // What is not sent stays, to be sent a little later.
    const problem = text.trim() ? tell.chat(text) : null;
    if (problem) setUnsaid(problem);
    else back();
  };
  return (
    <section class={inMatch ? `chat in-match ${open ? 'open' : ''}` : 'chat'} aria-label={words.chat.title}>
      <ul ref={list} aria-live="polite">
        {shown.map((line) => (
          <Said key={line.id} line={line} />
        ))}
      </ul>
      {inMatch && !open && canTalk && isTouch.value && (
        <button type="button" onClick={() => (focus.value = 'chat')}>
          {words.chat.talk}
        </button>
      )}
      {open && canTalk && unsaid && (
        <p class="unsaid" role="alert">
          {words.chat[unsaid]}
        </p>
      )}
      {open && canTalk && (
        <input
          ref={field}
          value={text}
          maxLength={LIMITS.chatLength}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={onKeyDown}
          onBlur={() => inMatch && back()}
          placeholder={words.chat.hint}
          aria-label={words.chat.field}
        />
      )}
    </section>
  );
}
