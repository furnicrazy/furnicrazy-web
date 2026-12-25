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
import { words } from '../words/index.ts';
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

const w = words.match;

const doorVerb = (door: Mover) => (door.open >= 1 || (door.open > 0 && !door.opening) ? w.closeDoor : w.openDoor);

function readHud(client: MatchClient): Hud | null {
  if (!client.ready) return null;
  const { self, rules, hz } = client;
  const { back, safe } = client;
  if (!self)
    return {
      alive: false,
      repairing: back !== null,
      state: back !== null ? w.repairing(Math.ceil(back)) : client.storeys > 1 ? w.outStoreys : w.out,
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
  let state = w.seen;
  if (actor.hidden) state = cover === 'none' ? w.hidden : w.hiddenBeneath(cover);
  else if (id.endsWith('.dizzy')) state = w.dizzy;
  else if (id.endsWith('.hide')) state = w.hiding;
  else if (id === 'door.slide') state = w.pulling;
  else if (diving !== null) state = cover === 'none' ? w.diving : w.divingBeneath(cover);
  else if (cover !== 'none') state = w.beneath(cover);
  if (safe > 0 && actor.hidden) state = w.safeHidden(Math.ceil(safe));
  else if (safe > 0 && !actor.action) state = w.safe(Math.ceil(safe));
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
      {sure ? w.leaveSure : trying.value ? words.toWorkshop : words.leave}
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
      <p>{w.turnPhone}</p>
      <button type="button" onClick={() => setFine(true)}>
        {w.uprightIsFine}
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
        {w.menu}
      </button>
    );
  }
  return (
    <aside class="card menu">
      <h2>{isTouch.value ? words.sound : words.keysAndSound}</h2>
      {!isTouch.value && <KeySettings />}
      <Volume />
      <FullScreen />
      <div class="row">
        <button type="button" class="main" onClick={() => (focus.value = 'match')}>
          {w.stay}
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
      {!h && !cannotDraw.value && <p class="hint-bubble">{w.entering}</p>}
      {cannotDraw.value && (
        <section class="card menu">
          <NoPicture />
          <LeaveButton />
        </section>
      )}
      {trying.value && <p class="trying">{w.trying}</p>}
      <TurnHint />
      {(left.value !== null || h?.secondsLeft != null) && (
        <p class={h?.secondsLeft != null && h.secondsLeft <= HURRY_SECONDS ? 'left hurry' : 'left'}>
          {h?.secondsLeft != null && <time>{clock(h.secondsLeft)}</time>}
          {h && <b>{words.points(h.points)}</b>}
          {left.value !== null && !client.rules.mode.repair && <span>{w.left(left.value)}</span>}
        </p>
      )}
      {h && ring !== null && <div class="ring" style={{ '--done': `${ring * 100}%` }} />}
      {h?.secondsLeft === 0 && <p class="hint-bubble">{w.timeUp}</p>}
      {h?.door && h.secondsLeft !== 0 && !isTouch.value && <p class="hint-bubble">{w.holdDoor(keyName(b.use), h.door, h.pulling !== null)}</p>}
      {h && (
        <section class="card status">
          <p>{h.state}</p>
          {h.alive && (
            <>
              {!isTouch.value && (
                <div class="pips">
                  <Pip name={words.attack} code={b.attack} waiting={h.attack} />
                  {h.skill !== null && <Pip name={words.skill} code={b.skill} waiting={h.skill} />}
                  <Pip name={w.jump} code={b.jump} waiting={0} />
                  <Pip name={w.hide} code={b.hide} waiting={0} />
                </div>
              )}
            </>
          )}
          {!h.alive && !h.repairing && practice.value && (
            <div class="row">
              <button type="button" class="main" onClick={practise}>
                {w.again}
              </button>
              {trying.value && (
                <button type="button" onClick={leave}>
                  {words.toWorkshop}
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
