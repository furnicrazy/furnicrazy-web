import type { Body } from 'furnicrazy-core';
import type { Snapshot, WireBody } from 'furnicrazy-core/protocol';
import { SOUNDS, type SoundName } from '../audio/sounds.ts';
import { characters, motionOf } from '../render/looks.ts';

export interface Noise {
  name: SoundName;
  x: number;
  y: number;
}
const OF_ACTION: Record<string, SoundName> = { attack: 'attack', skill: 'skill', jump: 'jump', dizzy: 'dizzy' };
const soundOf = (action: string | undefined) => (action ? OF_ACTION[action.split('.').at(-1)!] : undefined);

/** People that come into sight are heard only if they have just begun with something, seconds. */
const FRESH = 0.4;
/** What somebody of the house makes itself heard with while it does something, and after how many seconds again. */
function voiceOf({ kind, alive }: WireBody): { sound: SoundName; every: number | undefined } | null {
  const { sound, every } = motionOf(kind, alive?.action?.id.split('.').at(-1)) ?? {};
  return sound && sound in SOUNDS ? { sound: sound as SoundName, every } : null;
}
/** Somebody who is heard over and over: since which tick, and how often so far. */
interface Voice {
  sound: SoundName;
  every: number;
  from: number;
  times: number;
  at: { x: number; y: number };
}

/** Finds out what can be heard from how things changed. Only what the player was told about makes a noise. */
export class Ears {
  private heard: Noise[] = [];
  private own: { action: string | undefined; hidden: boolean; hp: number } | null = null;
  private debris: number | null = null;
  private doors = new Map<string, { open: number; moving: boolean }>();
  private readonly voices = new Map<number, Voice>();
  private readonly hz: number;
  private readonly doorPlace: (id: string) => { x: number; y: number };

  constructor(hz: number, doorPlace: (id: string) => { x: number; y: number }) {
    this.hz = hz;
    this.doorPlace = doorPlace;
  }

  private add(name: SoundName | undefined, { x, y }: { x: number; y: number }) {
    if (name) this.heard.push({ name, x, y });
  }

  /** `before` is missing if it has only just come into sight. */
  other(before: WireBody | undefined, now: WireBody, tick: number) {
    const who = characters[now.kind];
    if (!who) return before ? undefined : this.add('throw', now);
    if ('person' in who) return this.person(before, now, tick);
    const action = now.alive?.action?.id;
    if (now.struck !== undefined && now.struck !== before?.struck) this.add('hit', now);
    if (!before) return;
    if (now.alive && !before.alive) this.add('wake', now);
    if (!now.alive && before.alive) this.add('hide', now);
    if (action !== before.alive?.action?.id) this.add(soundOf(action), now);
  }

  private person(before: WireBody | undefined, now: WireBody, tick: number) {
    const voice = voiceOf(now);
    const action = now.alive?.action;
    if (!voice || !action) return void this.voices.delete(now.id);
    const { sound, every } = voice;
    const seconds = (tick - action.from) / this.hz;
    const last = before?.alive?.action;
    const isNew = last?.id !== action.id || last.from !== action.from;
    if (isNew && (before || every || seconds < FRESH)) this.add(sound, now);
    if (!every) return void this.voices.delete(now.id);
    const times = Math.floor(seconds / every);
    this.voices.set(now.id, { sound, every, from: action.from, times: isNew ? times : (this.voices.get(now.id)?.times ?? times), at: { x: now.x, y: now.y } });
  }

  /** Own furniture as predicted, so that keys are heard at once. */
  self(me: Body | null) {
    const actor = me?.actor;
    if (!me || !actor) {
      this.own = null;
      return;
    }
    const now = { action: actor.action?.id, hidden: actor.hidden, hp: actor.hp };
    const before = this.own;
    this.own = now;
    if (!before) return;
    if (now.hidden !== before.hidden) this.add(now.hidden ? 'hide' : 'wake', me);
    if (now.action !== before.action) this.add(soundOf(now.action), me);
    if (now.hp < before.hp) this.add('hurt', me);
  }

  snapshot({ tick, off, debris, movers }: Snapshot) {
    for (const id of off) this.voices.delete(id);
    // Nothing is told of somebody who goes on as before, so when it is time again is found out here.
    for (const voice of this.voices.values()) {
      const times = Math.floor((tick - voice.from) / this.hz / voice.every);
      if (times > voice.times) this.add(voice.sound, voice.at);
      voice.times = times;
    }
    if (this.debris !== null && debris.length > this.debris) this.add('break', debris.at(-1)!);
    this.debris = debris.length;
    for (const [id, open] of movers) {
      const before = this.doors.get(id);
      const moving = before !== undefined && before.open !== open;
      if (moving && !before.moving) this.add('door', this.doorPlace(id));
      this.doors.set(id, { open, moving });
    }
  }

  take(): Noise[] {
    const { heard } = this;
    this.heard = [];
    return heard;
  }
}
