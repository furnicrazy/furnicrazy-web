import { computed, signal } from '@preact/signals';
import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { allFurniture, COMMON, dialsOf, SHARED, type DialValue } from 'furnicrazy-core/content';
import { ownerName } from '../tuning/change.ts';
import { draft } from '../tuning/draft.ts';
import { measure, rulesFor, secondsToBreak, type Measured, type Strike } from '../tuning/measure.ts';
import { characters } from '../render/looks.ts';
import { isReady, mistakeOf, openTab, show, tab, TABS, turnedOf } from './state.ts';
import { digits, useTyping } from './typing.ts';

const furniture = allFurniture.map((f) => f.id);
const columns = [SHARED, ...furniture];
/** What the numbers come to stands beside the numbers themselves. */
const showsResults = signal(false);

interface Tried extends Measured {
  /** Seconds to break one of the kind compared with, who only stands there. */
  breaks: number | null;
}
const baseline = signal(furniture[0]!);
const onlyDifferent = signal(false);
const withRare = signal(false);
/** On a phone two fit side by side. */
const pair = signal<[string, string]>([furniture[0]!, furniture[1]!]);
const tried = signal<Record<string, Tried>>({});

/** One after another, so that the page stays quick. */
function useTrying() {
  const [numbers, against] = [draft.value, baseline.value];
  useEffect(() => {
    let timer = 0;
    const next = (rules: ReturnType<typeof rulesFor>, [id, ...rest]: string[]) => {
      if (!id) return;
      const measured = measure(rules, id);
      const breaks = measured.attack && measured.attack.damage > 0 ? secondsToBreak(rules, id, against, measured.attack.reach) : null;
      tried.value = { ...tried.peek(), [id]: { ...measured, breaks } };
      timer = setTimeout(next, 0, rules, rest) as unknown as number;
    };
    timer = setTimeout(() => next(rulesFor(numbers), furniture), 90) as unknown as number;
    return () => clearTimeout(timer);
  }, [numbers, against]);
}

const hurting = (s: Strike | null, value: (s: Strike) => number) => s && (s.damage > 0 ? value(s) : null);
/** Undefined where the furniture has nothing of the kind, null where it never happens. */
const RESULTS: { name: string; unit: string; of(m: Tried): number | null | undefined }[] = [
  { name: '攻擊：按下後多久打到', unit: '秒', of: (m) => (m.attack ? m.attack.startsAfter : undefined) },
  { name: '攻擊：多久能再用', unit: '秒', of: (m) => m.attack?.again },
  { name: '攻擊：用一次的傷害', unit: '', of: (m) => m.attack?.damage },
  { name: '攻擊：平均每秒傷害', unit: '', of: (m) => (m.attack ? m.attack.damage / m.attack.again : undefined) },
  { name: '攻擊：真的打得到多遠', unit: '公尺', of: (m) => (m.attack ? hurting(m.attack, (s) => s.reach) : undefined) },
  { name: '攻擊：打得到的角度', unit: '度', of: (m) => (m.attack ? hurting(m.attack, (s) => s.spread) : undefined) },
  { name: '攻擊：逃不掉的距離', unit: '公尺', of: (m) => (m.attack ? hurting(m.attack, (s) => s.inescapable) : undefined) },
  { name: '打壞一個站著不動的', unit: '秒', of: (m) => (m.attack ? m.breaks : undefined) },
  { name: '特殊攻擊：用一次的傷害', unit: '', of: (m) => m.skill?.damage },
  { name: '特殊攻擊：真的打得到多遠', unit: '公尺', of: (m) => (m.skill ? hurting(m.skill, (s) => s.reach) : undefined) },
  { name: '特殊攻擊：多久能再用', unit: '秒', of: (m) => m.skill?.again },
  { name: '走 5 公尺', unit: '秒', of: (m) => m.walk },
];

const TIMING = '時間';
interface Row {
  /** A smaller heading that it stands under. */
  part: string;
  name: string;
  unit: string;
  rare: boolean;
  /** By column. Several where an attack hits in more than one way. */
  cells: Map<string, DialValue[]>;
}
/** Numbers of the same name stand side by side, whatever they are called inside. */
const rows = computed<Row[]>(() => {
  const all = new Map<string, Row>();
  for (const id of columns) {
    for (const d of dialsOf(id, draft.value).filter((x) => x.group === tab.value)) {
      const part = d.group === COMMON || d.part === TIMING ? d.part! : '';
      const key = `${part}/${d.name}`;
      let row = all.get(key);
      if (!row) all.set(key, (row = { part, name: d.name, unit: d.unit, rare: true, cells: new Map() }));
      row.rare &&= d.rare === true;
      row.cells.set(id, [...(row.cells.get(id) ?? []), d]);
    }
  }
  // What only the shared numbers have cannot be compared.
  const listed = [...all.values()].filter((r) => furniture.some((id) => r.cells.has(id)));
  // What an attack reaches and does comes first, whichever piece has it; how long it takes comes last.
  return tab.value === COMMON ? listed : listed.toSorted((a, b) => Number(a.part === TIMING) - Number(b.part === TIMING));
});

/** What others are compared with where the furniture hits in more than one way: the way that hurts most. */
function chief(cells: DialValue[], id: string): DialValue | undefined {
  if (cells.length < 2) return cells[0];
  const harm = new Map(dialsOf(id, draft.value).flatMap((d) => (d.key.endsWith('.damage') ? [[`${d.group}/${d.part}`, d.value]] : [])));
  return cells.toSorted((a, b) => (harm.get(`${b.group}/${b.part}`) ?? 0) - (harm.get(`${a.group}/${a.part}`) ?? 0))[0];
}

const text = (v: number | null | undefined) => (v === undefined ? '－' : v === null ? '不會' : digits(Number(v.toFixed(2))));
const differ = (values: string[]) => new Set(values).size > 1;
function against(v: number | null | undefined, base: number | null | undefined) {
  if (typeof v !== 'number' || typeof base !== 'number' || base === 0) return '';
  const percent = Math.round((v / base - 1) * 100);
  return percent === 0 ? '' : `${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`;
}

/** Moves on to the same column, one row down. */
function goDown(from: HTMLElement) {
  const cell = from.closest('td')!;
  const at = [...cell.parentElement!.children].indexOf(cell);
  let row = cell.parentElement!.nextElementSibling ?? cell.closest('tbody')?.nextElementSibling?.querySelector('tr');
  while (row) {
    const next = row.children[at]?.querySelector<HTMLElement>('button.cell');
    if (next) return next.focus();
    row = row.nextElementSibling;
  }
}

/** A number that turns into a field when it is pressed. */
function Cell({ id, dial, percent, changed, part }: { id: string; dial: DialValue; percent: string; changed: boolean; part: string | undefined }) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const typing = useTyping(id, dial);
  useEffect(() => field.current?.select(), [open]);
  const wrong = typing.problem ?? mistakeOf(id, dial.key);
  const label = `${ownerName(id)}的${part ?? ''}${dial.name}`;
  return (
    <div class={changed ? 'number changed' : 'number'}>
      {part && <small class="part">{part}</small>}
      {open ? (
        <input
          ref={field}
          type="text"
          inputMode="decimal"
          autocomplete="off"
          aria-label={label}
          aria-invalid={wrong !== null}
          data-undo={typing.isTyping ? undefined : 'draft'}
          value={typing.text}
          onInput={(e) => typing.type(e.currentTarget.value)}
          onBlur={() => {
            if (typing.enter()) setOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.isComposing) {
              if (typing.enter()) goDown(e.currentTarget);
            } else if (e.key === 'Escape') {
              typing.forget();
              setOpen(false);
              requestAnimationFrame(() => button.current?.focus());
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              typing.nudge((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
            }
          }}
        />
      ) : (
        <button ref={button} type="button" class="cell" aria-label={`${label} ${digits(dial.value)}，按了可以改`} onClick={() => setOpen(true)}>
          {digits(dial.value)}
        </button>
      )}
      <small>{percent}</small>
      {wrong && (
        <p class="wrong" role="alert">
          {wrong}
        </p>
      )}
    </div>
  );
}

function Pick({ name, value, choose, ids }: { name: string; value: string; choose(id: string): void; ids: string[] }) {
  return (
    <select aria-label={name} value={value} onChange={(e) => choose(e.currentTarget.value)}>
      {ids.map((id) => (
        <option key={id} value={id}>
          {ownerName(id)}
        </option>
      ))}
    </select>
  );
}

/** Every ability of every piece, or one of the attacks, or what they come to, side by side. */
export function Compare() {
  useTrying();
  const base = baseline.value;
  const abilities = !showsResults.value && tab.value === COMMON;
  // Only abilities can be shared.
  const shownColumns = abilities ? columns : furniture;
  const turned = new Map(columns.map((id) => [id, turnedOf(id)]));
  const inPair = (id: string) => (pair.value.includes(id) ? 'column in-pair' : 'column');
  const where = (id: string) => `${inPair(id)}${id === base ? ' base' : ''}`;
  const results = RESULTS.map((r) => ({
    ...r,
    name: r.name === '打壞一個站著不動的' ? `打壞一個站著不動的${ownerName(base)}` : r.name,
    values: new Map(furniture.map((id) => [id, tried.value[id] ? r.of(tried.value[id]) : undefined])),
  })).filter((r) => !onlyDifferent.value || differ([...r.values.values()].map(text)));
  const values = (r: Row) => furniture.filter((id) => r.cells.has(id)).map((id) => [...new Set(r.cells.get(id)!.map((d) => digits(d.value)))].join('、')); // prettier-ignore
  const shown = rows.value.filter((r) => (onlyDifferent.value ? differ(values(r)) : !r.rare || withRare.value || differ(values(r))));
  const several = shown.map((r) => r.cells.get(base) ?? []).find((c) => c.length > 1 && c[0]!.part !== c[1]!.part);
  const name = (label: string, unit: string) => (
    <th scope="row">
      {label}
      {unit && <span class="unit">{unit}</span>}
    </th>
  );
  const about = (id: string) => {
    const f = allFurniture.find((x) => x.id === id);
    return showsResults.value || abilities ? undefined : (tab.value === '攻擊' ? f?.attack : f?.skill)?.about;
  };
  const toggle = (label: string, state: typeof withRare) => (
    <button type="button" aria-pressed={state.value} onClick={() => (state.value = !state.value)}>
      {label}
    </button>
  );
  return (
    <div class="wide">
      <div class="row tools">
        <nav class="tabs" aria-label="要比什麼">
          {TABS.map((t) => (
            <button
              type="button"
              key={t}
              aria-pressed={!showsResults.value && tab.value === t}
              onClick={() => {
                showsResults.value = false;
                openTab(t);
              }}
            >
              {t}
            </button>
          ))}
          <button type="button" aria-pressed={showsResults.value} onClick={() => (showsResults.value = true)}>
            實際效果
          </button>
        </nav>
        <span class="pair">
          <Pick name="左邊" value={pair.value[0]} ids={shownColumns} choose={(id) => (pair.value = [id, pair.value[1]])} />
          <Pick name="右邊" value={pair.value[1]} ids={shownColumns} choose={(id) => (pair.value = [pair.value[0], id])} />
        </span>
        <label>
          跟誰比 <Pick name="跟誰比" value={base} ids={furniture} choose={(id) => (baseline.value = id)} />
        </label>
        {toggle('只看不一樣的', onlyDifferent)}
        {!abilities && !showsResults.value && toggle('比較少用的也列出來', withRare)}
      </div>
      <p class="note">
        {showsResults.value ? '照遊戲規則試打出來的，沒有算進躲開、被牆擋住和對方還手。' : '點數字就能改。'}
        {abilities && '淡色的跟著共用，深色的是自己的。'}
        百分比是跟{ownerName(base)}比，多不一定好，少不一定不好。
        {!showsResults.value && several && `${ownerName(base)}有不只一種打法，比的是「${chief(several, base)!.part}」。`}
      </p>
      <div class="table">
        <table>
          <thead>
            <tr>
              <th scope="col">數值</th>
              {shownColumns.map((id) => (
                <th scope="col" key={id} class={where(id)}>
                  <button type="button" class="quiet" onClick={() => show(id)}>
                    {id === SHARED ? '共用' : characters[id]!.name}
                  </button>
                  {about(id) && <small class="about-move">{about(id)}</small>}
                  {id !== SHARED && !isReady(id) && <small>還沒放進遊戲</small>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {showsResults.value
              ? results.map((r) => (
                  <tr key={r.name}>
                    {name(r.name, r.unit)}
                    {furniture.map((id) => (
                      <td key={id} class={where(id)}>
                        <div class="number">
                          <span>{text(r.values.get(id))}</span>
                          <small>{id === base ? '' : against(r.values.get(id), r.values.get(base))}</small>
                        </div>
                      </td>
                    ))}
                  </tr>
                ))
              : shown.map((r, i) => (
                  <Fragment key={`${r.part}/${r.name}`}>
                    {r.part !== (shown[i - 1]?.part ?? '') && (
                      <tr class="group-name">
                        <th scope="colgroup" colSpan={shownColumns.length + 1}>
                          {r.part}
                        </th>
                      </tr>
                    )}
                    <tr>
                      {name(r.name, r.unit)}
                      {shownColumns.map((id) => {
                        const cells = r.cells.get(id) ?? [];
                        const compared = chief(r.cells.get(base) ?? [], base);
                        return (
                          <td key={id} class={`${where(id)}${cells[0]?.follows ? ' follows' : ''}`}>
                            {cells.length === 0 && '－'}
                            {cells.map((d) => (
                              <Cell
                                key={d.key}
                                id={id}
                                dial={d}
                                part={cells.length > 1 ? d.part : undefined}
                                changed={turned.get(id)!.has(d.key)}
                                percent={id !== base && id !== SHARED && compared ? against(d.value, compared.value) : ''}
                              />
                            ))}
                          </td>
                        );
                      })}
                    </tr>
                  </Fragment>
                ))}
          </tbody>
        </table>
      </div>
      {(showsResults.value ? results : shown).length === 0 && <p class="note">全部都一樣。</p>}
    </div>
  );
}
