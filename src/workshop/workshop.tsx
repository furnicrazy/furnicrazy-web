import '@fontsource/huninn/400.css';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { allFurniture, allNpcs, allObjects, type Furniture } from 'furnicrazy-core/content';
import { characters, looks } from '../render/looks.ts';
import { modelGeometry } from '../render/model_geometry.ts';
import '../ui/style.css';
import { Bench, sizeOf, type Look, type Move, type Options } from './bench.ts';
import './workshop.css';

const GROUPS = [
  { name: '傢俱', items: allFurniture.map((f) => ({ id: f.id, name: f.name })) },
  { name: '人物', items: allNpcs.map((n) => ({ id: n.id, name: n.name })) },
  { name: '房子的東西', items: allObjects.map((o) => ({ id: o.rules.id, name: o.name })) },
];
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

function gapOf(id: string) {
  if (!characters[id]) return 0;
  const { model, size } = looks[id]!;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const [joint, { fill }] of Object.entries(modelGeometry(model))) {
    fill.computeBoundingBox();
    const pivot = model.joints?.[joint]?.pivot ?? [0, 0, 0];
    fill.boundingBox!.min.toArray().forEach((v, i) => (low[i] = Math.min(low[i]!, v + pivot[i]!)));
    fill.boundingBox!.max.toArray().forEach((v, i) => (high[i] = Math.max(high[i]!, v + pivot[i]!)));
  }
  return 100 * Math.max(Math.abs(high[0]! - low[0]! - size.width), Math.abs(high[1]! - size.height), Math.abs(high[2]! - low[2]! - size.depth));
}

const usual: Options = { look: 'above', slow: false, reach: false, compare: false, decoy: false, awake: true };
const chosenAtStart = () => {
  const id = location.hash.slice(1);
  return GROUPS.some((g) => g.items.some((i) => i.id === id)) ? id : 'vacuum';
};

function Workshop() {
  const [id, setId] = useState(chosenAtStart);
  const [options, setOptions] = useState(usual);
  const holder = useRef<HTMLDivElement>(null);
  const bench = useRef<Bench | null>(null);
  useEffect(() => {
    // Each object gets a canvas of its own; a used one cannot be drawn on again.
    const canvas = document.createElement('canvas');
    canvas.className = 'stage';
    holder.current!.replaceChildren(canvas);
    bench.current = new Bench(canvas, id, options);
    history.replaceState(null, '', `#${id}`);
    return () => bench.current?.dispose();
  }, [id]);
  const change = (part: Partial<Options>) => {
    const next = { ...options, ...part };
    setOptions(next);
    bench.current?.set(next);
  };
  const Toggle = ({ of, name }: { of: 'slow' | 'reach' | 'compare' | 'decoy' | 'awake'; name: string }) => (
    <button type="button" aria-pressed={options[of]} onClick={() => change({ [of]: !options[of] })}>
      {name}
    </button>
  );

  const character = characters[id] as Partial<Furniture> | undefined;
  const fixed = allObjects.find((o) => o.rules.id === id);
  const { width, depth, height } = sizeOf(id);
  const gap = gapOf(id);
  const moves = movesOf(id);
  const eyes = Boolean(character?.model?.sockets?.tell);
  const made = moves.filter((m) => m.made).length;
  const centimetres = (v: number) => Math.round(v * 100);
  return (
    <main
      class="workshop"
      onPointerMove={(e) => {
        if (e.buttons !== 1 || !(e.target instanceof HTMLCanvasElement)) return;
        if (options.look !== 'side') change({ look: 'side' });
        bench.current?.orbit(e.movementX * 0.01, e.movementY * 0.008);
      }}
    >
      <div ref={holder} />
      <nav class="card shelf">
        {GROUPS.map((g) => (
          <section key={g.name}>
            <h2>{g.name}</h2>
            {g.items.map((i) => (
              <button type="button" key={i.id} aria-pressed={i.id === id} onClick={() => setId(i.id)}>
                {i.name}
              </button>
            ))}
          </section>
        ))}
      </nav>
      <aside class="card details">
        <h1>{character?.name ?? fixed!.name}</h1>
        <p>
          寬 {centimetres(width)}、深 {centimetres(depth)}、高 {centimetres(height)} 公分
        </p>
        {gap > ALLOWED_GAP && <p class="problem">外形跟碰撞範圍差了 {Math.round(gap)} 公分，要修</p>}
        {character && <p class="note">{character.ready ? '已經放進遊戲' : '還沒放進遊戲，只有這裡看得到'}</p>}
        <h2>外形</h2>
        <div class="row">
          {LOOKS.map(([look, name]) => (
            <button type="button" key={look} aria-pressed={options.look === look} onClick={() => change({ look })}>
              {name}
            </button>
          ))}
        </div>
        {options.look === 'side' && <p class="note">拖曳畫面可以轉</p>}
        {options.look === 'game' && character && <p class="note">中間是自己，另外兩個是離遠一點的樣子</p>}
        <div class="row">
          {eyes && <Toggle of="awake" name="現身的眼睛" />}
          <Toggle of="reach" name={character?.attack ? '碰撞和攻擊範圍' : '碰撞範圍'} />
          {character && <Toggle of="compare" name="旁邊放東西比大小" />}
          {character?.attack && <Toggle of="decoy" name="前面放一個假傢俱" />}
          <Toggle of="slow" name="慢動作" />
        </div>
        <h2>動作{moves.length > 0 && `　做好 ${made}／${moves.length}`}</h2>
        <div class="row">
          {moves.map((m) => (
            <button type="button" key={m.move} disabled={!m.made} onClick={() => bench.current?.do(m.move)}>
              {m.name}
              {!m.made && <small>還沒做</small>}
            </button>
          ))}
          {fixed?.rules.slides && (
            <button type="button" onClick={() => bench.current?.slide()}>
              開／關
            </button>
          )}
          {!character && !fixed?.rules.slides && <p class="note">這個東西沒有動作</p>}
        </div>
        <a href="./">回遊戲</a>
      </aside>
    </main>
  );
}

render(<Workshop />, document.getElementById('app')!);
