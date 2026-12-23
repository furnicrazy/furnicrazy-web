import '@fontsource/huninn/400.css';
import { render } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { SHARED, type Furniture } from 'furnicrazy-core/content';
import { characters, looks } from '../render/looks.ts';
import { modelGeometry } from '../render/model_geometry.ts';
import { canRedo, canUndo, changes, draft, redo, undo } from '../tuning/draft.ts';
import { readNewest } from '../tuning/published.ts';
import '../ui/style.css';
import { Bench, sizeOf, type Look, type Move } from './bench.ts';
import { Compare } from './compare.tsx';
import { MARKS } from './marks.ts';
import { Panel, showsChanges } from './panel.tsx';
import { running } from './results.tsx';
import { changedOf, effects, hasNumbers, isFurniture, model, options, owner, setOptions, SHELF, show, view, VIEWS } from './state.ts';
import { Versions } from './versions.tsx';
import './workshop.css';

const LOOKS: [Look, string][] = [
  ['above', '從上面看'],
  ['game', '遊戲裡的大小'],
  ['side', '從旁邊看'],
];
/** More than this between what is drawn and what collides, in centimetres, is a mistake. */
const ALLOWED_GAP = 5;

/** What can be tried, and whether the object's file has it already. */
function movesOf(id: string): { move: Move; name: string; made: boolean }[] {
  const c = characters[id];
  if (!c) return [];
  const f = c as Partial<Furniture>;
  const walk = { move: 'walk' as const, name: '走路', made: Boolean(c.model.motions?.move) };
  if (!('ready' in c)) return [walk];
  const eyes = Boolean(c.model.sockets?.tell);
  return [
    walk,
    { move: 'jump', name: '跳', made: Boolean(f.jump) },
    { move: 'attack', name: '攻擊', made: Boolean(f.attack) },
    { move: 'skill', name: '特殊攻擊', made: Boolean(f.skill) },
    { move: 'hide', name: '躲回去', made: eyes },
    { move: 'hit', name: '被打到', made: eyes },
    { move: 'fall', name: '摔下來暈倒', made: eyes },
    { move: 'break', name: '被打壞', made: eyes },
  ];
}

/** How far what is drawn and what collides are apart. */
function gapOf(id: string) {
  if (!characters[id]) return 0;
  const { model: shape, size } = looks[id]!;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const [joint, { fill }] of Object.entries(modelGeometry(shape))) {
    fill.computeBoundingBox();
    const pivot = shape.joints?.[joint]?.pivot ?? [0, 0, 0];
    fill.boundingBox!.min.toArray().forEach((v, i) => (low[i] = Math.min(low[i]!, v + pivot[i]!)));
    fill.boundingBox!.max.toArray().forEach((v, i) => (high[i] = Math.max(high[i]!, v + pivot[i]!)));
  }
  return 100 * Math.max(Math.abs(high[0]! - low[0]! - size.width), Math.abs(high[1]! - size.height), Math.abs(high[2]! - low[2]! - size.depth));
}

type Bench_ = { current: Bench | null };

/** The furniture on an empty floor, moved by the rules with the numbers of the draft. */
function Preview({ bench }: { bench: Bench_ }) {
  const holder = useRef<HTMLDivElement>(null);
  const id = model.value;
  const chosen = options.value;
  useEffect(() => {
    // Each object gets a canvas of its own; a used one cannot be drawn on again.
    const canvas = document.createElement('canvas');
    canvas.className = 'stage';
    holder.current!.replaceChildren(canvas);
    bench.current = new Bench(canvas, id, options.peek(), draft.peek());
    bench.current.onAction = (now) => (running.now = now);
    return () => bench.current?.dispose();
  }, [id]);
  useEffect(() => bench.current?.set(chosen), [chosen]);
  useEffect(() => bench.current?.tune(draft.value), [draft.value]);
  // The line on the floor shows how far it really gets.
  const measured = effects.value?.id === id ? effects.value.now : null;
  const reach = chosen.marks.slot ? (measured?.[chosen.marks.slot]?.reach ?? null) : null;
  useEffect(() => {
    if (options.peek().marks.reach !== reach) setOptions({ marks: { ...options.peek().marks, reach } });
  }, [reach]);

  const character = characters[id] as Partial<Furniture> | undefined;
  const moves = movesOf(id);
  const eyes = Boolean(character?.model?.sockets?.tell);
  const Toggle = ({ on, name, flip }: { on: boolean; name: string; flip(): void }) => (
    <button type="button" aria-pressed={on} onClick={flip}>
      {name}
    </button>
  );
  const mark = (part: 'body' | 'sight') => () => setOptions({ marks: { ...chosen.marks, [part]: !chosen.marks[part] } });
  return (
    <section
      class="preview"
      aria-label="預覽"
      onPointerMove={(e) => {
        if (e.buttons !== 1 || !(e.target instanceof HTMLCanvasElement)) return;
        if (chosen.look !== 'side') setOptions({ look: 'side' });
        bench.current?.orbit(e.movementX * 0.01, e.movementY * 0.008);
      }}
    >
      <div ref={holder} class="holder" />
      {owner.value === SHARED && <p class="stand-in">用{character?.name}示範</p>}
      {(chosen.marks.slot || chosen.marks.sight || chosen.marks.body) && isFurniture(id) && (
        <ul class="legend">
          {chosen.marks.slot && character?.[chosen.marks.slot] && (
            <>
              <li style={{ '--dot': MARKS.hurts }}>會受傷</li>
              <li style={{ '--dot': MARKS.moves }}>只會推或吸</li>
              {reach !== null && reach > 0 && <li style={{ '--dot': MARKS.reach }}>真的打得到這裡</li>}
            </>
          )}
          {chosen.marks.sight && <li style={{ '--dot': MARKS.sight }}>看得到的範圍</li>}
          {chosen.marks.body && <li style={{ '--dot': MARKS.body }}>碰撞範圍</li>}
        </ul>
      )}
      <div class="toolbar">
        <div class="strip">
          {moves.map((m) => (
            <button type="button" key={m.move} disabled={!m.made} onClick={() => bench.current?.do(m.move)}>
              {m.name}
              {!m.made && <small>還沒做</small>}
            </button>
          ))}
          {!character && (
            <button type="button" onClick={() => bench.current?.slide()}>
              開／關
            </button>
          )}
        </div>
        <div class="strip">
          {LOOKS.map(([look, name]) => (
            <button type="button" key={look} aria-pressed={chosen.look === look} onClick={() => setOptions({ look })}>
              {name}
            </button>
          ))}
          <Toggle on={chosen.slow} name="慢動作" flip={() => setOptions({ slow: !chosen.slow })} />
          {isFurniture(id) && <Toggle on={showsChanges.value} name="改了就演一次" flip={() => (showsChanges.value = !showsChanges.value)} />}
          {character?.attack && <Toggle on={chosen.decoy} name="前面放假傢俱" flip={() => setOptions({ decoy: !chosen.decoy })} />}
          {isFurniture(id) && <Toggle on={chosen.marks.sight} name="視野" flip={mark('sight')} />}
          {character && <Toggle on={chosen.marks.body} name="碰撞範圍" flip={mark('body')} />}
          {character && <Toggle on={chosen.compare} name="比大小" flip={() => setOptions({ compare: !chosen.compare })} />}
          {eyes && <Toggle on={chosen.awake} name="眼睛" flip={() => setOptions({ awake: !chosen.awake })} />}
        </div>
      </div>
    </section>
  );
}

function About() {
  const id = model.value;
  const character = characters[id] as Partial<Furniture> | undefined;
  const { width, depth, height } = sizeOf(id);
  const gap = gapOf(id);
  const centimetres = (v: number) => Math.round(v * 100);
  const moves = movesOf(id);
  const made = moves.filter((m) => m.made).length;
  return (
    <p class="note">
      寬 {centimetres(width)}、深 {centimetres(depth)}、高 {centimetres(height)} 公分。
      {moves.length > 0 && `動作做好 ${made}／${moves.length}。`}
      {character && 'ready' in character && (character.ready ? '已經放進遊戲。' : '還沒放進遊戲，只有這裡看得到。')}
      {gap > ALLOWED_GAP && <b>外形跟碰撞範圍差了 {Math.round(gap)} 公分，要修。</b>}
    </p>
  );
}

/** Where to try the draft out: as this furniture, and with babies if somebody of theirs is being tuned. */
function tryAddress() {
  const id = owner.value;
  const kind = isFurniture(id) && (characters[id] as Furniture).ready ? id : 'vacuum';
  return `./#/try/${kind}${id !== SHARED && !isFurniture(id) ? '/babies' : ''}`;
}

function Header() {
  const count = changes.value.length;
  return (
    <header>
      <h1>傢俱後台</h1>
      <nav aria-label="檢視">
        {VIEWS.map((v) => (
          <button type="button" key={v.id} aria-pressed={view.value === v.id} onClick={() => (view.value = v.id)}>
            {v.name}
          </button>
        ))}
      </nav>
      <p class={count > 0 ? 'state draft' : 'state'} role="status">
        {count > 0 ? `草稿改了 ${count} 項，別人還沒用到` : '跟正式的數值一樣'}
      </p>
      <div class="row">
        <button type="button" disabled={!canUndo.value} onClick={undo}>
          復原
        </button>
        <button type="button" disabled={!canRedo.value} onClick={redo}>
          重做
        </button>
        <a class="button main" href={tryAddress()}>
          試玩
        </a>
        <a href="./">回遊戲</a>
      </div>
    </header>
  );
}

function Shelf() {
  const chosen = view.value === 'tune' ? owner.value : null;
  return (
    <nav class="shelf" aria-label="要看哪一個">
      {SHELF.map((g) => (
        <section key={g.name}>
          <h2>{g.name}</h2>
          {g.items.map((i) => {
            const count = changedOf(i.id);
            return (
              <button type="button" key={i.id} aria-pressed={i.id === chosen} onClick={() => show(i.id)}>
                {i.name}
                {count > 0 && <em aria-label={`改了 ${count} 項`}>{count}</em>}
              </button>
            );
          })}
        </section>
      ))}
    </nav>
  );
}

function Office() {
  const bench = useRef<Bench | null>(null);
  useEffect(() => {
    void readNewest();
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.code !== 'KeyZ') return;
      // A field that is being typed in has an undo of its own.
      if (e.target instanceof HTMLInputElement && (e.target.dataset.typing || e.target.type === 'search')) return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const tuning = view.value === 'tune';
  return (
    <main class={`office ${view.value}`}>
      <Header />
      <Shelf />
      {tuning && <Preview bench={bench} />}
      {tuning && (
        <aside class="side">
          <h1>{SHELF.flatMap((g) => g.items).find((i) => i.id === owner.value)!.name}</h1>
          {owner.value !== SHARED && <About />}
          {hasNumbers(owner.value) ? <Panel bench={bench} /> : <p class="note">這個東西沒有可以調的數值。</p>}
        </aside>
      )}
      {view.value === 'compare' && <Compare />}
      {view.value === 'versions' && <Versions />}
    </main>
  );
}

render(<Office />, document.getElementById('app')!);
