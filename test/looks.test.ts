import { createWorld, describe as told, makeActor, makeBody, step } from 'furnicrazy-core';
import { allFurniture, allNpcs, readyFurniture } from 'furnicrazy-core/content';
import { describe, expect, it } from 'vitest';
import { isOlder } from '../src/net/connection.ts';
import { clips, looks } from '../src/render/looks.ts';
import { poseOf, REST } from '../src/render/pose.ts';
import { rulesFor } from '../src/tuning/measure.ts';
import { ALLOWED_GAP, gapOf } from '../src/workshop/gap.ts';
import { empty } from './floor.ts';

describe('every model', () => {
  it('is as large as what others bump into', () => {
    for (const { id } of [...allFurniture, ...allNpcs]) expect(gapOf(id), id).toBeLessThanOrEqual(ALLOWED_GAP);
  });
});

describe('furniture that has hidden again', () => {
  it('looks exactly like a decoy, whatever it did before and whatever its numbers', () => {
    const rules = rulesFor({ shared: { speed: 4, hideSeconds: 1 }, sofa: { hp: 200, mass: 90 } });
    for (const id of readyFurniture()) {
      const world = createWorld(empty, 1);
      const kind = rules.kinds[id]!;
      const me = makeBody(kind, 1, 10, 10, 0, 'floor', [1, 0], makeActor(kind));
      const decoy = makeBody(kind, 2, 14, 14, 0, 'floor', [1, 0], null);
      world.bodies = [me, decoy];
      const go = (seconds: number, mx: number, press?: 'attack' | 'skill' | 'jump' | 'hide') => {
        for (let i = 0; i < seconds * world.hz; i++) step(world, rules, new Map([[1, { mx, my: 0, ...(i === 0 && press && { press }) }]]));
      };
      go(1, 1);
      go(3, 0, 'attack');
      go(3, 0, 'skill');
      go(1, 0, 'jump');
      expect(told(world, rules, me).alive, id).toBeDefined();
      go(2, 0, 'hide');
      const [mine, theirs] = [told(world, rules, me), told(world, rules, decoy)];
      expect(Object.keys(mine), id).toEqual(Object.keys(theirs));
      expect([mine.alive, mine.struck, theirs.alive, theirs.struck], id).toEqual([undefined, undefined, undefined, undefined]);
      expect(poseOf(looks[id]!.motions, clips, undefined, undefined), id).toBe(REST);
      expect([me.mass, me.speed, me.turn, me.stepUp, me.height], id).toEqual([decoy.mass, decoy.speed, decoy.turn, decoy.stepUp, decoy.height]);
    }
  });
});

it('tells an older server from a newer one', () => {
  expect(isOlder('0.1.0', '0.2.0')).toBe(true);
  expect(isOlder('0.9.0', '0.10.0')).toBe(true);
  expect(isOlder('0.2.0', '0.2.0')).toBe(false);
  expect(isOlder('1.0.0', '0.2.0')).toBe(false);
});
