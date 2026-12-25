import {
  beyond,
  compileScene,
  createWorld,
  describe,
  describeThrown,
  facingToStep,
  isUnder,
  makeActor,
  makeBody,
  sceneSchema,
  slide,
  step,
  stepToFacing,
  toTicks,
  type Body,
  type Intent,
  type Phase,
  type Rules,
  type SceneFile,
  type World,
} from 'furnicrazy-core';
import { allObjects, demoHouse, objectRules, SHARED, dialsOf, type Numbers } from 'furnicrazy-core/content';
import { Group } from 'three';
import type { Drawn } from '../render/frame.ts';
import { characters, looks, mainColour } from '../render/looks.ts';
import { Stage } from '../render/stage.ts';
import { rulesFor } from '../tuning/measure.ts';
import { clear, extentOf, marksFor, type Shown } from './marks.ts';

/** Side of the floor in centimetres: room for the farthest sight. */
const FLOOR = 2000;
/** Middle of the floor, metres. */
const MIDDLE = FLOOR / 200;
const HZ = 30;
/** Seconds that somebody of the house goes on with something, and that is waited when an action is over. */
const ACT_SECONDS = 4;
const REST_SECONDS = 1.1;
const DECOY = 2;
const storey = 'ground';
const objects = Object.fromEntries(allObjects.map((o) => [o.rules.id, o]));

export type Look = 'above' | 'game' | 'side';
/** `as` is something that somebody of the house does, by the name of its motion. */
export type Move = 'walk' | 'jump' | 'attack' | 'skill' | 'hide' | 'hit' | 'fall' | 'break' | { as: string; walks: boolean };
export interface Options {
  look: Look;
  slow: boolean;
  /** What is drawn on the floor. */
  marks: Shown;
  /** Puts other furniture beside it. */
  compare: boolean;
  /** Puts a decoy in front of it. */
  decoy: boolean;
  awake: boolean;
}

/** An empty floor with nothing on it, or with one fixed object and the stairs that lead up to it. */
function floorFor(id: string): SceneFile {
  const o = objects[id]?.rules;
  const steps = o ? Math.ceil(o.top / 25) : 0;
  return {
    ...demoHouse,
    id: 'bench',
    name: 'bench',
    size: [FLOOR, FLOOR],
    surfaces: [{ id: 'floor', storey, area: [0, 0, FLOOR, FLOOR], look: 'plank' }],
    walls: [],
    objects: o ? [{ id: 'it', storey, object: id, at: [FLOOR / 2, FLOOR / 2], turn: 0 }] : [],
    stairs: o?.stand
      ? [{ id: 'stairs', area: [FLOOR / 2 - 40, FLOOR / 2 + o.size[1] / 2, 80, steps * 25], climb: 'north', from: 'floor', to: 'it.top', steps, look: 'steps' }]
      : [],
    zones: [{ id: 'zone', surface: 'floor', area: [10, 10, 100, 100], max: 1 }],
    entrances: [],
  };
}

export const sizeOf = (id: string) => {
  if (characters[id]) return characters[id].size;
  const { size, top } = objects[id]!.rules;
  return { width: size[0] / 100, depth: size[1] / 100, height: top / 100 };
};

/** One object on an empty floor, moved by the rules of the game and drawn like in the game. */
export class Bench {
  private readonly id: string;
  private readonly world: World;
  private readonly stage: Stage;
  private readonly me: Body | null = null;
  private readonly marks = new Group();
  private readonly size: { width: number; depth: number; height: number };
  private options: Options;
  /** `rested`: ticks since the action was over. */
  private doing: { move: Move; ticks: number; rested: number } | null = null;
  private press: Intent['press'];
  private sliding = 0;
  private stride = 0;
  private before = new Map<number, { x: number; y: number; z: number }>();
  private last = performance.now();
  private waiting = 0;
  private request = 0;
  private turn = { around: 0.6, up: 0.55 };
  private markedFor: { rules: Rules | null; shown: Shown | null } = { rules: null, shown: null };
  private marked = { x: MIDDLE, y: MIDDLE, z: 0, ux: 0, uy: 1 };
  private rules: Rules;
  private numbers: Numbers;
  /** Told while an action runs: which one, and for how many seconds. */
  onAction: (now: { slot: string; seconds: number } | null) => void = () => {};

  constructor(canvas: HTMLCanvasElement, id: string, options: Options, numbers: Numbers) {
    this.id = id;
    this.options = options;
    this.numbers = numbers;
    this.rules = rulesFor(numbers);
    this.size = sizeOf(id);
    const scene = compileScene(sceneSchema.parse(floorFor(id)), objectRules);
    this.world = createWorld(scene, 1);
    this.stage = new Stage(canvas, scene, 6);
    this.stage.scene.add(this.marks);
    if (characters[id]) {
      const kind = this.rules.kinds[id]!;
      this.me = makeBody(kind, 1, MIDDLE, MIDDLE, 0, 'floor', [0, 1], makeActor(kind));
    }
    this.set(options);
    this.request = requestAnimationFrame(this.paint);
  }

  set(options: Options) {
    this.options = options;
    this.reset();
    this.world.bodies = this.me ? [this.me, ...this.company()] : [];
    this.fit();
  }

  /** Goes on with other numbers at once, without starting over. */
  tune(numbers: Numbers) {
    this.numbers = numbers;
    this.rules = rulesFor(numbers);
    for (const body of this.world.bodies) {
      const { mass, speed, turn, stepUp } = this.rules.kinds[body.kind]!;
      Object.assign(body, { mass, speed, turn, stepUp });
    }
    this.fit();
  }

  /** Shows as much as the marks need. */
  private fit() {
    const { look, compare, marks } = this.options;
    const largest = Math.max(this.size.width, this.size.depth, this.size.height);
    const framed = this.rules.mode.framed;
    const near = Math.max(compare ? 2.7 : 1.5, largest * 1.15, extentOf(this.rules, this.id, this.size, marks) * 1.08);
    const shown = look === 'game' ? framed : near;
    if (shown === this.stage.shownRadius) return;
    this.stage.shownRadius = shown;
    this.stage.fit();
  }

  private company(): Body[] {
    const list: Body[] = [];
    const add = (kind: string, id: number, x: number, y: number) => list.push(makeBody(this.rules.kinds[kind]!, id, x, y, 0, 'floor', [0, 1], null));
    if (this.options.decoy) add('pouf', DECOY, MIDDLE, MIDDLE + this.size.depth / 2 + 0.75);
    if (this.options.compare) {
      ['pouf', 'fridge']
        .filter((k) => k !== this.id)
        .forEach((k, i) => add(k, 10 + i, MIDDLE + (i ? 1 : -1) * ((this.size.width + looks[k]!.size.width) / 2 + 0.2), MIDDLE));
    }
    return list;
  }

  private reset() {
    this.doing = null;
    this.press = undefined;
    this.stride = 0;
    this.world.debris = [];
    this.world.thrown = [];
    if (!this.me) return;
    const kind = this.rules.kinds[this.id]!;
    Object.assign(this.me, makeBody(kind, 1, MIDDLE, MIDDLE, 0, 'floor', [0, 1], makeActor(kind)));
    this.me.actor!.hidden = !this.options.awake;
    if (!this.world.bodies.includes(this.me)) this.world.bodies.unshift(this.me);
  }

  /** Opens or shuts a sliding object. */
  slide() {
    this.sliding = this.world.movers[0]!.open > 0.5 ? -1 : 1;
  }

  do(move: Move) {
    const me = this.me!;
    this.set(this.options);
    if (move === 'hit') {
      me.hitTick = this.world.tick;
      return;
    }
    me.actor!.hidden = false;
    me.actor!.revealedTick = this.world.tick;
    this.doing = { move, ticks: 0, rested: 0 };
    if (move === 'jump' || move === 'attack' || move === 'skill' || move === 'hide') this.press = move;
    if (move === 'break') this.world.damage.push({ to: me.id, by: me.id, amount: Number.MAX_SAFE_INTEGER, cause: 'beaten' });
    if (move !== 'fall') return;
    const height = this.rules.kinds[this.id]!.fall.safe + 0.4;
    me.z = height;
    const place = { fromX: MIDDLE, fromY: MIDDLE, fromZ: height, toX: MIDDLE, toY: MIDDLE, toZ: 0 };
    me.fall = { ...place, ticks: 0, total: Math.ceil(Math.sqrt((2 * height) / 9.8) * HZ), support: 'floor' };
  }

  private intent(): Intent {
    const still: Intent = { mx: 0, my: 0 };
    if (!this.doing || !this.me) return still;
    const t = this.doing.ticks++ / HZ;
    if (this.doing.move === 'walk') {
      if (t > 4) {
        this.set(this.options);
        return still;
      }
      // In a circle, at the speed it really has; the faster, the quicker it turns, so that it stays on the floor.
      const around = t * Math.max(1.6, this.me.speed / 1.6);
      return { mx: Math.cos(around), my: Math.sin(around) };
    }
    if (this.press) {
      const { press } = this;
      this.press = undefined;
      return { ...still, press };
    }
    if (typeof this.doing.move === 'object') {
      if (t > ACT_SECONDS) this.set(this.options);
      return still;
    }
    const phase = this.phase();
    if (phase?.under) return this.goBeneath() ?? still;
    // Some attacks can be aimed while they last.
    if (phase?.aim !== undefined) return { mx: Math.sin(t * 2.4) * 0.9, my: 0.6 };
    if (!this.me.actor!.action && !this.me.fall && ++this.doing.rested > REST_SECONDS * HZ) this.set(this.options);
    return still;
  }

  private phase(): Phase | null {
    const running = this.me?.actor?.action;
    return running ? this.rules.actions[running.id]!.phases[running.phase]! : null;
  }

  /** To the middle of what stands in front. */
  private goBeneath(): Intent | null {
    const [me, over] = [this.me!, this.world.bodies.find((b) => b.id === DECOY)];
    if (!over) return null;
    const [dx, dy] = [over.x - me.x, over.y - me.y];
    const far = Math.hypot(dx, dy);
    return far < 0.05 ? null : { mx: dx / Math.max(far, 0.3), my: dy / Math.max(far, 0.3) };
  }

  private tick() {
    this.before = new Map(this.world.bodies.map(({ id, x, y, z }) => [id, { x, y, z }]));
    step(this.world, this.rules, new Map(this.me ? [[1, this.intent()]] : []));
    const was = this.before.get(1);
    if (this.me && was && !this.me.actor!.hidden) this.stride += Math.hypot(this.me.x - was.x, this.me.y - was.y);
    const move = this.doing?.move;
    // On the spot, or it would run off the picture.
    if (this.me && typeof move === 'object' && move.walks) this.stride += this.me.speed / HZ;
    if (!this.sliding) return;
    const mover = this.world.movers[0]!;
    slide(this.world, mover, this.sliding / (this.doorSeconds() * HZ));
    if (mover.open === 0 || mover.open === 1) this.sliding = 0;
  }

  private doorSeconds() {
    return dialsOf(SHARED, this.numbers).find((d) => d.key === 'doorSeconds')!.value;
  }

  private paint = (now: number) => {
    this.waiting += Math.min(0.2, Math.max(0, (now - this.last) / 1000)) * (this.options.slow ? 0.25 : 1);
    this.last = now;
    while (this.waiting >= 1 / HZ) {
      this.waiting -= 1 / HZ;
      this.tick();
    }
    const bodies = this.world.bodies.map((b) => this.drawn(b, this.waiting * HZ));
    for (const d of this.world.debris) {
      bodies.push({ key: `debris:${d.id}`, look: 'shards', x: d.x, y: d.y, z: d.z, ux: d.ux, uy: d.uy, light: 1, tint: mainColour(d.kind) });
    }
    for (const t of this.world.thrown) {
      const { key, kind, x, y, z, facing } = describeThrown(t);
      const [ux, uy] = stepToFacing(facing);
      bodies.push({ key: String(key), look: kind, x, y, z, ux, uy, light: 1 });
    }
    const own = bodies.find((b) => b.key === '1');
    if (own && this.options.look === 'game') {
      for (const [key, x, y] of [['near', -4.2, -2.6], ['far', 4.2, 2.6]] as const) bodies.push({ ...own, key, x: MIDDLE + x, y: MIDDLE + y, z: 0, ux: 0, uy: 1, alive: undefined }); // prettier-ignore
    }
    const feet = own && this.options.look !== 'game' ? { x: own.x, y: own.y, z: 0 } : { x: MIDDLE, y: MIDDLE, z: 0 };
    this.aim(feet);
    this.mark();
    this.tellAction(this.waiting * HZ);
    this.stage.draw({ feet, storey: 0, sight: null, bodies, movers: new Map(this.world.movers.map((m) => [m.id, m.open])) });
    this.request = requestAnimationFrame(this.paint);
  };

  private drawn(body: Body, part: number): Drawn {
    const was = this.before.get(body.id) ?? body;
    const seen = describe(this.world, body);
    const [ux, uy] = stepToFacing(facingToStep(body.ux, body.uy));
    const action = seen.alive?.action;
    const since = (tick: number) => this.world.tick - tick;
    const at = action ? action.phase + since(action.from) / toTicks(this.world, this.rules.actions[action.id]?.phases[action.phase]?.seconds ?? 1) : 0;
    const motion = action?.id.split('.').at(-1);
    const acts = body === this.me && typeof this.doing?.move === 'object' ? this.doing : null;
    const beneath = body.low && this.world.bodies.some((b) => b !== body && isUnder(body, b));
    return {
      key: String(body.id),
      look: body.kind,
      x: was.x + (body.x - was.x) * part,
      y: was.y + (body.y - was.y) * part,
      z: was.z + (body.z - was.z) * part,
      ux,
      uy,
      light: 1,
      through: beneath,
      struck: seen.struck === undefined ? undefined : since(seen.struck) / HZ,
      alive: seen.alive && {
        since: since(seen.alive.since) / HZ,
        moving: acts ? (acts.move as { walks: boolean }).walks : seen.alive.moving,
        stride: body === this.me ? this.stride : 0,
        action: acts
          ? { motion: (acts.move as { as: string }).as, at: acts.ticks / HZ }
          : motion === undefined
            ? undefined
            : {
                motion,
                at: motion === 'hide' ? at * 2 : at,
                ...(motion === 'jump' && { amp: this.rules.kinds[body.kind]!.hop }),
                ...((motion === 'attack' || motion === 'skill') && { reach: beyond(this.rules, body.kind, motion) }),
              },
      },
    };
  }

  /** Turns the side view, in radians. */
  orbit(around: number, up: number) {
    this.turn = { around: this.turn.around - around, up: Math.min(1.5, Math.max(0.05, this.turn.up + up)) };
  }

  private aim(feet: { x: number; y: number }) {
    if (this.options.look !== 'side') {
      this.stage.freeCamera = null;
      return;
    }
    const { width, depth, height } = this.size;
    const { around, up } = this.turn;
    // Room for a jump, however high it goes.
    const hop = this.rules.kinds[this.id]?.hop ?? 0;
    const far = 2.4 + Math.max(width, depth, height) * 1.75 + (this.options.compare ? 1.4 : 0) + hop * 1.6;
    const middle = (height + hop) / 2 + 0.1;
    const flat = Math.cos(up) * far;
    this.stage.freeCamera = {
      from: [feet.x + Math.sin(around) * flat, middle + Math.sin(up) * far, feet.y + Math.cos(around) * flat],
      to: [feet.x, middle, feet.y],
      fieldOfView: 38,
    };
  }

  /** The marks stay where an action began: that is where its reach counts from. Where it can be aimed, they go along. */
  private mark() {
    const { me } = this;
    const running = me?.actor?.action;
    const place = { x: me?.x ?? MIDDLE, y: me?.y ?? MIDDLE, z: me?.z ?? 0, ux: me?.ux ?? 0, uy: me?.uy ?? 1 };
    if (!running || running.id.endsWith('.hide') || this.phase()?.aim !== undefined) this.marked = place;
    if (this.markedFor.rules !== this.rules || this.markedFor.shown !== this.options.marks) {
      this.markedFor = { rules: this.rules, shown: this.options.marks };
      clear(this.marks);
      this.marks.add(marksFor(this.rules, this.id, this.size, this.options.marks));
    }
    this.marks.position.set(this.marked.x, this.marked.z, this.marked.y);
    this.marks.rotation.y = Math.atan2(this.marked.ux, this.marked.uy);
  }

  private tellAction(part: number) {
    const running = this.me?.actor?.action;
    if (!running) return this.onAction(null);
    const before = this.rules.actions[running.id]!.phases.slice(0, running.phase).reduce((sum, p) => sum + toTicks(this.world, p.seconds), 0);
    this.onAction({ slot: running.id.split('.').at(-1)!, seconds: (before + running.ticks + part) / HZ });
  }

  dispose() {
    cancelAnimationFrame(this.request);
    this.stage.dispose();
  }
}
