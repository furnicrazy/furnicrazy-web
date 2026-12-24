import {
  compileScene,
  createWorld,
  farOf,
  makeActor,
  makeBody,
  sceneSchema,
  step,
  strokesOf,
  toTicks,
  withoutEnd,
  type ActionDef,
  type Body,
  type Intent,
  type Rules,
  type SceneFile,
  type World,
} from 'furnicrazy-core';
import { classic, dialsOf, makeRules, objectRules, tuned, type Numbers } from 'furnicrazy-core/content';

/** What comes out of all the numbers together. Everything here is tried out with the rules of the game instead of computed. */
export interface Strike {
  /** Seconds from the key to the first moment that something in front is hit; null if it never hurts. */
  startsAfter: number | null;
  /** Seconds until something else can be done. */
  lasts: number;
  /** Seconds until it can be used again, from key to key. */
  again: number;
  /** All damage that one use does to somebody in front, at the distance where it does most. */
  damage: number;
  /** Metres between the two at which it still hurts. */
  reach: number;
  /** Metres within which it hurts even somebody who runs straight away as soon as they can react. */
  inescapable: number;
  /** Degrees around the front in which it hurts whoever is at a middling distance, and whoever is right there. */
  spread: number;
  spreadNear: number;
  /** Metres from which it draws somebody in. */
  draws: number;
  /** Metres that somebody in front is moved away. */
  shoves: number;
  /** Metres that it gets ahead from the key to the end if it keeps walking. */
  walks: number;
}
export interface Measured {
  /** Seconds to walk five metres. */
  walk: number;
  /** Metres a second when pushing ordinary furniture along. */
  pushes: number;
  /** Metres a second when ordinary furniture pushes it along. */
  pushed: number;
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
/** Whoever is hit in a measurement: as large as a pouf, but with the numbers all furniture shares, so that tuning the pouf changes nobody else's results. */
const ORDINARY = 'ordinary';
const BODY_OF = 'pouf';
/** Distances are tried this far apart before the last one is narrowed down. */
const SCAN = 0.2;
const PATIENCE_SECONDS = 60;
const TOUCHING = 0.05;
/** Moved by less than this many metres, nobody would notice. */
const NOTICED = 0.05;
/** To see what is coming, think, press a key, and have it reach the server takes about this long. */
export const REACTION_SECONDS = 0.35;

const bounds = new Map<string, Map<string, { least: number; most: number }>>();
const boundsOf = (owner: string) => {
  let found = bounds.get(owner);
  if (!found) bounds.set(owner, (found = new Map(dialsOf(owner).map((d) => [d.key, d]))));
  return found;
};
/** A draft may hold numbers that are not allowed until somebody mends them. Trying those out could take for ever. */
const bounded = (numbers: Numbers): Numbers =>
  Object.fromEntries(
    Object.entries(numbers).map(([owner, values]) => {
      const dials = boundsOf(owner);
      const fit = ([key, v]: [string, number]) => [key, Math.min(dials.get(key)?.most ?? v, Math.max(dials.get(key)?.least ?? v, v))];
      return [owner, Object.fromEntries(Object.entries(values).map(fit))];
    }),
  );

/** The rules with `numbers`, for one or two on an empty floor, without an end. */
export function rulesFor(numbers: Numbers): Rules {
  const allowed = bounded(numbers);
  const rules = withoutEnd(makeRules(classic, allowed));
  const { mass, speed, turn, stepUp, hp } = tuned(allowed, classic).shared;
  rules.kinds[ORDINARY] = { ...rules.kinds[BODY_OF]!, id: ORDINARY, mass, speed, turn, stepUp, hp };
  return rules;
}

const STILL: Intent = { mx: 0, my: 0 };
/** One who looks along the floor, and another `gap` metres off, `degrees` to the side of that. */
function face(rules: Rules, id: string, other: string, gap: number, hp = Number.MAX_SAFE_INTEGER, degrees = 0) {
  const world = createWorld(floor, 1);
  const [kind, second] = [rules.kinds[id]!, rules.kinds[other]!];
  const apart = (kind.depth + second.depth) / 2 + gap;
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  const me = makeBody(kind, 1, MIDDLE, MIDDLE, 0, 'floor', [1, 0], makeActor(kind));
  const target = makeBody(second, 2, MIDDLE + cos * apart, MIDDLE + sin * apart, 0, 'floor', [-cos, -sin], makeActor(second));
  me.actor!.hidden = target.actor!.hidden = false;
  target.actor!.hp = hp;
  world.bodies = [me, target];
  return { world, me, target };
}
function run(world: World, rules: Rules, me: Body, intent: Intent, others: [number, Intent][] = []) {
  step(world, rules, new Map([[me.id, intent], ...others]));
  return world.events.reduce((sum, e) => sum + (e.type === 'hit' && e.by === me.id ? e.damage : 0), 0);
}

/** Nothing farther away than this can be hit. */
const outermost = (rules: Rules, id: string, slot: Slot) => Math.max(0, ...strokesOf(rules, id, slot).map((s) => s.ahead + farOf(s, rules.kinds[id]!))) + 0.5;

export type Slot = 'attack' | 'skill';
interface Use {
  gap: number;
  damage: number;
  startsAfter: number | null;
  ticks: number;
  /** Metres that the other one came nearer in between, and that it is farther off in the end. */
  drawn: number;
  shoved: number;
}
/** One use against somebody who stands there, or who runs away as soon as they can react. */
function use(rules: Rules, id: string, slot: Slot, gap: number, { runsAway = false, degrees = 0, settles = 0 } = {}): Use {
  const { world, me, target } = face(rules, id, ORDINARY, gap, undefined, degrees);
  const from = target.x;
  const result: Use = { gap, damage: 0, startsAfter: null, ticks: 0, drawn: 0, shoved: 0 };
  let passed = 0;
  const tick = (intent: Intent) => {
    const away: [number, Intent][] = runsAway && passed >= REACTION_SECONDS * world.hz ? [[target.id, { mx: 1, my: 0 }]] : [];
    const done = run(world, rules, me, intent, away);
    passed++;
    result.damage += done;
    if (done > 0) result.startsAfter ??= passed / world.hz;
    result.drawn = Math.max(result.drawn, from - target.x);
  };
  do {
    tick(result.ticks === 0 ? { ...STILL, press: slot } : STILL);
    result.ticks++;
  } while (me.actor!.action);
  // What was thrown last may still be on its way.
  while (world.thrown.some((t) => t.left > 0)) tick(STILL);
  for (let i = 0; i < settles * world.hz; i++) tick(STILL);
  result.shoved = target.x - from;
  return result;
}
/** One use from every distance: who dashes may miss what is right in front and still hit what is farther off. */
function fromEverywhere(rules: Rules, id: string, slot: Slot, runsAway = false): Use[] {
  const limit = outermost(rules, id, slot);
  const uses = [];
  for (let gap = TOUCHING; gap < limit; gap += SCAN) uses.push(use(rules, id, slot, gap, { runsAway }));
  return uses;
}
const hurts = (u: Use) => u.damage > 0;
/** The farthest distance at which something happens, narrowed down to a centimetre. */
function farthest(rules: Rules, id: string, slot: Slot, uses: Use[], happens: (u: Use) => boolean, runsAway = false): number {
  const last = uses.findLast(happens);
  if (!last) return 0;
  let [near, far] = [last.gap, last.gap + SCAN];
  while (far - near > 0.01) {
    const middle = (near + far) / 2;
    if (happens(use(rules, id, slot, middle, { runsAway }))) near = middle;
    else far = middle;
  }
  return near;
}
const actionOf = (rules: Rules, id: string, slot: Slot) => rules.actions[rules.kinds[id]!.slots[slot] ?? ''];

/** How far it hurts, and nothing else: for trying many numbers in a row. */
export function reachOf(rules: Rules, id: string, slot: Slot): number {
  const action = actionOf(rules, id, slot);
  return action ? farthest(rules, id, slot, fromEverywhere(rules, id, slot), hurts) : 0;
}

export type Outline = Pick<Strike, 'startsAfter' | 'lasts' | 'again' | 'damage'>;
function outlineOf(uses: Use[], action: ActionDef): Outline {
  const world = createWorld(floor, 1);
  return {
    startsAfter: uses.find(hurts)?.startsAfter ?? null,
    lasts: uses[0]!.ticks / world.hz,
    // The tick in which the action ends is already the first of the pause.
    again: (uses[0]!.ticks + toTicks(world, action.cooldown) - 1) / world.hz,
    damage: Math.max(...uses.map((u) => u.damage)),
  };
}
/** What an attack does to somebody in front, without how far it goes. Takes a quarter of the time. */
export function outline(rules: Rules, id: string, slot: Slot): Outline | null {
  const action = actionOf(rules, id, slot);
  return action ? outlineOf(fromEverywhere(rules, id, slot), action) : null;
}

export function strike(rules: Rules, id: string, slot: Slot): Strike | null {
  const action = actionOf(rules, id, slot);
  if (!action) return null;
  const uses = fromEverywhere(rules, id, slot);
  const hits = uses.filter(hurts);
  const best = hits.toSorted((a, b) => b.damage - a.damage)[0];
  const spreadAt = (at: Use | undefined) => {
    if (!at) return 0;
    const sideways = (degrees: number) => hurts(use(rules, id, slot, at.gap, { degrees }));
    if (sideways(180)) return 360;
    let [inside, outside] = [0, 180];
    while (outside - inside > 0.5) {
      const middle = (inside + outside) / 2;
      if (sideways(middle)) inside = middle;
      else outside = middle;
    }
    return Math.round(inside * 2);
  };
  return {
    ...outlineOf(uses, action),
    reach: farthest(rules, id, slot, uses, hurts),
    inescapable: best ? farthest(rules, id, slot, fromEverywhere(rules, id, slot, true), hurts, true) : 0,
    spread: spreadAt(hits[Math.floor(hits.length / 2)]),
    spreadNear: spreadAt(hits[0]),
    draws: farthest(rules, id, slot, uses, (u) => u.drawn >= NOTICED),
    shoves: Math.max(0, use(rules, id, slot, (best ?? uses[0]!).gap, { settles: 1 }).shoved),
    walks: walkedDuring(rules, id, slot),
  };
}

function walkedDuring(rules: Rules, id: string, slot: Slot) {
  const { world, me } = face(rules, id, ORDINARY, 30);
  const from = me.x;
  do run(world, rules, me, { mx: 1, my: 0, ...(me.x === from && { press: slot }) });
  while (me.actor!.action);
  return me.x - from;
}

/** Metres a second at which `id` pushes `other`, who does nothing, once both are moving. */
function pushing(rules: Rules, id: string, other: string) {
  const { world, me, target } = face(rules, id, other, 0);
  target.actor!.hidden = true;
  const go = (seconds: number) => {
    const from = me.x;
    for (let i = 0; i < seconds * world.hz; i++) run(world, rules, me, { mx: 1, my: 0 });
    return (me.x - from) / seconds;
  };
  go(0.5);
  return go(1);
}

export function measure(rules: Rules, id: string): Measured {
  const { world, me } = face(rules, id, ORDINARY, 10);
  // Away from the other one.
  let ticks = 0;
  while (MIDDLE - me.x < 5 && ticks < PATIENCE_SECONDS * world.hz) {
    run(world, rules, me, { mx: -1, my: 0 });
    ticks++;
  }
  return {
    walk: ticks / world.hz,
    pushes: pushing(rules, id, ORDINARY),
    pushed: pushing(rules, ORDINARY, id),
    attack: strike(rules, id, 'attack'),
    skill: strike(rules, id, 'skill'),
  };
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
