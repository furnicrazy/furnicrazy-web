import '@fontsource/huninn/400.css';
import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { SceneFile } from 'furnicrazy-core';
import { allHouses, allObjects, objectRules } from 'furnicrazy-core/content';
import '../ui/style.css';
import { drawnHouse, keepHouse, wholeHouse } from './drawn_house.ts';
import './editor.css';
import { add, addOpening, changed, find, FLOOR_LOOKS, LIST_NAMES, move, objectName, problemsOf, snap, subjectOf, type Selected } from './house_file.ts';
import { Plan } from './plan.tsx';
import { inChinese } from './problems.ts';

const MOST_UNDO = 60;
/** What another tab changes within this time is one step for undo: while something is dragged, it keeps every centimetre. */
const SAME_CHANGE_MS = 2000;
/** Whether the house as it is to be seen is in this browser: not yet, as nothing has been changed, or not at all. */
type Kept = 'kept' | 'not yet' | 'no room';
const CLIMBS = [
  ['north', '往上'],
  ['east', '往右'],
  ['south', '往下'],
  ['west', '往左'],
] as const;
/** Things that come with an opening in a wall and are not placed by themselves. */
const WITH_WALL = ['sliding_door', 'house_door'];

const Amount = ({ name, value, step = 10, least = 0, set }: { name: string; value: number; step?: number; least?: number; set(v: number): void }) => (
  <label class="amount">
    {name}
    <input
      type="number"
      value={value}
      step={step}
      min={least}
      onChange={(e) => Number.isFinite(e.currentTarget.valueAsNumber) && set(Math.round(e.currentTarget.valueAsNumber))}
    />
  </label>
);
function Choice<T extends string>({ name, value, options, set }: { name: string; value: T; options: readonly (readonly [T, string])[]; set(v: T): void }) {
  return (
    <label class="amount">
      {name}
      <select value={value} onChange={(e) => set(e.currentTarget.value as T)}>
        {options.map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The fields of whatever is selected. */
function Details({
  file,
  selected,
  change,
  note,
}: {
  file: SceneFile;
  selected: Selected;
  change(c: (copy: SceneFile) => void): void;
  note(text: string): void;
}) {
  const item = find(file, selected);
  if (!item) return null;
  /** Changes the selected thing itself. */
  const set = (c: (it: any) => void) => change((copy) => c(find(copy, selected)));
  const title = 'object' in item ? objectName(item.object) : LIST_NAMES[selected.list];
  const places: [string, string][] = [
    ...file.surfaces.map((s): [string, string] => [s.id, `地板 ${s.id}`]),
    ...file.objects.filter((o) => objectRules[o.object]?.stand).map((o): [string, string] => [`${o.id}.top`, `${objectName(o.object)} ${o.id} 上面`]),
  ];
  const lengths = 'object' in item ? objectRules[item.object]?.lengths : undefined;
  return (
    <section class="card details">
      <h2>
        {title} <small>{item.id}</small>
      </h2>
      {'at' in item && (
        <>
          <Amount name="左右" value={item.at[0]} set={(v) => set((i) => (i.at = [v, i.at[1]]))} />
          <Amount name="上下" value={item.at[1]} set={(v) => set((i) => (i.at = [i.at[0], v]))} />
          {lengths && (
            <Amount
              name="長度"
              value={item.size?.[0] ?? objectRules[item.object]!.size[0]}
              least={lengths[0]}
              set={(v) => set((i) => (i.size = [v, objectRules[i.object]!.size[1]]))}
            />
          )}
          <button type="button" onClick={() => set((i) => (i.turn = (i.turn + 90) % 360))}>
            轉 90 度
          </button>
        </>
      )}
      {'area' in item &&
        ['左邊', '上邊', '寬', '深'].map((name, k) => (
          <Amount
            key={name}
            name={name}
            value={item.area[k]!}
            least={k < 2 ? 0 : 10}
            set={(v) => set((i) => (i.area = i.area.map((old: number, n: number) => (n === k ? v : old))))}
          />
        ))}
      {selected.list === 'surfaces' && 'look' in item && <Choice name="樣子" value={item.look} options={FLOOR_LOOKS} set={(v) => set((i) => (i.look = v))} />}
      {'climb' in item && (
        <>
          <Amount name="階數" value={item.steps} step={1} least={1} set={(v) => set((i) => (i.steps = v))} />
          <Choice name="往哪邊爬" value={item.climb} options={CLIMBS} set={(v) => set((i) => (i.climb = v))} />
          <Choice name="從" value={item.from} options={places} set={(v) => set((i) => (i.from = v))} />
          <Choice name="到" value={item.to} options={places} set={(v) => set((i) => (i.to = v))} />
        </>
      )}
      {'surface' in item && (
        <>
          <Choice name="放在" value={item.surface} options={places} set={(v) => set((i) => (i.surface = v))} />
          <Amount name="最多幾件" value={item.max} step={1} least={1} set={(v) => set((i) => (i.max = v))} />
        </>
      )}
      {'path' in item && item.path.length === 2 && (
        <>
          <button type="button" onClick={() => set((i) => (i.path = turned(i.path)))}>
            轉 90 度
          </button>
          {(['加通道', '加拉門'] as const).map((name) => (
            <button
              type="button"
              key={name}
              onClick={() => {
                let problem: string | null = null;
                change((copy) => (problem = addOpening(copy, selected.id, name === '加拉門')));
                if (problem) note(problem);
              }}
            >
              {name}
            </button>
          ))}
        </>
      )}
      {'openings' in item && (item.openings?.length ?? 0) > 0 && (
        <button type="button" onClick={() => set((i) => (i.openings = []))}>
          把開口都補起來
        </button>
      )}
    </section>
  );
}
/** A wall around its middle, turned a quarter. */
function turned([a, b]: [number, number][]): [number, number][] {
  const [mx, my] = [(a![0] + b![0]) / 2, (a![1] + b![1]) / 2];
  const spin = ([x, y]: [number, number]): [number, number] => [snap(mx - (y - my)), snap(my + (x - mx))];
  return [spin(a!), spin(b!)];
}

function Editor() {
  const [file, setFile] = useState<SceneFile>(() => drawnHouse.value ?? changed(allHouses[0]!, (f) => (f.name = '我的房子')));
  const [undo, setUndo] = useState<SceneFile[]>([]);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [storey, setStorey] = useState(file.storeys[0]!.id);
  const [note, setNote] = useState('');
  const [kept, setKept] = useState<Kept>(drawnHouse.value ? 'kept' : 'not yet');
  const field = useRef<HTMLInputElement>(null);
  const problems = useMemo(() => problemsOf(file), [file]);
  /** The house as this tab knows it, for whatever comes from another one. */
  const known = useRef(file);

  const show = (next: SceneFile) => {
    known.current = next;
    setFile(next);
    setNote('');
    setKept(keepHouse(next) ? 'kept' : 'no room');
  };
  const replace = (next: SceneFile, remember = true) => {
    if (remember) setUndo([...undo, file].slice(-MOST_UNDO));
    show(next);
  };
  // Another tab that draws the same house goes first: this one takes over what it does, and can undo it.
  useEffect(() => {
    let last = -Infinity;
    return drawnHouse.subscribe((theirs) => {
      if (!theirs || theirs === known.current) return;
      const before = known.current;
      known.current = theirs;
      const now = performance.now();
      if (now - last > SAME_CHANGE_MS) setUndo((list) => [...list, before].slice(-MOST_UNDO));
      last = now;
      setFile(theirs);
      setKept('kept');
      setSelected((s) => (s && find(theirs, s) ? s : null));
      setStorey((s) => (theirs.storeys.some((x) => x.id === s) ? s : theirs.storeys[0]!.id));
    });
  }, []);
  const change = (c: (copy: SceneFile) => void) => replace(changed(file, c));
  const start = (next: SceneFile) => {
    replace(next);
    setSelected(null);
    setStorey(next.storeys[0]!.id);
  };
  const insert = (what: Parameters<typeof add>[1]) => {
    let made: Selected | null = null;
    change((copy) => (made = add(copy, what, storey, copy.size[0] / 2, copy.size[1] / 2)));
    setSelected(made);
  };
  const remove = () => {
    if (!selected) return;
    change((copy) => {
      const list = copy[selected.list] as { id: string }[];
      list.splice(
        list.findIndex((i) => i.id === selected.id),
        1,
      );
    });
    setSelected(null);
  };
  const load = async (f: File | undefined) => {
    if (!f) return;
    try {
      const next = wholeHouse(JSON.parse(await f.text()));
      if (!next) return setNote('這個房子檔案不完整，沒有打開。');
      start(next);
    } catch {
      setNote('這不是房子檔案。');
    }
  };
  const save = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    link.download = `${file.name}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <main
      class="editor"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
        const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
        if (step && selected) {
          e.preventDefault();
          change((copy) => move(copy, selected, step[0]!, step[1]!));
        }
        if (e.key === 'Delete' || e.key === 'Backspace') remove();
      }}
    >
      <header>
        <input
          class="name"
          value={file.name}
          maxLength={40}
          aria-label="房子的名字"
          onChange={(e) => change((f) => (f.name = e.currentTarget.value.trim() || '我的房子'))}
        />
        <button type="button" disabled={undo.length === 0} onClick={() => (show(undo.at(-1)!), setUndo(undo.slice(0, -1)))}>
          復原
        </button>
        <button type="button" disabled={!selected} onClick={remove}>
          刪除選到的
        </button>
        <select
          aria-label="從現有的房子開始"
          value=""
          onChange={(e) =>
            start(
              changed(
                allHouses.find((h) => h.id === e.currentTarget.value)!,
                (f) => (f.name = `${f.name}（改）`),
              ),
            )
          }
        >
          <option value="" disabled>
            從現有的房子開始…
          </option>
          {allHouses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => field.current?.click()}>
          開檔案
        </button>
        <button type="button" onClick={save}>
          存成檔案
        </button>
        <input
          ref={field}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => (void load(e.currentTarget.files?.[0]), (e.currentTarget.value = ''))}
        />
        <a href="./">回遊戲</a>
      </header>
      <Plan
        file={file}
        storey={storey}
        selected={selected}
        select={setSelected}
        move={(dx, dy, begins) =>
          selected &&
          replace(
            changed(file, (copy) => move(copy, selected, dx, dy)),
            begins,
          )
        }
        reshape={(c, begins) =>
          selected &&
          replace(
            changed(file, (copy) => c(find(copy, selected)!)),
            begins,
          )
        }
      />
      <aside>
        <section class="card verdict" role="status">
          {problems.length === 0 ? (
            <p class="fine">
              可以玩了。
              {kept === 'kept' ? `已經存在這個瀏覽器裡，回遊戲就能選「${file.name}」。` : kept === 'not yet' && '改任何東西，就會存在這個瀏覽器裡。'}
            </p>
          ) : (
            <>
              <p>還不能玩：</p>
              <ul>
                {problems.slice(0, 6).map((p) => {
                  const subject = subjectOf(p);
                  return (
                    <li key={p}>
                      {subject && find(file, subject) ? (
                        <button type="button" class="point" onClick={() => setSelected(subject)}>
                          {inChinese(p)}
                        </button>
                      ) : (
                        inChinese(p)
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {kept === 'no room' && <p class="problem">這個瀏覽器存不下，關掉就沒了。請按「存成檔案」。</p>}
          {note && <p class="problem">{note}</p>}
        </section>
        {selected ? (
          <Details file={file} selected={selected} change={change} note={setNote} />
        ) : (
          <section class="card details">
            <h2>整間房子</h2>
            <Amount name="寬" value={file.size[0]} step={50} least={200} set={(v) => change((f) => (f.size = [v, f.size[1]]))} />
            <Amount name="深" value={file.size[1]} step={50} least={200} set={(v) => change((f) => (f.size = [f.size[0], v]))} />
            <p class="note">點房子裡的東西可以選它，拖著就能移動。</p>
          </section>
        )}
        {file.storeys.length > 1 && (
          <section class="card row">
            {file.storeys.map((s, i) => (
              <button type="button" key={s.id} aria-pressed={s.id === storey} onClick={() => (setStorey(s.id), setSelected(null))}>
                {i + 1} 樓
              </button>
            ))}
          </section>
        )}
        <section class="card">
          <h2>加東西</h2>
          <div class="row">
            <button type="button" onClick={() => insert('floor')}>
              地板
            </button>
            <button type="button" onClick={() => insert('wall')}>
              牆
            </button>
            <button type="button" onClick={() => insert('stairs')}>
              樓梯
            </button>
            <button type="button" onClick={() => insert('zone')}>
              擺放區
            </button>
            {allObjects
              .filter((o) => !WITH_WALL.includes(o.rules.id))
              .map((o) => (
                <button type="button" key={o.rules.id} onClick={() => insert({ object: o.rules.id })}>
                  {o.name}
                </button>
              ))}
          </div>
        </section>
      </aside>
    </main>
  );
}

render(<Editor />, document.getElementById('app')!);
