import { useEffect, useRef } from 'preact/hooks';
import { signal } from '@preact/signals';
import { reachableMover, type Intent, type Mover, type World } from 'furnicrazy-core';
import { keyName } from '../play/keys.ts';
import { Keyboard } from '../play/keyboard.ts';
import type { MatchClient } from '../play/match_client.ts';
import { Player } from '../play/player.ts';
import { takeTouch } from '../play/touch.ts';
import { Chat } from './chat.tsx';
import { KeySettings } from './key_settings.tsx';
import { bindings, focus, isTouch, leave, left, practice, practise } from './store.ts';
import { TouchPad } from './touch_pad.tsx';
import { Volume } from './volume.tsx';

interface Hud {
  alive: boolean;
  health: number;
  state: string;
  /** 0-1 for something that takes time and can be broken off, otherwise null. */
  progress: number | null;
  attack: number;
  /** Null if the furniture has none. */
  skill: number | null;
  door: string | null;
}
const hud = signal<Hud | null>(null);

const doorVerb = (door: Mover) => (door.open >= 1 || (door.open > 0 && !door.opening) ? '關門' : '拉門');

function readHud(client: MatchClient): Hud | null {
  if (!client.ready) return null;
  const { self, rules, hz } = client;
  if (!self)
    return {
      alive: false,
      health: 0,
      state: client.storeys > 1 ? '你被打壞了。移動可以看其他人，跳可以看另一層樓。' : '你被打壞了。移動可以看其他人。',
      progress: null,
      attack: 0,
      skill: null,
      door: null,
    };
  const actor = self.actor!;
  const kind = rules.kinds[self.kind]!;
  const id = actor.action?.id ?? '';
  const waiting = (slot: 'attack' | 'skill') => {
    const action = kind.slots[slot];
    if (!action) return null;
    return (actor.cooldowns[action] ?? 0) / hz / (rules.actions[action]!.cooldown || 1);
  };
  const channel = actor.action && (id === 'hide' || id === 'door.slide') ? rules.actions[id]!.phases[0]! : null;
  let state = '現身中，大家都看得到你的眼睛';
  if (actor.hidden) state = '躲藏中，看起來跟假傢俱一樣';
  else if (id.endsWith('.dizzy')) state = '摔暈了，動不了';
  else if (id === 'hide') state = '正在躲回去，別動';
  else if (id === 'door.slide') state = '正在拉門，還看不到後面';
  const door = channel ? null : reachableMover((client as unknown as { world: World }).world, self);
  return {
    alive: true,
    health: Math.max(0, actor.hp / kind.hp),
    state,
    progress: channel ? actor.action!.ticks / (channel.seconds * hz) : null,
    attack: waiting('attack') ?? 0,
    skill: waiting('skill'),
    door: door && doorVerb(door),
  };
}

const Pip = ({ name, code, waiting }: { name: string; code: string; waiting: number }) => (
  <span class="pip" style={{ '--wait': `${Math.min(1, waiting) * 100}%` }}>
    <kbd>{keyName(code)}</kbd>
    {name}
  </span>
);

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
      <div class="row">
        <button type="button" class="main" onClick={() => (focus.value = 'match')}>
          繼續玩
        </button>
        <button type="button" onClick={leave}>
          離開
        </button>
      </div>
    </aside>
  );
}

/** A keyboard on a tablet works next to the thumbs. */
const merged = (a: Intent, b: Intent): Intent => ({ ...(a.mx || a.my ? a : b), press: a.press ?? b.press });

export function Match({ client }: { client: MatchClient }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const keyboard = new Keyboard(
      () => bindings.value,
      () => focus.value === 'match',
    );
    let ticks = 0;
    const player = new Player(canvas.current!, client, {
      intent: () => (isTouch.value ? merged(keyboard.take(), takeTouch()) : keyboard.take()),
      beforeTick: () => practice.value?.tick(),
      afterTick() {
        if (++ticks % 3 === 0) hud.value = readHud(client);
      },
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focus.value !== 'chat') focus.value = focus.value === 'menu' ? 'match' : 'menu';
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
      player.dispose();
      keyboard.dispose();
      hud.value = null;
    };
  }, [client]);
  const h = hud.value;
  const b = bindings.value;
  return (
    <main class={isTouch.value ? 'match touch' : 'match'}>
      <canvas ref={canvas} class="stage" />
      {!h && <p class="hint-bubble">正在走進房子…</p>}
      {left.value !== null && <p class="left">剩下 {left.value} 個玩家</p>}
      {h?.progress != null && <div class="ring" style={{ '--done': `${h.progress * 100}%` }} />}
      {h?.door && !isTouch.value && (
        <p class="hint-bubble">
          按 {keyName(b.use)} {h.door}
        </p>
      )}
      {h && (
        <section class="card status">
          <p>{h.state}</p>
          {h.alive && (
            <>
              <div class="health" role="meter" aria-label="血量" aria-valuenow={Math.round(h.health * 100)}>
                <div style={{ width: `${h.health * 100}%` }} />
              </div>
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
          {!h.alive && practice.value && (
            <button type="button" class="main" onClick={practise}>
              再練習一次
            </button>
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
