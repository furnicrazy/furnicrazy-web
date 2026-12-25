import { useEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { reachableMover, type Intent, type Mover, type World } from 'furnicrazy-core';
import { keyName } from '../play/keys.ts';
import { Keyboard } from '../play/keyboard.ts';
import type { MatchClient } from '../play/match_client.ts';
import { Player } from '../play/player.ts';
import { cannotDraw, drawing } from '../render/cannot_draw.ts';
import { FullScreen } from './full_screen.tsx';
import { NoPicture } from './no_picture.tsx';
import { takeTouch } from '../play/touch.ts';
import { Chat } from './chat.tsx';
import { KeySettings } from './key_settings.tsx';
import { bindings, focus, isTouch, leave, left, practice, practise, trying } from './store.ts';
import { TouchPad } from './touch_pad.tsx';
import { Volume } from './volume.tsx';
import { takeTouches } from './zoom.ts';

interface Hud {
  alive: boolean;
  /** Broken, but coming back. */
  repairing: boolean;
  state: string;
  /** 0-1 for something that takes time and can be broken off, otherwise null. */
  progress: number | null;
  attack: number;
  /** Null if the furniture has none. */
  skill: number | null;
  door: string | null;
  /** How far the door that is being pulled is open. */
  pulling: number | null;
  /** Seconds until the match is over, or null without a limit. */
  secondsLeft: number | null;
  points: number;
}
const hud = signal<Hud | null>(null);

/** What somebody small has to know when there is something above. */
const COVERED = { whole: '完全蓋住了，沒人看得到', part: '有一部分露在外面', none: '' };

const doorVerb = (door: Mover) => (door.open >= 1 || (door.open > 0 && !door.opening) ? '關門' : '開門');

function readHud(client: MatchClient): Hud | null {
  if (!client.ready) return null;
  const { self, rules, hz } = client;
  const { back, safe } = client;
  if (!self)
    return {
      alive: false,
      repairing: back !== null,
      state:
        back !== null
          ? `維修中，${Math.ceil(back)} 秒後在別的地方復活`
          : client.storeys > 1
            ? '你被打壞了。移動可以看其他人，跳可以看另一層樓。'
            : '你被打壞了。移動可以看其他人。',
      progress: null,
      attack: 0,
      skill: null,
      door: null,
      pulling: null,
      secondsLeft: client.secondsLeft,
      points: client.points,
    };
  const actor = self.actor!;
  const kind = rules.kinds[self.kind]!;
  const id = actor.action?.id ?? '';
  const waiting = (slot: 'attack' | 'skill') => {
    const action = kind.slots[slot];
    if (!action) return null;
    return (actor.cooldowns[action] ?? 0) / hz / (rules.actions[action]!.cooldown || 1);
  };
  const channel = actor.action && id.endsWith('.hide') ? rules.actions[id]!.phases[0]! : null;
  const phase = actor.action && rules.actions[id]!.phases[actor.action.phase]!;
  const diving = phase?.under ? 1 - actor.action!.ticks / (phase.seconds * hz) : null;
  const { cover } = client;
  let state = '現身中，大家都看得到你的眼睛';
  if (actor.hidden) state = cover === 'none' ? '躲藏中，看起來跟假傢俱一樣' : `躲在底下，${COVERED[cover]}`;
  else if (id.endsWith('.dizzy')) state = '暈倒了，動不了';
  else if (id.endsWith('.hide')) state = '正在躲回去，別動';
  else if (id === 'door.slide') state = '正在拉門，放開才看得到後面';
  else if (diving !== null) state = cover === 'none' ? '可以鑽到別的傢俱底下，時間到就躲在那裡' : `在底下，${COVERED[cover]}`;
  else if (cover !== 'none') state = `在底下，眼睛還開著，${COVERED[cover]}`;
  if (safe > 0 && actor.hidden) state = `躲好了，再閃 ${Math.ceil(safe)} 秒就跟假傢俱一樣`;
  else if (safe > 0 && !actor.action) state = `修好了！${Math.ceil(safe)} 秒內打不壞，可以走動、躲和拉門，還不能攻擊`;
  const { world } = client as unknown as { world: World };
  const door = channel ? null : reachableMover(world, self);
  const pulling = id === 'door.slide' ? (door?.open ?? null) : null;
  return {
    alive: true,
    repairing: false,
    state,
    progress: channel ? actor.action!.ticks / (channel.seconds * hz) : diving,
    attack: safe > 0 ? 1 : (waiting('attack') ?? 0),
    skill: safe > 0 && kind.slots.skill ? 1 : waiting('skill'),
    door: door && doorVerb(door),
    pulling,
    secondsLeft: client.secondsLeft,
    points: client.points,
  };
}

const Pip = ({ name, code, waiting }: { name: string; code: string; waiting: number }) => (
  <span class="pip" style={{ '--wait': `${Math.min(1, waiting) * 100}%` }}>
    <kbd>{keyName(code)}</kbd>
    {name}
  </span>
);

/** Leaving breaks the furniture, so while it stands the button asks once more. */
function LeaveButton() {
  const [sure, setSure] = useState(false);
  const costly = (hud.value?.alive || hud.value?.repairing) && !practice.value;
  return (
    <button type="button" onClick={() => (costly && !sure ? setSure(true) : leave())}>
      {sure ? '傢俱會壞掉，真的離開' : trying.value ? '回後台' : '離開'}
    </button>
  );
}

const portrait = matchMedia('(orientation: portrait)');
/** Asks for a phone to be turned; it can be played upright all the same. */
function TurnHint() {
  const [upright, setUpright] = useState(portrait.matches);
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const look = () => setUpright(portrait.matches);
    portrait.addEventListener('change', look);
    return () => portrait.removeEventListener('change', look);
  }, []);
  if (!isTouch.value || !upright || fine) return null;
  return (
    <section class="turn-hint card" role="status">
      <p>把手機轉成橫的，看得比較清楚。</p>
      <button type="button" onClick={() => setFine(true)}>
        直的也可以
      </button>
    </section>
  );
}

/** From here on the clock stands out. */
const HURRY_SECONDS = 10;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function Menu() {
  if (focus.value !== 'menu') {
    return (
      <button type="button" class="menu-button" onClick={() => (focus.value = 'menu')}>
        選單
      </button>
    );
  }
  return (
    <aside class="card menu">
      <h2>{isTouch.value ? '聲音' : '按鍵和聲音'}</h2>
      {!isTouch.value && <KeySettings />}
      <Volume />
      <FullScreen />
      <div class="row">
        <button type="button" class="main" onClick={() => (focus.value = 'match')}>
          留在房間
        </button>
        <LeaveButton />
      </div>
    </aside>
  );
}

/** A keyboard on a tablet works next to the thumbs. */
const merged = (a: Intent, b: Intent): Intent => ({ ...(a.mx || a.my ? a : b), press: a.press ?? b.press, use: a.use || b.use });

export function Match({ client }: { client: MatchClient }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const keyboard = new Keyboard(
      () => bindings.value,
      () => focus.value === 'match',
    );
    let ticks = 0;
    const player = drawing(
      () =>
        new Player(canvas.current!, client, {
          intent: () => (isTouch.value ? merged(keyboard.take(), takeTouch()) : keyboard.take()),
          beforeTick: () => practice.value?.tick(),
          afterTick() {
            if (++ticks % 3 === 0) hud.value = readHud(client);
          },
        }),
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focus.value !== 'chat') focus.value = focus.value === 'menu' ? 'match' : 'menu';
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
      player?.dispose();
      keyboard.dispose();
      hud.value = null;
    };
  }, [client]);
  const h = hud.value;
  const b = bindings.value;
  const ring = h?.progress ?? h?.pulling ?? null;
  return (
    <main class={isTouch.value ? 'match touch' : 'match'} onTouchStart={takeTouches}>
      <canvas ref={canvas} class="stage" />
      {!h && !cannotDraw.value && <p class="hint-bubble">正在走進房子…</p>}
      {cannotDraw.value && (
        <section class="card menu">
          <NoPicture />
          <LeaveButton />
        </section>
      )}
      {trying.value && <p class="trying">試玩你調的數值</p>}
      <TurnHint />
      {(left.value !== null || h?.secondsLeft != null) && (
        <p class={h?.secondsLeft != null && h.secondsLeft <= HURRY_SECONDS ? 'left hurry' : 'left'}>
          {h?.secondsLeft != null && <time>{clock(h.secondsLeft)}</time>}
          {h && <b>{h.points} 分</b>}
          {left.value !== null && !client.rules.mode.repair && <span>剩下 {left.value} 個玩家</span>}
        </p>
      )}
      {h && ring !== null && <div class="ring" style={{ '--done': `${ring * 100}%` }} />}
      {h?.secondsLeft === 0 && <p class="hint-bubble">時間到，正在算分…</p>}
      {h?.door && h.secondsLeft !== 0 && !isTouch.value && (
        <p class="hint-bubble">
          按住 {keyName(b.use)} {h.door}，放開就停{h.pulling !== null && '，方向鍵可以換方向'}
        </p>
      )}
      {h && (
        <section class="card status">
          <p>{h.state}</p>
          {h.alive && (
            <>
              {!isTouch.value && (
                <div class="pips">
                  <Pip name="攻擊" code={b.attack} waiting={h.attack} />
                  {h.skill !== null && <Pip name="特殊攻擊" code={b.skill} waiting={h.skill} />}
                  <Pip name="跳" code={b.jump} waiting={0} />
                  <Pip name="躲" code={b.hide} waiting={0} />
                </div>
              )}
            </>
          )}
          {!h.alive && !h.repairing && practice.value && (
            <div class="row">
              <button type="button" class="main" onClick={practise}>
                再來一次
              </button>
              {trying.value && (
                <button type="button" onClick={leave}>
                  回後台
                </button>
              )}
            </div>
          )}
        </section>
      )}
      {h &&
        isTouch.value &&
        focus.value === 'match' &&
        (h.alive ? <TouchPad attack={h.attack} skill={h.skill} door={h.door} /> : <TouchPad attack={0} skill={null} door={null} />)}
      <Chat inMatch canTalk={!practice.value} />
      <Menu />
    </main>
  );
}
