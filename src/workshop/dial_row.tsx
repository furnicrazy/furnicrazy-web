import { useId, useRef, useState } from 'preact/hooks';
import type { DialValue } from 'furnicrazy-core/content';
import { follow, putBack, turn } from '../tuning/draft.ts';

/** Up to three digits after the point, and no idle zeros. */
export const digits = (v: number) => String(Number(v.toFixed(3)));
export const withUnit = (v: number, unit: string) => (unit ? `${digits(v)} ${unit}` : digits(v));
/** Reads what people type, full-width digits and a comma for the point included; null if it is no number. */
export function readNumber(text: string): number | null {
  const plain = text.normalize('NFKC').trim().replace(',', '.');
  const value = Number(plain);
  return plain !== '' && Number.isFinite(value) ? Number(value.toFixed(3)) : null;
}

const HOLD_MS = 450;
const REPEAT_MS = 70;
/** One step for a tap, more while it is held. A finger that only scrolls past changes nothing. */
function Step({ name, sign, go }: { name: string; sign: string; go(): void }) {
  const timer = useRef(0);
  const held = useRef(false);
  const latest = useRef(go);
  latest.current = go;
  const stop = () => clearTimeout(timer.current);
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
      onClick={() => !held.current && go()}
    >
      {sign}
    </button>
  );
}

interface Props {
  owner: string;
  dial: DialValue;
  /** The same number as published. */
  before: DialValue;
  /** It was turned itself. Without that it can still differ, along with the shared number. */
  changed: boolean;
  /** The number that all furniture shares, if this one could follow it. */
  shared: DialValue | null;
  /** Why it may not be meant. */
  odd: string[];
  onTurn(dial: DialValue): void;
}
export function DialRow({ owner, dial, before, changed, shared, odd, onTurn }: Props) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { least, most, step, unit } = dial;

  const set = (value: number) => {
    setTyped(null);
    setProblem(null);
    if (value === dial.value) return;
    turn(owner, dial.key, value);
    onTurn(dial);
  };
  const nudge = (steps: number) => set(Math.min(most, Math.max(least, Number((dial.value + steps * step).toFixed(3)))));
  const enter = () => {
    if (typed === null) return;
    const value = readNumber(typed);
    if (value === null) return setProblem(`請填數字，先維持 ${digits(dial.value)}。`);
    if (value < least || value > most) return setProblem(`要在 ${least} 到 ${most} 之間，先維持 ${digits(dial.value)}。`);
    set(value);
  };
  const forget = () => {
    setTyped(null);
    setProblem(null);
  };
  return (
    <div class={changed ? 'dial changed' : 'dial'} data-key={dial.key}>
      <div class="dial-line">
        <label for={id}>
          {dial.name}
          {unit && <span class="unit">{unit}</span>}
        </label>
        <Step name={`${dial.name}減一點`} sign="−" go={() => nudge(-1)} />
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autocomplete="off"
          value={typed ?? digits(dial.value)}
          aria-invalid={problem !== null}
          data-typing={typed !== null || undefined}
          aria-describedby={`${id}-about`}
          onFocus={(e) => e.currentTarget.select()}
          onInput={(e) => setTyped(e.currentTarget.value)}
          onBlur={enter}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.isComposing) {
              enter();
              // What is typed next replaces it.
              const field = e.currentTarget;
              requestAnimationFrame(() => field.select());
            } else if (e.key === 'Escape') forget();
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              nudge((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
            }
          }}
        />
        <Step name={`${dial.name}加一點`} sign="＋" go={() => nudge(1)} />
      </div>
      <input type="range" aria-label={dial.name} min={least} max={most} step={step} value={dial.value} onInput={(e) => set(e.currentTarget.valueAsNumber)} />
      <p class="about" id={`${id}-about`}>
        {dial.about && <span>{dial.about}</span>}
        {dial.follows && <span class="follows">跟著共用{!changed && dial.value !== before.value && `一起變了，正式的是 ${withUnit(before.value, unit)}`}</span>}
        {shared && !dial.follows && (
          <button type="button" class="quiet" onClick={() => follow(owner, dial.key)}>
            改成跟著共用（{withUnit(shared.value, unit)}）
          </button>
        )}
        {changed && (
          <button type="button" class="quiet" onClick={() => putBack(owner, dial.key)}>
            還原成正式的 {withUnit(before.value, unit)}
          </button>
        )}
      </p>
      {problem && (
        <p class="wrong" role="alert">
          {problem}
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
