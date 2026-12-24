import type { Rules } from 'furnicrazy-core';
import { phaseName } from 'furnicrazy-core/content';
import { computed } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { rulesFor, type Slot } from '../tuning/measure.ts';
import { usesToBreak } from '../tuning/oddities.ts';
import { published } from '../tuning/published.ts';
import { digits } from './typing.ts';
import { FACTS } from './facts.ts';
import { aspect, effects, model, sharedValue, shownNumbers, slot } from './state.ts';

const nameOf = (part: string) => (part === 'rest' ? '冷卻' : phaseName(part));
/** Whatever is neither before nor after is what the attack is about. */
const SIDES = ['windup', 'recovery', 'rest'];
const HZ = 30;
const rulesNow = computed(() => rulesFor(shownNumbers.value));
const rulesBefore = computed(() => rulesFor(published.value));
/** The running action, told by the preview on every picture. */
export const running: { now: { slot: string; seconds: number } | null } = { now: null };

/** Lengths as the game has them: whole ticks. */
function partsOf(rules: Rules, id: string, slot: Slot) {
  const action = rules.actions[rules.kinds[id]?.slots[slot] ?? ''];
  if (!action) return null;
  const ticks = (seconds: number) => Math.max(1, Math.round(seconds * HZ));
  return [...action.phases.map((p) => ({ name: p.name, seconds: ticks(p.seconds) / HZ })), { name: 'rest', seconds: ticks(action.cooldown) / HZ }];
}

/** How an attack passes, as a line in time. */
function Timeline({ id, slot }: { id: string; slot: Slot }) {
  const cursor = useRef<HTMLElement>(null);
  const now = partsOf(rulesNow.value, id, slot);
  const before = partsOf(rulesBefore.value, id, slot);
  const length = (parts: typeof now) => (parts ?? []).reduce((sum, p) => sum + p.seconds, 0);
  const whole = Math.max(length(now), length(before), 0.1);
  useEffect(() => {
    let request = 0;
    const follow = () => {
      const { now: action } = running;
      const mine = action?.slot === slot;
      if (cursor.current) {
        cursor.current.hidden = !mine;
        if (mine) cursor.current.style.left = `${(action!.seconds / whole) * 100}%`;
      }
      request = requestAnimationFrame(follow);
    };
    request = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(request);
  }, [slot, whole]);
  if (!now) return null;
  const same = JSON.stringify(now) === JSON.stringify(before);
  const Bar = ({ parts, old = false }: { parts: NonNullable<typeof now>; old?: boolean }) => (
    <div class={old ? 'bar old' : 'bar'}>
      {parts.map((p) => (
        <span
          key={p.name}
          class={`part ${SIDES.includes(p.name) ? p.name : 'active'}`}
          style={{ width: `${(p.seconds / whole) * 100}%` }}
          title={`${nameOf(p.name)} ${p.seconds.toFixed(2)} 秒`}
        >
          {!old && p.seconds / whole > 0.13 && `${nameOf(p.name)} ${digits(Number(p.seconds.toFixed(2)))}`}
        </span>
      ))}
    </div>
  );
  return (
    <div class="timeline">
      {!same && before && <Bar parts={before} old />}
      <Bar parts={now} />
      <i ref={cursor} hidden />
    </div>
  );
}

/** What the numbers of one topic come to, tried out with the rules of the game. */
export function Results() {
  const tried = effects.value;
  if (!tried || tried.id !== model.value) return null;
  const { now, before, id } = tried;
  const name = aspect.value;
  const which = slot.value;
  const facts = FACTS[name]!(now, id);
  const was = new Map(FACTS[name]!(before, id).map((f) => [f.name, f]));
  const uses = which && now.measured[which] ? usesToBreak(now.measured[which].damage, sharedValue('hp')) : null;
  return (
    <section class="results-now" aria-label="實際效果">
      <h2>{name}</h2>
      {which && <Timeline id={id} slot={which} />}
      {facts.length === 0 && <p class="hint-line">還沒做。</p>}
      <dl class="facts">
        {facts.map((f) => {
          const old = was.get(f.name);
          const moved = old?.text !== f.text;
          return (
            <div key={f.name} class={moved ? 'fact moved' : 'fact'} title={f.about}>
              <dt>{f.name}</dt>
              <dd>
                {f.text}
                {f.unit && ` ${f.unit}`}
                {moved && <small>原本 {old?.text ?? '沒有'}</small>}
              </dd>
            </div>
          );
        })}
      </dl>
      {uses?.fewerFrom && <p class="hint-line">一次的傷害到 {uses.fewerFrom}，打壞一件就少用一次。</p>}
    </section>
  );
}
