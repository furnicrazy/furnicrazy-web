import {
  compileScene,
  createWorld,
  makeActor,
  makeBody,
  sceneSchema,
  step,
  toTicks,
  type Body,
  type Intent,
  type Rules,
  type SceneFile,
  type World,
} from 'furnicrazy-core';
import { classic, makeRules, objectRules, type Numbers } from 'furnicrazy-core/content';

/** What comes out of all the numbers together. Everything here is tried out with the rules of the game instead of computed. */
export interface Strike {
  /** Seconds from the key to the first moment that something in front is hit; null if it never hurts. */
  startsAfter: number | null;
  /** Seconds until something else can be done. */
  lasts: number;
  /** Seconds until it can be used again, from key to key. */
  again: number;
  /** All damage that one use does to somebody who stands right in front. */
  damage: number;
  /** Metres between the two at which it still hurts. */
  reach: number;
}
export interface Measured {
  /** Seconds to walk five metres. */
  walk: number;
  attack: Strike | null;
  skill: Strike | null;
}

const storey = 'ground';
const LONG = 4000;
const floor = compileScene(
  sceneSchema.parse({
    format: 'scene',
    formatVersion: 1,
    id: 'measure',
    name: 'measure',
    author: 'furnicrazy',
    size: [LONG, LONG],
    storeys: [{ id: storey, floor: 0 }],
    surfaces: [{ id: 'floor', storey, area: [0, 0, LONG, LONG], look: 'plank' }],
    walls: [],
    objects: [],
    stairs: [],
    zones: [{ id: 'zone', surface: 'floor', area: [10, 10, 100, 100], max: 1 }],
    entrances: [],
    players: [2, 8],
  } satisfies SceneFile),
  objectRules,
);
const MIDDLE = LONG / 200;
/** Whoever is hit in a measurement: of ordinary size, and lasting for ever. */
const TARGET = 'pouf';
const FARTHEST = 9;
const PATIENCE_SECONDS = 60;
const TOUCHING = 0.05;

/** The rules with `numbers`, for one or two on an empty floor: nobody wins. */
export function rulesFor(numbers: Numbers): Rules {
  const rules = makeRules(classic, numbers);
  for (const v of Object.values(rules.victories)) rules.victories[v.name] = { ...v, decide: () => null };
  return rules;
}

const STILL: Intent = { mx: 0, my: 0 };
/** Two who face each other, `gap` metres apart. */
function face(rules: Rules, id: string, other: string, gap: number, hp = Number.MAX_SAFE_INTEGER) {
  const world = createWorld(floor, 1);
  const [kind, second] = [rules.kinds[id]!, rules.kinds[other]!];
  const me = makeBody(kind, 1, MIDDLE, MIDDLE, 0, 'floor', [1, 0], makeActor(kind));
  const target = makeBody(second, 2, MIDDLE + (kind.depth + second.depth) / 2 + gap, MIDDLE, 0, 'floor', [-1, 0], makeActor(second));
  me.actor!.hidden = target.actor!.hidden = false;
  target.actor!.hp = hp;
  world.bodies = [me, target];
  return { world, me, target };
}
function run(world: World, rules: Rules, me: Body, intent: Intent) {
  step(world, rules, new Map([[me.id, intent]]));
  return world.events.reduce((sum, e) => sum + (e.type === 'hit' && e.by === me.id ? e.damage : 0), 0);
}

function strike(rules: Rules, id: string, slot: 'attack' | 'skill'): Strike | null {
  const action = rules.kinds[id]!.slots[slot];
  if (!action) return null;
  const use = (gap: number) => {
    const { world, me } = face(rules, id, TARGET, gap);
    let damage = 0;
    let startsAfter: number | null = null;
    let ticks = 0;
    do {
      const done = run(world, rules, me, ticks === 0 ? { ...STILL, press: slot } : STILL);
      ticks++;
      if (done > 0) startsAfter ??= ticks / world.hz;
      damage += done;
    } while (me.actor!.action);
    return { damage, startsAfter, lasts: ticks / world.hz, hz: world.hz, world };
  };
  const close = use(TOUCHING);
  let [near, far] = [close.damage > 0 ? TOUCHING : 0, FARTHEST];
  if (near > 0) {
    while (far - near > 0.01) {
      const middle = (near + far) / 2;
      if (use(middle).damage > 0) near = middle;
      else far = middle;
    }
  }
  const { cooldown } = rules.actions[action]!;
  return {
    startsAfter: close.startsAfter,
    lasts: close.lasts,
    again: close.lasts + toTicks(close.world, cooldown) / close.hz,
    damage: close.damage,
    reach: near,
  };
}

export function measure(rules: Rules, id: string): Measured {
  const { world, me } = face(rules, id, TARGET, 10);
  // Away from the other one.
  let ticks = 0;
  while (MIDDLE - me.x < 5 && ticks < PATIENCE_SECONDS * world.hz) {
    run(world, rules, me, { mx: -1, my: 0 });
    ticks++;
  }
  return { walk: ticks / world.hz, attack: strike(rules, id, 'attack'), skill: strike(rules, id, 'skill') };
}

/** Seconds in which one breaks another who only stands there, starting two metres apart; null if it takes more than a minute. */
export function secondsToBreak(rules: Rules, id: string, other: string, reach: number): number | null {
  const { world, me, target } = face(rules, id, other, 2, rules.kinds[other]!.hp);
  const near = Math.max(TOUCHING, reach * 0.8);
  while (world.tick < PATIENCE_SECONDS * world.hz) {
    const [dx, dy] = [target.x - me.x, target.y - me.y];
    const distance = Math.hypot(dx, dy);
    const gap = distance - (me.hx + target.hx);
    const way = { mx: dx / distance, my: dy / distance };
    run(world, rules, me, gap < near ? { ...way, press: 'attack' } : way);
    if (!world.bodies.includes(target)) return world.tick / world.hz;
  }
  return null;
}
