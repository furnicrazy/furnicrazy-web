import type { Snapshot, ServerMessage, WireBody } from 'furnicrazy-core/protocol';
import { beyond, makeActor, makeBody, type Body } from 'furnicrazy-core';
import { allFurniture, allNpcs, demoHouse, marks, sharedMotions, things } from 'furnicrazy-core/content';
import { describe, expect, it } from 'vitest';
import { SOUNDS } from '../src/audio/sounds.ts';
import { MatchClient } from '../src/play/match_client.ts';
import { clips, looks, markLook } from '../src/render/looks.ts';
import { poseOf } from '../src/render/pose.ts';
import { rulesFor } from '../src/tuning/measure.ts';

describe('what somebody does', () => {
  it('refers only to clips, marks and sounds that exist', () => {
    const all = [...allFurniture, ...allNpcs].map((c) => looks[c.id]!.motions);
    for (const motion of [...all, sharedMotions].flatMap((m) => Object.values(m))) {
      expect(clips[motion.clip], motion.clip).toBeDefined();
      if (motion.mark) expect(looks[markLook(motion.mark)], motion.mark).toBeDefined();
      if (motion.sound) expect(motion.sound in SOUNDS, motion.sound).toBe(true);
    }
    expect(Object.keys(marks).length).toBeGreaterThan(4);
  });

  it('reaches on the picture exactly as far as in the rules, whatever the numbers', () => {
    const { motions, model } = looks.vacuum!;
    for (const reach of [0.4, 0.95, 3]) {
      const rules = rulesFor({ vacuum: { 'attack.hit.reach': reach } });
      expect(beyond(rules, 'vacuum', 'attack')).toBeCloseTo(reach, 5);
      const at = (when: number) => poseOf(motions, clips, { since: 9, stride: 0, moving: false, action: { motion: 'attack', at: when, reach } }, undefined);
      // Fully out at the end of the second phase, and back in at the end.
      expect(at(2).head!.z).toBeCloseTo(reach, 5);
      expect(at(3).head!.z).toBeCloseTo(0, 5);
      // The pipe is as long as the way that the brush has gone.
      const tube = model.parts.find((p) => p.joint === 'tube')!.shape as { path: readonly (readonly number[])[] };
      const length = tube.path.at(-1)![2]! - tube.path[0]![2]!;
      expect(length * at(2).tube!.long!).toBeCloseTo(reach, 5);
    }
  });
});

describe('a client that is told', () => {
  const start: Extract<ServerMessage, { t: 'start' }> = {
    t: 'start',
    scene: demoHouse,
    mode: 'classic',
    seconds: null,
    numbers: {},
    left: 2,
    hz: 30,
    ticksPerSnapshot: 2,
  };
  const rules = rulesFor({});
  const own = (kind: string, x: number, y: number, more: Partial<Body> = {}): Body => {
    const k = rules.kinds[kind]!;
    return Object.assign(makeBody(k, 0, x, y, 0, 'living', [1, 0], makeActor(k)), more);
  };
  const snap = (tick: number, me: Body, on: WireBody[]): Snapshot => ({
    t: 'snap',
    tick,
    ack: 0,
    spare: 0,
    me,
    back: null,
    broke: 0,
    on,
    off: [],
    debris: [],
    movers: [],
  });
  const wire = (id: number, kind: string, x: number, y: number, more: Partial<WireBody> = {}): WireBody => ({ id, kind, x, y, z: 0, facing: 0, ...more });

  it('of laundry draws it, and does not bump into it', () => {
    const client = new MatchClient(start, () => {});
    client.receive(snap(1, own('pouf', 7, 6.5), Object.keys(things).map((kind, i) => wire(i + 1, kind, 8 + i / 4, 6.5)))); // prettier-ignore
    for (let i = 0; i < 20; i++) client.tick({ mx: 1, my: 0 });
    expect(client.self!.x).toBeGreaterThan(8.4);
    expect(client.frame(1 / 30, 1).bodies.map((b) => b.look)).toEqual(expect.arrayContaining(Object.keys(things)));
  });

  it('of a robot beneath a sofa leaves both where they are', () => {
    const client = new MatchClient(start, () => {});
    const others = [wire(1, 'sofa', 9, 6.5), wire(2, 'robot_vacuum', 9.4, 6.5)];
    client.receive(snap(1, own('pouf', 6, 6.5), others));
    for (let i = 0; i < 10; i++) client.tick({ mx: 0, my: 0 });
    const { bodies } = (client as unknown as { world: { bodies: Body[] } }).world;
    expect(bodies.filter((b) => b.id > 0).map((b) => [b.kind, b.x, b.low])).toEqual([['sofa', 9, false], ['robot_vacuum', 9.4, true]]); // prettier-ignore
  });

  it('that it is beneath something says how well it is covered, and shows it through', () => {
    const client = new MatchClient(start, () => {});
    const covered = (x: number) => {
      client.receive(snap(1, own('robot_vacuum', x, 6.5, { low: true }), [wire(1, 'sofa', 9, 6.5)]));
      return [client.cover, client.frame(1 / 30, 1).bodies.find((b) => b.own)!.through];
    };
    expect([covered(9), covered(9.4), covered(7)]).toEqual([['whole', true], ['part', true], ['none', false]]); // prettier-ignore
  });
});
