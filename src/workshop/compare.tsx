import { computed, signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { allFurniture, dialsOf, type DialValue } from 'furnicrazy-core/content';
import { draft } from '../tuning/draft.ts';
import { measure, rulesFor, secondsToBreak, type Measured, type Strike } from '../tuning/measure.ts';
import { published } from '../tuning/published.ts';
import { digits } from './dial_row.tsx';
import { wanted } from './panel.tsx';
import { show } from './state.ts';

const ids = allFurniture.filter((f) => f.ready).map((f) => f.id);
const nameOf = (id: string) => allFurniture.find((f) => f.id === id)!.name;

interface Tried extends Measured {
  /** Seconds to break one of the kind compared with, who only stands there. */
  breaks: number | null;
}
const baseline = signal(ids[0]!);
const onlyDifferent = signal(false);
const tried = signal<Record<string, Tried>>({});

/** One after another, so that the page stays quick. */
function useTrying() {
  const [numbers, against] = [draft.value, baseline.value];
  useEffect(() => {
    let timer = 0;
    const rules = rulesFor(numbers);
    const next = (left: string[]) => {
      const [id, ...rest] = left;
      if (!id) return;
      const measured = measure(rules, id);
      const breaks = measured.attack && measured.attack.damage > 0 ? secondsToBreak(rules, id, against, measured.attack.reach) : null;
      tried.value = { ...tried.peek(), [id]: { ...measured, breaks } };
      timer = setTimeout(next, 0, rest) as unknown as number;
    };
    timer = setTimeout(next, 0, ids) as unknown as number;
    return () => clearTimeout(timer);
  }, [numbers, against]);
}

interface Row {
  name: string;
  unit: string;
  group: string;
  /** Undefined where the furniture has nothing of the kind. */
  values: (number | null | undefined)[];
  /** The number behind it, if it can be turned. */
  key?: string;
  changed?: boolean[];
}

const reachOf = (s: Strike) => (s.damage > 0 ? s.reach : null);
const RESULTS: { name: string; unit: string; of(m: Tried): number | null | undefined }[] = [
  { name: '攻擊：按下後多久打到', unit: '秒', of: (m) => m.attack?.startsAfter },
  { name: '攻擊：多久能再用', unit: '秒', of: (m) => m.attack?.again },
  { name: '攻擊：用一次的傷害', unit: '', of: (m) => m.attack?.damage },
  { name: '攻擊：平均每秒傷害', unit: '', of: (m) => m.attack && m.attack.damage / m.attack.again },
  { name: '攻擊：真的打得到多遠', unit: '公尺', of: (m) => m.attack && reachOf(m.attack) },
  { name: '打壞一個站著不動的', unit: '秒', of: (m) => m.breaks },
  { name: '特殊攻擊：用一次的傷害', unit: '', of: (m) => m.skill?.damage },
  { name: '特殊攻擊：真的打得到多遠', unit: '公尺', of: (m) => m.skill && reachOf(m.skill) },
  { name: '特殊攻擊：多久能再用', unit: '秒', of: (m) => m.skill?.again },
  { name: '走 5 公尺', unit: '秒', of: (m) => m.walk },
];

/** Numbers that every furniture has under the same key can stand side by side. */
const shared = computed<Row[]>(() => {
  const all = ids.map((id) => new Map(dialsOf(id, draft.value).map((d) => [d.key, d])));
  const before = ids.map((id) => new Map(dialsOf(id, published.value).map((d) => [d.key, d])));
  const keys = [...all[0]!.values()].filter((d: DialValue) => all.every((m) => m.has(d.key)));
  return keys.map((d) => ({
    name: d.name,
    unit: d.unit,
    group: d.group,
    key: d.key,
    values: all.map((m) => m.get(d.key)!.value),
    changed: all.map((m, i) => m.get(d.key)!.value !== before[i]!.get(d.key)!.value),
  }));
});

const text = (v: number | null | undefined) => (v === undefined ? '－' : v === null ? '不會' : digits(Number(v.toFixed(2))));
function against(v: number | null | undefined, base: number | null | undefined) {
  if (typeof v !== 'number' || typeof base !== 'number' || base === 0) return '';
  const percent = Math.round((v / base - 1) * 100);
  return percent === 0 ? '' : `${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`;
}

export function Compare() {
  useTrying();
  const at = ids.indexOf(baseline.value);
  const results: Row[] = RESULTS.map((r) => ({
    name: r.name === '打壞一個站著不動的' ? `打壞一個站著不動的${nameOf(baseline.value)}` : r.name,
    unit: r.unit,
    group: '實際效果',
    values: ids.map((id) => (tried.value[id] ? r.of(tried.value[id]) : undefined)),
  }));
  const rows = [...results, ...shared.value].filter((r) => !onlyDifferent.value || new Set(r.values.map(text)).size > 1);
  const groups = [...new Set(rows.map((r) => r.group))];
  return (
    <div class="wide">
      <div class="row tools">
        <label>
          跟誰比{' '}
          <select value={baseline.value} onChange={(e) => (baseline.value = e.currentTarget.value)}>
            {ids.map((id) => (
              <option key={id} value={id}>
                {nameOf(id)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" aria-pressed={onlyDifferent.value} onClick={() => (onlyDifferent.value = !onlyDifferent.value)}>
          只看不一樣的
        </button>
      </div>
      <p class="note">百分比是跟{nameOf(baseline.value)}比，多不一定好，少不一定不好。「實際效果」是照遊戲規則試打出來的，沒有算進躲開、被牆擋住和對方還手。</p>
      <div class="table">
        <table>
          <thead>
            <tr>
              <th scope="col">數值</th>
              {ids.map((id) => (
                <th scope="col" key={id} class={id === baseline.value ? 'base' : ''}>
                  <button type="button" class="quiet" onClick={() => show(id)}>
                    {nameOf(id)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g}>
              <tr class="group-name">
                <th scope="colgroup" colSpan={ids.length + 1}>
                  {g}
                </th>
              </tr>
              {rows
                .filter((r) => r.group === g)
                .map((r) => (
                  <tr key={r.name}>
                    <th scope="row">
                      {r.name}
                      {r.unit && <span class="unit">{r.unit}</span>}
                    </th>
                    {r.values.map((v, i) => {
                      const cell = (
                        <>
                          {text(v)}
                          <small>{i === at ? '' : against(v, r.values[at])}</small>
                        </>
                      );
                      return (
                        <td key={ids[i]} class={`${i === at ? 'base ' : ''}${r.changed?.[i] ? 'changed' : ''}`}>
                          {r.key ? (
                            <button
                              type="button"
                              title={`調${nameOf(ids[i]!)}的${r.name}`}
                              onClick={() => {
                                wanted.value = r.key!;
                                show(ids[i]!);
                              }}
                            >
                              {cell}
                            </button>
                          ) : (
                            cell
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </tbody>
          ))}
        </table>
      </div>
      <p class="note">各傢俱的攻擊方式不一樣，細項請到各自的「調數值」裡改。</p>
    </div>
  );
}
