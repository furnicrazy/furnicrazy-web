import type { Rules } from 'furnicrazy-core';
import { computed } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { draft } from '../tuning/draft.ts';
import { rulesFor, type Strike } from '../tuning/measure.ts';
import { usesToBreak } from '../tuning/oddities.ts';
import { published } from '../tuning/published.ts';
import { digits } from './dial_row.tsx';
import { effects, sharedDials, weakest } from './state.ts';

const NAMES: Record<string, string> = { windup: '預備', active: '出招', recovery: '收招', rest: '冷卻' };
const HZ = 30;
const rulesNow = computed(() => rulesFor(draft.value));
const rulesBefore = computed(() => rulesFor(published.value));
/** The running action, told by the preview on every picture. */
export const running: { now: { slot: string; seconds: number } | null } = { now: null };

type Slot = 'attack' | 'skill';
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
          class={`part ${p.name}`}
          style={{ width: `${(p.seconds / whole) * 100}%` }}
          title={`${NAMES[p.name] ?? p.name} ${p.seconds.toFixed(2)} 秒`}
        >
          {!old && p.seconds / whole > 0.13 && `${NAMES[p.name] ?? p.name} ${digits(Number(p.seconds.toFixed(2)))}`}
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

function Fact({ name, now, before, unit }: { name: string; now: number | null; before: number | null | undefined; unit: string }) {
  const text = (v: number | null) => (v === null ? '不會' : `${digits(Number(v.toFixed(2)))} ${unit}`);
  const moved = before !== undefined && text(now) !== text(before);
  return (
    <div class={moved ? 'fact moved' : 'fact'}>
      <dt>{name}</dt>
      <dd>
        {text(now)}
        {moved && <small>原本 {text(before)}</small>}
      </dd>
    </div>
  );
}

function StrikeFacts({ slot, now, before }: { slot: Slot; now: Strike; before: Strike | null }) {
  const id = effects.value!.id;
  const uses = usesToBreak(now.damage, weakest.value);
  const usesBefore = before && usesToBreak(before.damage, weakest.value);
  return (
    <section class="strike">
      <h3>{slot === 'attack' ? '攻擊' : '特殊攻擊'}</h3>
      <Timeline id={id} slot={slot} />
      <dl class="facts">
        <Fact name="按下後多久打到" now={now.startsAfter} before={before?.startsAfter} unit="秒" />
        <Fact name="多久能再用" now={now.again} before={before?.again} unit="秒" />
        <Fact name="用一次的傷害" now={now.damage} before={before?.damage} unit="" />
        <Fact
          name="真的打得到多遠"
          now={now.damage > 0 ? now.reach : null}
          before={before ? (before.damage > 0 ? before.reach : null) : undefined}
          unit="公尺"
        />
      </dl>
      {uses && (
        <p class={usesBefore && usesBefore.uses !== uses.uses ? 'note moved' : 'note'}>
          每次都打中的話，用 {uses.uses} 次打壞血量 {weakest.value} 的傢俱
          {usesBefore && usesBefore.uses !== uses.uses && `（原本 ${usesBefore.uses} 次）`}
          {uses.fewerFrom !== null && `；傷害到 ${uses.fewerFrom} 就只要 ${uses.uses - 1} 次`}。
        </p>
      )}
    </section>
  );
}

/** What all the numbers come to, tried out with the rules of the game. */
export function Results() {
  const measured = effects.value;
  if (!measured) return null;
  const { now, before } = measured;
  return (
    <section class="results-now" aria-label="實際效果">
      <h2>實際效果</h2>
      <p class="note">不是用公式算的，是照遊戲規則試打出來的。</p>
      <dl class="facts">
        <Fact name="走 5 公尺" now={now.walk} before={before.walk} unit="秒" />
        <Fact name="躲回去" now={sharedDials.value.get('hideSeconds')!.value} before={undefined} unit="秒" />
      </dl>
      {now.attack && <StrikeFacts slot="attack" now={now.attack} before={before.attack} />}
      {now.skill && <StrikeFacts slot="skill" now={now.skill} before={before.skill} />}
    </section>
  );
}
