import { signal } from '@preact/signals';
import { Fragment } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { dialsOf, SHARED, type DialValue } from 'furnicrazy-core/content';
import { inTab, keepText, recallText } from '../kept.ts';
import { ownerName } from '../tuning/change.ts';
import { changes, draft, putAllBack } from '../tuning/draft.ts';
import { matches } from '../tuning/find.ts';
import type { Bench } from './bench.ts';
import { DialRow } from './dial_row.tsx';
import { changedOf, demonstrationOf, dials, isFurniture, lookAt, mistakeOf, oddities, owner, publishedDials, sharedDials, show, turnedOf } from './state.ts';

/** In the order they are usually asked for; anything new comes after. */
const ORDER = ['身體', '攻擊', '特殊攻擊', '躲藏和拉門', '視野', '跳', '摔下來'];
export const byGroup = (a: string, b: string) => {
  const place = (name: string) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);
  return place(a) - place(b);
};
/** What every piece of furniture has in the end. */
const MADE_LATER = ['攻擊', '特殊攻擊', '跳'];

/** Groups that were folded up, and those whose seldom needed numbers are shown, for as long as the page is open. */
const folded = signal<ReadonlySet<string>>(new Set());
const opened = signal<ReadonlySet<string>>(new Set());
const search = signal('');
const onlyChanged = signal(false);
/** The list scrolls to this number once, and puts the cursor there if somebody asked for it. */
const wanted = signal<{ key: string; focus: boolean } | null>(null);

const without = (set: ReadonlySet<string>, name: string) => new Set([...set].filter((n) => n !== name));
/** Takes away whatever hides a number now. */
function reveal(id: string, key: string, focus: boolean) {
  const dial = dialsOf(id).find((d) => d.key === key);
  if (!dial) return;
  search.value = '';
  onlyChanged.value = false;
  folded.value = without(folded.value, dial.group);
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

function Group({ name, list, onTurn }: { name: string; list: DialValue[]; onTurn(d: DialValue): void }) {
  const id = owner.value;
  const before = publishedDials.value;
  const turned = turnedOf(id);
  const odd = (d: DialValue) => oddities.value.filter((o) => o.keys.find((k) => list.some((x) => x.key === k)) === d.key).map((o) => o.text);
  const searching = search.value !== '' || onlyChanged.value;
  // Whatever is changed, looked for, odd, or wrong is never folded away.
  const shown = list.filter((d) => !d.rare || opened.value.has(name) || searching || turned.has(d.key) || odd(d).length > 0 || mistakeOf(id, d.key));
  const hidden = list.length - shown.length;
  const parts = [...new Set(shown.map((d) => d.part))];
  const count = list.filter((d) => turned.has(d.key)).length;
  const open = searching || !folded.value.has(name);
  return (
    <section class="group">
      <h2>
        <button type="button" aria-expanded={open} onClick={() => (folded.value = open ? new Set([...folded.value, name]) : without(folded.value, name))}>
          <span>{name}</span>
          {count > 0 && <em>改了 {count} 項</em>}
        </button>
      </h2>
      {open && (
        <div class="rows">
          {parts.map((part) => (
            <Fragment key={part ?? ''}>
              {part && parts.length > 1 && <h3>{part}</h3>}
              {shown
                .filter((d) => d.part === part)
                .map((d) => (
                  <DialRow key={`${id}.${d.key}`} owner={id} dial={d} before={before.get(d.key)!} changed={turned.has(d.key)} odd={odd(d)} onTurn={onTurn} />
                ))}
            </Fragment>
          ))}
          {hidden > 0 && (
            <button type="button" class="quiet" onClick={() => (opened.value = new Set([...opened.value, name]))}>
              比較少用的 {hidden} 項
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Which furniture does not follow the shared numbers does not show from the shared numbers themselves. */
function SharedNote() {
  const own = Object.entries(draft.value)
    .filter(([id]) => isFurniture(id))
    .map(([id, values]) => ({ id, keys: Object.keys(values).filter((k) => sharedDials.value.has(k)) }))
    .filter((o) => o.keys.length > 0);
  return (
    <p class="note">
      這裡改一次，跟著共用的傢俱都會一起變。
      {own.length > 0 &&
        `不會跟著變的：${own.map((o) => `${ownerName(o.id)}（${o.keys.map((k) => sharedDials.value.get(k)!.name).join('、')}）`).join('；')}。`}
    </p>
  );
}

export function Panel({ bench }: { bench: { current: Bench | null } }) {
  const id = owner.value;
  const list = dials.value;
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const needle = search.value.trim();
  const turned = turnedOf(id);
  const found = list.filter((d) => (!onlyChanged.value || turned.has(d.key)) && (needle === '' || matches(d, needle)));
  const groups = [...new Set(found.map((d) => d.group))].toSorted(byGroup);
  const missing = isFurniture(id) && needle === '' && !onlyChanged.value ? MADE_LATER.filter((g) => !list.some((d) => d.group === g)) : [];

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
  return (
    <div class="panel" ref={box}>
      <div class="find">
        <input
          type="search"
          placeholder="找數值，例如「距離」"
          aria-label="找數值"
          value={search.value}
          onInput={(e) => (search.value = e.currentTarget.value)}
        />
        <button
          type="button"
          aria-pressed={onlyChanged.value}
          disabled={changes.value.length === 0 && !onlyChanged.value}
          onClick={() => (onlyChanged.value = !onlyChanged.value)}
        >
          只看改過的
        </button>
      </div>
      {id === SHARED && <SharedNote />}
      {groups.map((g) => (
        <Group key={g} name={g} list={found.filter((d) => d.group === g)} onTurn={onTurn} />
      ))}
      {found.length === 0 && <p class="note">{onlyChanged.value ? '這裡沒有改過的數值。' : '沒有符合的數值。'}</p>}
      {missing.map((g) => (
        <p class="note" key={g}>
          {g}還沒做，做好之後數值會自己出現在這裡。
        </p>
      ))}
      {count > 0 && (
        <button type="button" onClick={() => putAllBack(id)}>
          把{ownerName(id)}的 {count} 項都還原
        </button>
      )}
    </div>
  );
}
