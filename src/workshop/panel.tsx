import { signal } from '@preact/signals';
import { Fragment } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { allFurniture, COMMON, dialsOf, SHARED, type DialValue, type Furniture } from 'furnicrazy-core/content';
import { inTab, keepText, recallText } from '../kept.ts';
import { ownerName } from '../tuning/change.ts';
import { draft, putAllBack } from '../tuning/draft.ts';
import type { Bench } from './bench.ts';
import { DialRow } from './dial_row.tsx';
import {
  changedOf,
  demonstrationOf,
  dials,
  isFurniture,
  lookAt,
  mistakeOf,
  oddities,
  openTab,
  owner,
  publishedDials,
  show,
  tab,
  TABS,
  turnedOf,
} from './state.ts';
import { digits } from './typing.ts';

/** Groups whose seldom needed numbers are shown, for as long as the page is open. */
const opened = signal<ReadonlySet<string>>(new Set());
/** The list scrolls to this number once, and puts the cursor there if somebody asked for it. */
const wanted = signal<{ key: string; focus: boolean } | null>(null);

/** Takes away whatever hides a number now. */
function reveal(id: string, key: string, focus: boolean) {
  const dial = dialsOf(id).find((d) => d.key === key);
  if (!dial) return;
  if (isFurniture(id)) openTab(dial.group);
  if (dial.rare) opened.value = new Set([...opened.value, dial.group]);
  wanted.value = { key, focus };
}
/** Goes to one number. */
export function goTo(id: string, key: string) {
  reveal(id, key, true);
  show(id);
}

const LAST = 'furnicrazy.tuning.last';
const [lastOwner, lastKey] = (recallText(LAST, inTab) ?? '').split('/');
// Back from a match, or after a reload, it goes on where it stopped. Without the cursor, or the keyboard of a phone would open.
if (lastKey && lastOwner === owner.peek()) reveal(lastOwner, lastKey, false);

/** After a change has settled, the furniture shows what it did. */
const SHOW_AFTER_MS = 420;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const showsChanges = signal(!calm.matches);

/** Furniture that has a number of its own instead of the shared one. */
const apart = (key: string) =>
  allFurniture
    .filter((f) => draft.value[f.id]?.[key] !== undefined)
    .map((f) => `${f.name}（${digits(draft.value[f.id]![key]!)}）`)
    .join('、');

function Rows({ name, list, onTurn }: { name: string; list: DialValue[]; onTurn(d: DialValue): void }) {
  const id = owner.value;
  const before = publishedDials.value;
  const turned = turnedOf(id);
  const odd = (d: DialValue) => oddities.value.filter((o) => o.keys.find((k) => list.some((x) => x.key === k)) === d.key).map((o) => o.text);
  // Whatever is changed, odd, or wrong is never folded away.
  const shown = list.filter((d) => !d.rare || opened.value.has(name) || turned.has(d.key) || odd(d).length > 0 || mistakeOf(id, d.key));
  const hidden = list.length - shown.length;
  const parts = [...new Set(shown.map((d) => d.part))];
  return (
    <div class="rows">
      {parts.map((part) => (
        <Fragment key={part ?? ''}>
          {part && parts.length > 1 && <h3>{part}</h3>}
          {shown
            .filter((d) => d.part === part)
            .map((d) => (
              <DialRow
                key={`${id}.${d.key}`}
                owner={id}
                dial={d}
                before={before.get(d.key)!}
                changed={turned.has(d.key)}
                odd={odd(d)}
                onTurn={onTurn}
                {...(id === SHARED && { apart: apart(d.key) })}
              />
            ))}
        </Fragment>
      ))}
      {hidden > 0 && (
        <button type="button" class="quiet" onClick={() => (opened.value = new Set([...opened.value, name]))}>
          還有比較少用的 {hidden} 項
        </button>
      )}
    </div>
  );
}

function Tabs({ list }: { list: DialValue[] }) {
  const turned = turnedOf(owner.value);
  return (
    <nav class="tabs" aria-label="要調什麼">
      {TABS.map((t) => {
        const count = list.filter((d) => d.group === t && turned.has(d.key)).length;
        return (
          <button type="button" key={t} aria-pressed={tab.value === t} onClick={() => openTab(t)}>
            {t}
            {count > 0 && <em aria-label={`改了 ${count} 項`}>{count}</em>}
          </button>
        );
      })}
    </nav>
  );
}

/** What the open tab is about. */
function Intro({ id, count }: { id: string; count: number }) {
  if (tab.value === COMMON) {
    return (
      <div class="intro">
        <p class="note">
          每一件傢俱都有這 {count} 項。打勾的跟著共用的數值，改了數字就變成{ownerName(id)}自己的。{' '}
          <button type="button" class="quiet" onClick={() => show(SHARED)}>
            去改共用的
          </button>
        </p>
        <span>跟共用</span>
      </div>
    );
  }
  const f = allFurniture.find((x) => x.id === id) as Furniture;
  const move = tab.value === '攻擊' ? f.attack : f.skill;
  return (
    <p class="note">{move ? `${move.about}。每一件傢俱的${tab.value}都不一樣，所以項目也不同。` : `${tab.value}還沒做，做好之後數值會自己出現在這裡。`}</p>
  );
}

export function Panel({ bench }: { bench: { current: Bench | null } }) {
  const id = owner.value;
  const list = dials.value;
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  useEffect(() => {
    if (!wanted.value) return;
    const { key, focus } = wanted.value;
    const row = box.current?.querySelector(`[data-key="${CSS.escape(key)}"]`);
    row?.scrollIntoView({ block: 'center' });
    if (focus) row?.querySelector<HTMLInputElement>('input[type=text]')?.focus({ preventScroll: true });
    wanted.value = null;
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  const onTurn = (d: DialValue) => {
    keepText(LAST, `${id}/${d.key}`, inTab);
    lookAt(d);
    clearTimeout(timer.current);
    const move = demonstrationOf(d);
    if (!showsChanges.value || !move) return;
    timer.current = setTimeout(() => bench.current?.do(move), SHOW_AFTER_MS) as unknown as number;
  };
  const count = changedOf(id);
  const inGroup = (g: string) => list.filter((d) => d.group === g);
  const groups = [...new Set(list.map((d) => d.group))];
  return (
    <div class="panel" ref={box}>
      {isFurniture(id) ? (
        <>
          <Tabs list={list} />
          <Intro id={id} count={inGroup(COMMON).length} />
          <Rows name={tab.value} list={inGroup(tab.value)} onTurn={onTurn} />
        </>
      ) : (
        <>
          {id === SHARED && <p class="note">改這裡，所有打勾「跟共用」的傢俱會一起變。</p>}
          {groups.map((g) => (
            <Fragment key={g}>
              {groups.length > 1 && <h2>{g}</h2>}
              <Rows name={g} list={inGroup(g)} onTurn={onTurn} />
            </Fragment>
          ))}
        </>
      )}
      {count > 0 && (
        <button type="button" onClick={() => putAllBack(id)}>
          把{ownerName(id)}的 {count} 項都還原
        </button>
      )}
    </div>
  );
}
