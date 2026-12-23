import type { Rules } from 'furnicrazy-core';
import { computed } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { rulesFor, type Strike } from '../tuning/measure.ts';
import { usesToBreak } from '../tuning/oddities.ts';
import { published } from '../tuning/published.ts';
import { digits } from './typing.ts';
import { effects, model, options, sharedValue, shownNumbers } from './state.ts';

const NAMES: Record<string, string> = { windup: '預備', active: '出招', recovery: '收招', rest: '冷卻' };
const HZ = 30;
const rulesNow = computed(() => rulesFor(shownNumbers.value));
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

function Fact({ name, about, now, before, unit }: { name: string; about: string; now: number | null; before: number | null | undefined; unit: string }) {
  const text = (v: number | null) => (v === null ? '不會' : `${digits(Number(v.toFixed(2)))} ${unit}`.trim());
  const moved = before !== undefined && text(now) !== text(before);
  return (
    <div class={moved ? 'fact moved' : 'fact'} title={about}>
      <dt>{name}</dt>
      <dd>
        {text(now)}
        {moved && <small>原本 {text(before)}</small>}
      </dd>
    </div>
  );
}

const reachOf = (s: Strike | null) => (s && s.damage > 0 ? s.reach : null);
const inescapableOf = (s: Strike | null) => (s && s.damage > 0 ? s.inescapable : null);
const usesOf = (s: Strike | null) => (s && usesToBreak(s.damage, sharedValue('hp'))?.uses) ?? null;

/** What all the numbers come to, tried out with the rules of the game; for the attack that is being looked at. */
export function Results() {
  const measured = effects.value;
  if (!measured || measured.id !== model.value) return null;
  const { now, before, id } = measured;
  const slot: Slot = options.value.marks.slot ?? 'attack';
  const [strike, was] = [now[slot], before[slot]];
  if (!strike) return <p class="results-now">{slot === 'attack' ? '攻擊還沒做' : '特殊攻擊還沒做'}</p>;
  const hp = sharedValue('hp');
  const uses = usesToBreak(strike.damage, hp);
  return (
    <section class="results-now" aria-label="實際效果">
      <Timeline id={id} slot={slot} />
      <dl class="facts">
        <Fact name="按下後多久打到" about="對方就站在正前方的時候" now={strike.startsAfter} before={was?.startsAfter} unit="秒" />
        <Fact name="多久能再用" about="從按下到可以再按" now={strike.again} before={was?.again} unit="秒" />
        <Fact name="用一次的傷害" about="對方站在前面不動，一次總共受到多少" now={strike.damage} before={was?.damage} unit="" />
        <Fact name="幾次打壞一件" about={`每次都打中，打壞血量 ${hp} 的傢俱要用幾次`} now={usesOf(strike)} before={was ? usesOf(was) : undefined} unit="次" />
        <Fact name="真的打得到多遠" about="從身體前緣算起，對方站著不動" now={reachOf(strike)} before={was ? reachOf(was) : undefined} unit="公尺" />
        <Fact
          name="逃不掉的距離"
          about="對方看到預備動作才走開，離這麼近還是會被打到"
          now={inescapableOf(strike)}
          before={was ? inescapableOf(was) : undefined}
          unit="公尺"
        />
      </dl>
      {uses?.fewerFrom && <p class="hint-line">一次的傷害到 {uses.fewerFrom}，打壞一件就少用一次。</p>}
    </section>
  );
}
