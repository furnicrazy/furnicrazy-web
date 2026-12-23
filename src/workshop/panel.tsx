import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { SHARED, type DialValue } from 'furnicrazy-core/content';
import { ownerName } from '../tuning/change.ts';
import { changes, draft, putAllBack } from '../tuning/draft.ts';
import type { Bench } from './bench.ts';
import { DialRow } from './dial_row.tsx';
import { Results } from './results.tsx';
import { changedOf, demonstrationOf, dials, isFurniture, lookAt, oddities, owner, publishedDials, sharedDials, turned } from './state.ts';

/** In the order they are usually asked for; anything new comes after. */
const ORDER = ['身體', '攻擊', '特殊攻擊', '視野', '跳', '摔下來'];
const groupsOf = (list: DialValue[]) => {
  const names = [...new Set(list.map((d) => d.group))];
  const place = (name: string) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);
  return names.toSorted((a, b) => place(a) - place(b)).map((name) => ({ name, dials: list.filter((d) => d.group === name) }));
};

/** Groups that were folded up, by name, for as long as the page is open. */
const folded = signal<ReadonlySet<string>>(new Set());
const search = signal('');
const onlyChanged = signal(false);
/** Set by whoever wants a certain number to be found: the list scrolls to it once. */
export const wanted = signal<string | null>(null);

/** After a change has settled, the furniture shows what it did. */
const SHOW_AFTER_MS = 420;
export const showsChanges = signal(true);

function Group({ name, list, onTurn }: { name: string; list: DialValue[]; onTurn(d: DialValue): void }) {
  const [all, setAll] = useState(false);
  const id = owner.value;
  const before = publishedDials.value;
  const odd = (d: DialValue) => oddities.value.filter((o) => o.keys.find((k) => list.some((x) => x.key === k)) === d.key).map((o) => o.text);
  const isChanged = (d: DialValue) => turned.value.has(d.key);
  const searching = search.value !== '' || onlyChanged.value;
  // Whatever is changed, looked for, or odd is never folded away.
  const shown = list.filter((d) => !d.rare || all || searching || isChanged(d) || odd(d).length > 0 || wanted.value === d.key);
  const hidden = list.length - shown.length;
  const count = list.filter(isChanged).length;
  const open = searching || !folded.value.has(name);
  return (
    <section class="group">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            const next = new Set(folded.value);
            if (!next.delete(name)) next.add(name);
            folded.value = next;
          }}
        >
          <span>{name}</span>
          {count > 0 && <em>改了 {count} 項</em>}
        </button>
      </h2>
      {open && (
        <div class="rows">
          {shown.map((d) => (
            <DialRow
              key={`${id}.${d.key}`}
              owner={id}
              dial={d}
              before={before.get(d.key)!}
              changed={isChanged(d)}
              shared={isFurniture(id) ? (sharedDials.value.get(d.key) ?? null) : null}
              odd={odd(d)}
              onTurn={onTurn}
            />
          ))}
          {hidden > 0 && (
            <button type="button" class="quiet" onClick={() => setAll(true)}>
              比較少用的 {hidden} 項
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Which furniture follows the shared numbers does not show from the shared numbers themselves. */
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
  const found = list.filter((d) => {
    if (onlyChanged.value && !turned.value.has(d.key)) return false;
    return needle === '' || `${d.group}${d.name}${d.about ?? ''}`.includes(needle);
  });

  useEffect(() => {
    if (!wanted.value) return;
    const row = box.current?.querySelector(`[data-key="${CSS.escape(wanted.value)}"]`);
    row?.scrollIntoView({ block: 'center' });
    row?.querySelector('input')?.focus({ preventScroll: true });
    wanted.value = null;
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  const onTurn = (d: DialValue) => {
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
          placeholder="找數值，例如「攻擊」"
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
      {groupsOf(found).map((g) => (
        <Group key={g.name} name={g.name} list={g.dials} onTurn={onTurn} />
      ))}
      {found.length === 0 && <p class="note">沒有符合的數值。</p>}
      {count > 0 && (
        <button type="button" onClick={() => putAllBack(id)}>
          把{ownerName(id)}的 {count} 項都還原
        </button>
      )}
      {isFurniture(id) && <Results />}
    </div>
  );
}
