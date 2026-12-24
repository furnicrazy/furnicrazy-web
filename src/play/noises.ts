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
/** What somebody of the house makes itself heard with: at the beginning of what it does, and maybe over and over. */
function voiceOf(before: WireBody | undefined, { kind, alive }: WireBody): SoundName | undefined {
  const [now, last] = [alive?.action, before?.alive?.action];
  const { sound, every } = motionOf(kind, now?.id.split('.').at(-1)) ?? {};
  if (!now || !sound || !(sound in SOUNDS)) return;
  const isNew = last?.id !== now.id || last.progress > now.progress;
  const times = (seconds: number) => (every ? Math.floor(seconds / every) : 0);
  if (isNew ? before || every || now.progress < FRESH : times(now.progress) > times(last.progress)) return sound as SoundName;
}

/** Finds out what can be heard from how things changed. Only what the player was told about makes a noise. */
export class Ears {
  private heard: Noise[] = [];
  private own: { action: string | undefined; hidden: boolean; hp: number } | null = null;
  private debris: number | null = null;
  private doors = new Map<string, { open: number; moving: boolean }>();
  private readonly doorPlace: (id: string) => { x: number; y: number };

  constructor(doorPlace: (id: string) => { x: number; y: number }) {
    this.doorPlace = doorPlace;
  }

  private add(name: SoundName | undefined, { x, y }: { x: number; y: number }) {
    if (name) this.heard.push({ name, x, y });
  }

  /** `before` is missing if it has only just come into sight. */
  other(before: WireBody | undefined, now: WireBody) {
    const who = characters[now.kind];
    if (!who) return before ? undefined : this.add('throw', now);
    if ('person' in who) return this.add(voiceOf(before, now), now);
    const action = now.alive?.action?.id;
    if (now.struck !== undefined && (before?.struck === undefined || now.struck < before.struck)) this.add('hit', now);
    if (!before) return;
    if (now.alive && !before.alive) this.add('wake', now);
    if (!now.alive && before.alive) this.add('hide', now);
    if (action !== before.alive?.action?.id) this.add(soundOf(action), now);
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

  snapshot({ debris, movers }: Snapshot) {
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
