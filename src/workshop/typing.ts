import { useState } from 'preact/hooks';
import type { DialValue } from 'furnicrazy-core/content';
import { turn } from '../tuning/draft.ts';

/** Up to three digits after the point, and no idle zeros. */
export const digits = (v: number) => String(Number(v.toFixed(3)));
export const withUnit = (v: number, unit: string) => (unit ? `${digits(v)} ${unit}` : digits(v));
/** Reads what people type, full-width digits and a comma for the point included; null if it is no number. */
export function readNumber(text: string): number | null {
  const plain = text.normalize('NFKC').trim().replace(',', '.');
  const value = Number(plain);
  return plain !== '' && Number.isFinite(value) ? value : null;
}

/** Finer than a step of the slider, but not finer than anybody could tell. */
const round = (value: number, { step }: DialValue) => Number(value.toFixed(step < 1 ? 2 : 0));
/** `steps` further on the marks of the slider, which the value itself need not lie on. */
export function stepped(value: number, steps: number, { least, most, step }: DialValue): number {
  const at = value / step;
  const mark = steps > 0 ? Math.floor(at + 1e-6) + steps : Math.ceil(at - 1e-6) + steps;
  return Math.min(most, Math.max(least, Number((mark * step).toFixed(3))));
}

/** One number being entered: what stands in the field, what is wrong with it, and when it counts. */
export function useTyping(owner: string, dial: DialValue, onTurn: (dial: DialValue) => void = () => {}) {
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stays = `先維持 ${digits(dial.value)}。`;
  const read = () => {
    const value = typed === null ? dial.value : readNumber(typed);
    return value === null ? null : round(value, dial);
  };
  const set = (value: number) => {
    setTyped(null);
    setProblem(null);
    if (value === dial.value) return;
    turn(owner, dial.key, value);
    onTurn(dial);
  };
  /** False if what was typed cannot be used. */
  const enter = () => {
    if (typed === null) return true;
    const value = read();
    if (value === null) setProblem(`請填數字，${stays}`);
    else if (value < dial.least || value > dial.most) setProblem(`要在 ${dial.least} 到 ${dial.most} 之間，${stays}`);
    else {
      set(value);
      return true;
    }
    return false;
  };
  const forget = () => {
    setTyped(null);
    setProblem(null);
  };
  /** Goes on from what was just typed, if that is a number. */
  const nudge = (steps: number) => set(stepped(read() ?? dial.value, steps, dial));
  return { text: typed ?? digits(dial.value), isTyping: typed !== null, type: setTyped, problem, set, enter, forget, nudge };
}
