import type { Body } from 'furnicrazy-core';
import type { Snapshot, WireBody } from 'furnicrazy-core/protocol';
import type { SoundName } from '../audio/sounds.ts';

export interface Noise {
  name: SoundName;
  x: number;
  y: number;
}
const OF_ACTION: Record<string, SoundName> = { attack: 'attack', skill: 'skill', jump: 'jump', dizzy: 'dizzy', strike: 'attack' };
const soundOf = (action: string | undefined) => (action ? OF_ACTION[action.split('.').at(-1)!] : undefined);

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
    if (now.kind === 'adult' && !before) return this.add('rush', now);
    const action = now.alive?.action?.id;
    if (now.kind === 'baby') {
      if (before && action === 'baby.sit' && before.alive?.action?.id !== action) this.add('babble', now);
      return;
    }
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
