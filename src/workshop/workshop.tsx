import '@fontsource/huninn/400.css';
import { render } from 'preact';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { signal } from '@preact/signals';
import { allFurniture, DOG, folk, SHARED, type Furniture } from 'furnicrazy-core/content';
import { account, signOut } from '../account/account.ts';
import { Gate } from '../account/gate.tsx';
import { forgetChoice } from '../account/google.ts';
import { characters } from '../render/looks.ts';
import { thumbnails } from '../render/thumbnails.ts';
import { canRedo, canUndo, changes, isKept, mistakes, redo, undo } from '../tuning/draft.ts';
import { catchUp } from '../tuning/history.ts';
import { inWords } from '../tuning/problems.ts';
import { publishedProblem, readNewest } from '../tuning/published.ts';
import { ignoreSecondPresses } from '../ui/second_press.ts';
import '../ui/style.css';
import { inSameLanguage } from '../words/language.ts';
import { Bench, sizeOf, type Look, type Move } from './bench.ts';
import { Compare } from './compare.tsx';
import { ALLOWED_GAP, gapOf } from './gap.ts';
import { MARKS } from './marks.ts';
import { Panel, showsChanges } from './panel.tsx';
import { Results, running } from './results.tsx';
import {
  aspect,
  changedOf,
  choose,
  chosen,
  hasNumbers,
  isFurniture,
  lookBack,
  model,
  open,
  options,
  owner,
  SHELF,
  show,
  shownNumbers,
  showsPublished,
  view,
  VIEWS,
} from './state.ts';
import { Versions } from './versions.tsx';
import './workshop.css';

const LOOKS: [Look, string][] = [
  ['above', '從上面看'],
  ['game', '遊戲裡的大小'],
  ['side', '從旁邊看'],
];
/** What somebody of the house can be asked to do, by the names of the motions. */
const ACTS: [as: string, name: string, walks?: true][] = [
  ['sit', '坐著'],
  ['cry', '哭'],
  ['notice', '發現'],
  ['chase', '追', true],
  ['strike', '打下去'],
  ['bite', '咬'],
  ['gloat', '得意'],
  ['happy', '開心'],
  ['puzzled', '找不到'],
  ['soothe', '安撫'],
];
/** What can be tried, and whether the object's file has it already. */
function movesOf(id: string): { move: Move; name: string; made: boolean }[] {
  const c = characters[id];
  if (!c) return [];
  const f = c as Partial<Furniture>;
  const walk = { move: 'walk' as const, name: '走路', made: Boolean(c.model.motions?.move) };
  if (!('ready' in c))
    return [walk, ...ACTS.filter(([as]) => c.model.motions?.[as]).map(([as, name, walks]) => ({ move: { as, walks: walks === true }, name, made: true }))];
  const eyes = Boolean(c.model.sockets?.tell);
  return [
    walk,
    { move: 'jump', name: '跳', made: true },
    { move: 'attack', name: '攻擊', made: Boolean(f.attack) },
    { move: 'skill', name: '特殊攻擊', made: Boolean(f.skill) },
    { move: 'hide', name: '躲回去', made: eyes },
    { move: 'hit', name: '被打到', made: eyes },
    { move: 'fall', name: '摔下來暈倒', made: eyes },
    { move: 'break', name: '被打壞', made: eyes },
  ];
}

/** What the results are about after something was tried. */
const ABOUT: Partial<Record<Extract<Move, string>, string>> = {
  walk: '移動',
  jump: '跳',
  attack: '攻擊',
  skill: '特殊攻擊',
  hide: '躲藏和拉門',
  hit: '身體',
  fall: '摔下來',
};

type Bench_ = { current: Bench | null };

/** The furniture on an empty floor, moved by the rules with the numbers of the draft. */
function Preview({ bench }: { bench: Bench_ }) {
  const holder = useRef<HTMLDivElement>(null);
  const id = model.value;
  const picture = options.value;
  const { look, slow, compare, decoy, awake, body, sight } = chosen.value;
  useEffect(() => {
    // Each object gets a canvas of its own; a used one cannot be drawn on again.
    const canvas = document.createElement('canvas');
    canvas.className = 'stage';
    holder.current!.replaceChildren(canvas);
    bench.current = new Bench(canvas, id, options.peek(), shownNumbers.peek());
    bench.current.onAction = (now) => (running.now = now);
    return () => bench.current?.dispose();
  }, [id]);
  useEffect(() => bench.current?.set(picture), [picture]);
  useEffect(() => bench.current?.tune(shownNumbers.value), [shownNumbers.value]);
  const play = (move: Move) => {
    // Trying something also shows what it covers and comes to.
    if (typeof move === 'string') aspect.value = ABOUT[move] ?? aspect.value;
    setTimeout(() => bench.current?.do(move), 0);
  };

  const character = characters[id] as Partial<Furniture> | undefined;
  const moves = movesOf(id);
  const eyes = Boolean(character?.model?.sockets?.tell);
  const Toggle = ({ on, name, flip }: { on: boolean; name: string; flip(): void }) => (
    <button type="button" aria-pressed={on} onClick={flip}>
      {name}
    </button>
  );
  const { slot, reach } = picture.marks;
  const phases = (slot && character?.[slot]?.phases) || [];
  const attacks = phases.some((p) => [...(p.enter ?? []), ...(p.each ?? [])].some((ref) => ref.use.startsWith('attack.')));
  const breeds = folk.find((one) => one.id === owner.value)?.kinds ?? [];
  return (
    <section
      class="preview"
      aria-label="預覽"
      onPointerMove={(e) => {
        if (e.buttons !== 1 || !(e.target instanceof HTMLCanvasElement)) return;
        if (look !== 'side') choose({ look: 'side' });
        bench.current?.orbit(e.movementX * 0.01, e.movementY * 0.008);
      }}
    >
      <div ref={holder} class="holder" />
      {(showsPublished.value || owner.value === SHARED) && <p class="stand-in">{showsPublished.value ? '現在看的是正式的數值' : `用${character?.name}示範`}</p>}
      {(attacks || sight || body) && isFurniture(id) && (
        <ul class="legend">
          {attacks && (
            <>
              <li style={{ '--dot': MARKS.hurts }}>會受傷</li>
              <li style={{ '--dot': MARKS.moves }}>只會推或吸</li>
              {reach !== null && reach > 0 && <li style={{ '--dot': MARKS.reach }}>真的打得到這裡</li>}
            </>
          )}
          {sight && <li style={{ '--dot': MARKS.sight }}>看得到的範圍</li>}
          {body && <li style={{ '--dot': MARKS.body }}>碰撞範圍</li>}
        </ul>
      )}
      <div class="looks">
        {LOOKS.map(([way, name]) => (
          <button type="button" key={way} aria-pressed={look === way} onClick={() => choose({ look: way })}>
            {name}
          </button>
        ))}
      </div>
      {isFurniture(id) && <Results />}
      <div class="toolbar">
        {breeds.length > 1 && (
          <div class="strip">
            {breeds.map((breed) => (
              <button type="button" key={breed} aria-pressed={breed === id} onClick={() => (model.value = breed)}>
                {characters[breed]!.name}
              </button>
            ))}
          </div>
        )}
        <div class="strip">
          {moves.map((m) => (
            <button type="button" key={m.name} disabled={!m.made} onClick={() => play(m.move)}>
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
          <Toggle on={slow} name="慢動作" flip={() => choose({ slow: !slow })} />
          {hasNumbers(owner.value) && (
            <button type="button" aria-pressed={showsPublished.value} disabled={changes.value.length === 0} onClick={() => lookBack(!showsPublished.value)}>
              看正式的
            </button>
          )}
          {isFurniture(id) && <Toggle on={showsChanges.value} name="改了就演一次" flip={() => (showsChanges.value = !showsChanges.value)} />}
          {character?.attack && <Toggle on={decoy} name="前面放真傢俱" flip={() => choose({ decoy: !decoy })} />}
          {isFurniture(id) && <Toggle on={sight} name="視野" flip={() => choose({ sight: !sight })} />}
          {character && <Toggle on={body} name="碰撞範圍" flip={() => choose({ body: !body })} />}
          {character && <Toggle on={compare} name="比大小" flip={() => choose({ compare: !compare })} />}
          {eyes && <Toggle on={awake} name="眼睛" flip={() => choose({ awake: !awake })} />}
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
  return (
    <p class="note">
      寬 {centimetres(width)}、深 {centimetres(depth)}、高 {centimetres(height)} 公分。
      {character?.ready === false && '還沒放進遊戲，只有這裡看得到。'}
      {gap > ALLOWED_GAP && <b>外形跟碰撞範圍差了 {Math.round(gap)} 公分，要修。</b>}
    </p>
  );
}

/** Where to try the draft out: as this furniture, together with whoever is being tuned, and the way back here. */
function tryAddress() {
  const id = owner.value;
  const kind = isFurniture(id) ? id : isFurniture(model.value) ? model.value : 'vacuum';
  return inSameLanguage(`./#/try/${kind}/${id === DOG ? 'pets' : folk.some((one) => one.id === id) ? 'babies' : 'classic'}/${id}`);
}

function Header() {
  const count = changes.value.length;
  return (
    <header>
      <h1>傢俱後台</h1>
      <nav aria-label="檢視">
        {VIEWS.map((v) => (
          <button type="button" key={v.id} aria-pressed={view.value === v.id} onClick={() => open(v.id)}>
            {v.name}
          </button>
        ))}
      </nav>
      {count > 0 ? (
        <button type="button" class="state draft" onClick={() => open('versions')}>
          草稿改了 {count} 項，別人還沒用到
        </button>
      ) : (
        <p class="state">跟正式的數值一樣</p>
      )}
      <a class="back" href={inSameLanguage('./')}>
        回遊戲
      </a>
      {account.value && (
        <button
          type="button"
          class="quiet out"
          title={account.value.email}
          onClick={() => {
            forgetChoice();
            signOut();
          }}
        >
          登出
        </button>
      )}
      <div class="actions">
        <button type="button" disabled={!canUndo.value} onClick={undo}>
          復原
        </button>
        <button type="button" disabled={!canRedo.value} onClick={redo}>
          重做
        </button>
        {isKept.value && mistakes.value.length === 0 ? (
          <a class="button main" href={tryAddress()}>
            試玩
          </a>
        ) : (
          <button type="button" disabled>
            試玩
          </button>
        )}
      </div>
    </header>
  );
}

/** What the owner has to know wherever they are. */
function Notices() {
  const problem = publishedProblem.value;
  // Those of what is being tuned stand right beside the number.
  const elsewhere = mistakes.value.filter((i) => view.value !== 'tune' || !i.startsWith(`${owner.value}.`));
  return (
    <div class="notices" role="status">
      {!isKept.value && <p>這個瀏覽器存不下草稿，離開這一頁就會不見，所以現在不能試玩。請先到「版本與發布」存成檔案。</p>}
      {elsewhere.length > 0 && <p>改好之前不能試玩，也不能發布：{elsewhere.slice(0, 3).map(inWords).join('')}</p>}
      {problem === null && <p>現在讀不到正式的數值，先跟上次讀到的比。</p>}
      {problem !== null && problem.length > 0 && (
        <p>GitHub 上的數值檔有錯，遊戲還在用上一份。到「版本與發布」重新發布一次就會好。（{[...new Set(problem.map(inWords))].slice(0, 3).join('')}）</p>
      )}
    </div>
  );
}

/** Groups without any number to tune are only there to be looked at, and stay folded until somebody wants to. */
const unfolded = signal(!hasNumbers(owner.peek()));
function Shelf() {
  const chosen = view.value === 'tune' ? owner.value : null;
  const pictures = useMemo(() => thumbnails(allFurniture.map((f) => f.id)), []);
  return (
    <nav class="shelf" aria-label="要看哪一個">
      {SHELF.map((g) => {
        const folds = !g.items.some((i) => hasNumbers(i.id));
        const open = !folds || unfolded.value;
        return (
          <section key={g.name}>
            <h2>
              {folds ? (
                <button type="button" class="quiet" aria-expanded={open} onClick={() => (unfolded.value = !open)}>
                  {g.name}（{g.items.length}）
                </button>
              ) : (
                g.name
              )}
            </h2>
            {open &&
              g.items.map((i) => {
                const count = changedOf(i.id);
                return (
                  <button type="button" key={i.id} aria-pressed={i.id === chosen} onClick={() => show(i.id)}>
                    {pictures[i.id] && <img src={pictures[i.id]} alt="" width="36" height="36" />}
                    <span>{i.name}</span>
                    {count > 0 && <em aria-label={`改了 ${count} 項`}>{count}</em>}
                  </button>
                );
              })}
          </section>
        );
      })}
    </nav>
  );
}

function Office() {
  const bench = useRef<Bench | null>(null);
  useEffect(() => {
    void readNewest().then(() => {
      // With a mistake in the newest file, the game uses the one before it.
      if (publishedProblem.peek()?.length) return catchUp().catch(() => {});
    });
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.code !== 'KeyZ') return;
      // Fields have an undo of their own, except those of a number in which nothing has been typed yet.
      if (e.target instanceof HTMLInputElement && e.target.type !== 'range' && e.target.dataset.undo !== 'draft') return;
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
      <Notices />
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

ignoreSecondPresses();
render(
  <Gate>
    <Office />
  </Gate>,
  document.getElementById('app')!,
);
