import { useEffect, useId, useRef } from 'preact/hooks';
import { dialsOf, played, type DialValue } from 'furnicrazy-core/content';
import { release } from '../tuning/change.ts';
import { draft, follow, putBack } from '../tuning/draft.ts';
import { published } from '../tuning/published.ts';
import { isFurniture, mistakeOf, sharedDials } from './state.ts';
import { digits, useTyping, withUnit } from './typing.ts';

const HOLD_MS = 450;
const REPEAT_MS = 70;
/** One step for a tap, more while it is held. A finger that only scrolls past changes nothing. */
function Step({ name, sign, go }: { name: string; sign: string; go(): void }) {
  const timer = useRef(0);
  const held = useRef(false);
  const latest = useRef(go);
  latest.current = go;
  const stop = () => clearTimeout(timer.current);
  // The row may go away under the finger.
  useEffect(() => stop, []);
  const again = (wait: number) => {
    timer.current = setTimeout(() => {
      held.current = true;
      latest.current();
      again(REPEAT_MS);
    }, wait) as unknown as number;
  };
  return (
    <button
      type="button"
      class="step"
      aria-label={name}
      onPointerDown={() => {
        held.current = false;
        again(HOLD_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // The click at the end of holding belongs to the holding. One without a count comes from the keyboard.
        if (e.detail === 0 || !held.current) go();
        held.current = false;
      }}
    >
      {sign}
    </button>
  );
}

/** Ways back, each saying what the number will be. */
function WaysBack({ owner, dial, before, changed }: Pick<Props, 'owner' | 'dial' | 'before' | 'changed'>) {
  const { key, unit } = dial;
  const own = draft.value[owner]?.[key] !== undefined;
  const ownPublished = published.value[owner]?.[key] !== undefined;
  const shared = isFurniture(owner) ? sharedDials.value.get(key) : undefined;
  const original = dialsOf(owner, release(draft.value, owner, key)).find((d) => d.key === key)!.value;
  const back = (text: string, go: (owner: string, key: string) => void) => (
    <button type="button" class="quiet" onClick={() => go(owner, key)}>
      {text}
    </button>
  );
  // Where the published number follows as well, following is the same as going back to it.
  const toPublished = changed && (ownPublished || !shared);
  const toFirst = own && !shared && ownPublished && original !== before.value;
  return (
    <>
      {toPublished && back(`還原成正式的 ${withUnit(before.value, unit)}`, putBack)}
      {own && shared && back(`改成跟著共用（${withUnit(shared.value, unit)}）`, follow)}
      {toFirst && back(`改成最初的 ${withUnit(original, unit)}`, follow)}
    </>
  );
}

interface Props {
  owner: string;
  dial: DialValue;
  /** The same number as published. */
  before: DialValue;
  /** It was turned itself. Without that it can still differ, along with the shared number. */
  changed: boolean;
  /** Why it may not be meant. */
  odd: string[];
  onTurn(dial: DialValue): void;
}
export function DialRow({ owner, dial, before, changed, odd, onTurn }: Props) {
  const id = useId();
  const typing = useTyping(owner, dial, onTurn);
  const { least, most, step, unit } = dial;
  const wrong = typing.problem ?? mistakeOf(owner, dial.key);
  const isPlayedInTicks = dial.key.endsWith('.seconds');
  const inGame = played(dial.value).toFixed(2);
  return (
    <div class={changed ? 'dial changed' : 'dial'} data-key={dial.key}>
      <label for={id}>
        {dial.name}
        {dial.follows && <small class="follows">共用</small>}
      </label>
      <input
        type="range"
        aria-label={dial.name}
        min={least}
        max={most}
        step={step}
        value={dial.value}
        onInput={(e) => typing.set(e.currentTarget.valueAsNumber)}
      />
      <Step name={`${dial.name}減一點`} sign="−" go={() => typing.nudge(-1)} />
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autocomplete="off"
        value={typing.text}
        aria-invalid={wrong !== null}
        aria-describedby={`${id}-about`}
        // The undo keys belong to the field while something half typed stands in it, and to the draft otherwise.
        data-undo={typing.isTyping ? undefined : 'draft'}
        onFocus={(e) => e.currentTarget.select()}
        onInput={(e) => typing.type(e.currentTarget.value)}
        onBlur={typing.enter}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.isComposing) {
            typing.enter();
            // What is typed next replaces it.
            const field = e.currentTarget;
            requestAnimationFrame(() => field.select());
          } else if (e.key === 'Escape') typing.forget();
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            typing.nudge((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
          }
        }}
      />
      <Step name={`${dial.name}加一點`} sign="＋" go={() => typing.nudge(1)} />
      <span class="unit">{unit}</span>
      <p class="about" id={`${id}-about`}>
        {dial.about && <span>{dial.about}</span>}
        {dial.follows && !changed && dial.value !== before.value && <span>跟著共用一起變了，正式的是 {digits(before.value)}</span>}
        {changed && isPlayedInTicks && inGame !== dial.value.toFixed(2) && <span>遊戲裡是 {digits(Number(inGame))} 秒</span>}
        <WaysBack owner={owner} dial={dial} before={before} changed={changed} />
      </p>
      {wrong && (
        <p class="wrong" role="alert">
          {wrong}
        </p>
      )}
      {odd.map((text) => (
        <p class="odd" key={text}>
          {text}
        </p>
      ))}
    </div>
  );
}
