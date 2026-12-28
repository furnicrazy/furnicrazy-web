import '@fontsource/huninn/400.css';
import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { SceneFile } from 'furnicrazy-core';
import { allHouses, allObjects, houses, objectRules, practiceHouse } from 'furnicrazy-core/content';
import '../ui/style.css';
import { drawnHouse, keepHouse, wholeHouse } from './drawn_house.ts';
import './editor.css';
import { add, addOpening, changed, find, FLOOR_LOOKS, LIST_NAMES, move, objectName, problemsOf, snap, subjectOf, type Selected } from './house_file.ts';
import { Plan } from './plan.tsx';
import { houseProblem } from './problems.ts';
import { ignoreSecondPresses } from '../ui/second_press.ts';
import { inSameLanguage, local, translateDocument, words } from '../words/index.ts';

const w = words.editor;
const nameOf = (house: SceneFile) =>
  local([practiceHouse, ...houses].map(({ scene, en }) => ({ name: scene.name, en, scene })).find((h) => h.scene === house)!).name;

const MOST_UNDO = 60;
/** What another tab changes within this time is one step for undo: while something is dragged, it keeps every centimetre. */
const SAME_CHANGE_MS = 2000;
/** Whether the house as it is to be seen is in this browser: not yet, as nothing has been changed, or not at all. */
type Kept = 'kept' | 'not yet' | 'no room';
const CLIMBS = [
  ['north', w.climbs.north],
  ['east', w.climbs.east],
  ['south', w.climbs.south],
  ['west', w.climbs.west],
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
    ...file.surfaces.map((s): [string, string] => [s.id, w.floor(s.id)]),
    ...file.objects.filter((o) => objectRules[o.object]?.stand).map((o): [string, string] => [`${o.id}.top`, w.onTop(`${objectName(o.object)} ${o.id}`)]),
  ];
  const lengths = 'object' in item ? objectRules[item.object]?.lengths : undefined;
  return (
    <section class="card details">
      <h2>
        {title} <small>{item.id}</small>
      </h2>
      {'at' in item && (
        <>
          <Amount name={w.across} value={item.at[0]} set={(v) => set((i) => (i.at = [v, i.at[1]]))} />
          <Amount name={w.down} value={item.at[1]} set={(v) => set((i) => (i.at = [i.at[0], v]))} />
          {lengths && (
            <Amount
              name={w.length}
              value={item.size?.[0] ?? objectRules[item.object]!.size[0]}
              least={lengths[0]}
              set={(v) => set((i) => (i.size = [v, objectRules[i.object]!.size[1]]))}
            />
          )}
          <button type="button" onClick={() => set((i) => (i.turn = (i.turn + 90) % 360))}>
            {w.turn}
          </button>
        </>
      )}
      {'area' in item &&
        w.area.map((name, k) => (
          <Amount
            key={name}
            name={name}
            value={item.area[k]!}
            least={k < 2 ? 0 : 10}
            set={(v) => set((i) => (i.area = i.area.map((old: number, n: number) => (n === k ? v : old))))}
          />
        ))}
      {selected.list === 'surfaces' && 'look' in item && <Choice name={w.look} value={item.look} options={FLOOR_LOOKS} set={(v) => set((i) => (i.look = v))} />}
      {'climb' in item && (
        <>
          <Amount name={w.steps} value={item.steps} step={1} least={1} set={(v) => set((i) => (i.steps = v))} />
          <Choice name={w.climb} value={item.climb} options={CLIMBS} set={(v) => set((i) => (i.climb = v))} />
          <Choice name={w.from} value={item.from} options={places} set={(v) => set((i) => (i.from = v))} />
          <Choice name={w.to} value={item.to} options={places} set={(v) => set((i) => (i.to = v))} />
        </>
      )}
      {'surface' in item && (
        <>
          <Choice name={w.on} value={item.surface} options={places} set={(v) => set((i) => (i.surface = v))} />
          <Amount name={w.most} value={item.max} step={1} least={1} set={(v) => set((i) => (i.max = v))} />
        </>
      )}
      {'path' in item && item.path.length === 2 && (
        <>
          <button type="button" onClick={() => set((i) => (i.path = turned(i.path)))}>
            {w.turn}
          </button>
          {[w.addWay, w.addDoor].map((name) => (
            <button
              type="button"
              key={name}
              onClick={() => {
                let problem: string | null = null;
                change((copy) => (problem = addOpening(copy, selected.id, name === w.addDoor)));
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
          {w.closeAll}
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
  const [file, setFile] = useState<SceneFile>(() => drawnHouse.value ?? changed(allHouses[0]!, (f) => (f.name = w.mine)));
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
      if (!next) return setNote(w.notWhole);
      start(next);
    } catch {
      setNote(words.houseProblems.notAFile());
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
          aria-label={w.name}
          onChange={(e) => change((f) => (f.name = e.currentTarget.value.trim() || w.mine))}
        />
        <button type="button" disabled={undo.length === 0} onClick={() => (show(undo.at(-1)!), setUndo(undo.slice(0, -1)))}>
          {w.undo}
        </button>
        <button type="button" disabled={!selected} onClick={remove}>
          {w.remove}
        </button>
        <select
          aria-label={w.startFrom}
          value=""
          onChange={(e) =>
            start(
              changed(
                allHouses.find((h) => h.id === e.currentTarget.value)!,
                (f) => (f.name = w.changedName(nameOf(allHouses.find((h) => h.id === f.id)!))),
              ),
            )
          }
        >
          <option value="" disabled>
            {w.startFrom}…
          </option>
          {allHouses.map((h) => (
            <option key={h.id} value={h.id}>
              {nameOf(h)}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => field.current?.click()}>
          {w.open}
        </button>
        <button type="button" onClick={save}>
          {w.save}
        </button>
        <input
          ref={field}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => (void load(e.currentTarget.files?.[0]), (e.currentTarget.value = ''))}
        />
        <a href={inSameLanguage('./')}>{w.toGame}</a>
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
              {w.fine}
              {kept === 'kept' ? w.kept(file.name) : kept === 'not yet' && w.notKept}
            </p>
          ) : (
            <>
              <p>{w.notFine}</p>
              <ul>
                {problems.slice(0, 6).map((p) => {
                  const subject = subjectOf(p);
                  return (
                    <li key={p}>
                      {subject && find(file, subject) ? (
                        <button type="button" class="point" onClick={() => setSelected(subject)}>
                          {houseProblem(p)}
                        </button>
                      ) : (
                        houseProblem(p)
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {kept === 'no room' && <p class="problem">{w.noRoom}</p>}
          {note && <p class="problem">{note}</p>}
        </section>
        {selected ? (
          <Details file={file} selected={selected} change={change} note={setNote} />
        ) : (
          <section class="card details">
            <h2>{w.whole}</h2>
            <Amount name={w.width} value={file.size[0]} step={50} least={200} set={(v) => change((f) => (f.size = [v, f.size[1]]))} />
            <Amount name={w.depth} value={file.size[1]} step={50} least={200} set={(v) => change((f) => (f.size = [f.size[0], v]))} />
            <p class="note">{w.hint}</p>
          </section>
        )}
        {file.storeys.length > 1 && (
          <section class="card row">
            {file.storeys.map((s, i) => (
              <button type="button" key={s.id} aria-pressed={s.id === storey} onClick={() => (setStorey(s.id), setSelected(null))}>
                {w.storey(i + 1)}
              </button>
            ))}
          </section>
        )}
        <section class="card">
          <h2>{w.add}</h2>
          <div class="row">
            <button type="button" onClick={() => insert('floor')}>
              {w.lists.surfaces}
            </button>
            <button type="button" onClick={() => insert('wall')}>
              {w.lists.walls}
            </button>
            <button type="button" onClick={() => insert('stairs')}>
              {w.lists.stairs}
            </button>
            <button type="button" onClick={() => insert('zone')}>
              {w.lists.zones}
            </button>
            {allObjects
              .filter((o) => !WITH_WALL.includes(o.rules.id))
              .map((o) => (
                <button type="button" key={o.rules.id} onClick={() => insert({ object: o.rules.id })}>
                  {local(o).name}
                </button>
              ))}
          </div>
        </section>
      </aside>
    </main>
  );
}

translateDocument(words.editorTitle);
ignoreSecondPresses();
render(<Editor />, document.getElementById('app')!);
