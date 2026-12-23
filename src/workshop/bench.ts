import {
  compileScene,
  createWorld,
  describe,
  facingToStep,
  makeActor,
  makeBody,
  sceneSchema,
  slide,
  step,
  stepToFacing,
  type Body,
  type Intent,
  type Kind,
  type SceneFile,
  type World,
} from 'furnicrazy-core';
import { allObjects, demoHouse, DOOR_SECONDS, makeRules, objectRules, type Furniture } from 'furnicrazy-core/content';
import {
  BoxGeometry,
  CircleGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type BufferGeometry,
} from 'three';
import type { Drawn } from '../render/frame.ts';
import { characters, looks, mainColour } from '../render/looks.ts';
import { Stage } from '../render/stage.ts';

/** Middle of the floor, metres. */
const MIDDLE = 6;
const HZ = 30;
const storey = 'ground';
const objects = Object.fromEntries(allObjects.map((o) => [o.rules.id, o]));

export type Look = 'above' | 'game' | 'side';
export type Move = 'walk' | 'jump' | 'attack' | 'skill' | 'hide' | 'hit' | 'fall' | 'break';
export interface Options {
  look: Look;
  slow: boolean;
  /** Shows what counts for collisions and how far attacks reach. */
  reach: boolean;
  /** Puts other furniture beside it. */
  compare: boolean;
  /** Puts a decoy in front of it. */
  decoy: boolean;
  awake: boolean;
}

const rules = makeRules();
for (const v of Object.values(rules.victories)) rules.victories[v.name] = { ...v, decide: () => null };
// People follow no rules yet; here they only walk.
for (const [id, { size }] of Object.entries(characters)) {
  rules.kinds[id] ??= { ...rules.kinds.pouf!, id, ...size, speed: size.height < 1 ? 0.6 : 2.4, slots: {} } satisfies Kind;
}

/** An empty floor with nothing on it, or with one fixed object and the stairs that lead up to it. */
function floorFor(id: string): SceneFile {
  const o = objects[id]?.rules;
  const steps = o ? Math.ceil(o.top / 25) : 0;
  return {
    ...demoHouse,
    id: 'bench',
    name: 'bench',
    size: [1200, 1200],
    surfaces: [{ id: 'floor', storey, area: [0, 0, 1200, 1200], look: 'plank' }],
    walls: [],
    objects: o ? [{ id: 'it', storey, object: id, at: [600, 600], turn: 0 }] : [],
    stairs: o?.stand
      ? [{ id: 'stairs', area: [560, 600 + o.size[1] / 2, 80, steps * 25], climb: 'north', from: 'floor', to: 'it.top', steps, look: 'steps' }]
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
  private doing: { move: Move; ticks: number } | null = null;
  private press: Intent['press'];
  private sliding = 0;
  private stride = 0;
  private before = new Map<number, { x: number; y: number; z: number }>();
  private last = performance.now();
  private waiting = 0;
  private request = 0;
  private turn = { around: 0.6, up: 0.55 };

  constructor(canvas: HTMLCanvasElement, id: string, options: Options) {
    this.id = id;
    this.options = options;
    this.size = sizeOf(id);
    const scene = compileScene(sceneSchema.parse(floorFor(id)), objectRules);
    this.world = createWorld(scene, 1);
    this.stage = new Stage(canvas, scene, 6);
    this.stage.scene.add(this.marks);
    if (characters[id]) {
      const kind = rules.kinds[id]!;
      this.me = makeBody(kind, 1, MIDDLE, MIDDLE, 0, 'floor', [0, 1], makeActor(kind));
    }
    this.set(options);
    this.request = requestAnimationFrame(this.paint);
  }

  set(options: Options) {
    this.options = options;
    this.reset();
    this.world.bodies = this.me ? [this.me, ...this.company()] : [];
    const largest = Math.max(this.size.width, this.size.depth, this.size.height);
    this.stage.shownRadius = options.look === 'game' ? 6 : options.compare ? 2.7 : Math.max(1.5, largest * 1.15);
    this.stage.fit();
  }

  private company(): Body[] {
    const list: Body[] = [];
    const add = (kind: string, id: number, x: number, y: number) => list.push(makeBody(rules.kinds[kind]!, id, x, y, 0, 'floor', [0, 1], null));
    if (this.options.decoy) add('pouf', 2, MIDDLE, MIDDLE + this.size.depth / 2 + 0.75);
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
    if (!this.me) return;
    const kind = rules.kinds[this.id]!;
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
    this.doing = { move, ticks: 0 };
    if (move === 'jump' || move === 'attack' || move === 'skill' || move === 'hide') this.press = move;
    if (move === 'break') this.world.damage.push({ to: me.id, by: me.id, amount: Number.MAX_SAFE_INTEGER, cause: 'beaten' });
    if (move !== 'fall') return;
    const height = rules.kinds[this.id]!.fall.safe + 0.4;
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
      const speed = Math.min(1, 0.95 / this.me.speed);
      return { mx: Math.cos(t * 1.6) * speed, my: Math.sin(t * 1.6) * speed };
    }
    if (this.press) {
      const { press } = this;
      this.press = undefined;
      return { ...still, press };
    }
    if (t > 1.6 && !this.me.actor!.action && !this.me.fall) this.set(this.options);
    return still;
  }

  private tick() {
    this.before = new Map(this.world.bodies.map(({ id, x, y, z }) => [id, { x, y, z }]));
    step(this.world, rules, new Map(this.me ? [[1, this.intent()]] : []));
    const was = this.before.get(1);
    if (this.me && was && !this.me.actor!.hidden) this.stride += Math.hypot(this.me.x - was.x, this.me.y - was.y);
    if (!this.sliding) return;
    const mover = this.world.movers[0]!;
    slide(this.world, mover, this.sliding / (DOOR_SECONDS * HZ));
    if (mover.open === 0 || mover.open === 1) this.sliding = 0;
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
    const own = bodies.find((b) => b.key === '1');
    if (own && this.options.look === 'game') {
      for (const [key, x, y] of [['near', -4.2, -2.6], ['far', 4.2, 2.6]] as const) bodies.push({ ...own, key, x: MIDDLE + x, y: MIDDLE + y, z: 0, ux: 0, uy: 1, alive: undefined }); // prettier-ignore
    }
    const feet = own && this.options.look !== 'game' ? { x: own.x, y: own.y, z: 0 } : { x: MIDDLE, y: MIDDLE, z: 0 };
    this.aim(feet);
    this.mark();
    this.stage.draw({ feet, storey: 0, sight: null, bodies, movers: new Map(this.world.movers.map((m) => [m.id, m.open])) });
    this.request = requestAnimationFrame(this.paint);
  };

  private drawn(body: Body, part: number): Drawn {
    const was = this.before.get(body.id) ?? body;
    const seen = describe(this.world, rules, body);
    const [ux, uy] = stepToFacing(facingToStep(body.ux, body.uy));
    const action = seen.alive?.action;
    const at = action ? action.phase + action.progress : 0;
    return {
      key: String(body.id),
      look: body.kind,
      x: was.x + (body.x - was.x) * part,
      y: was.y + (body.y - was.y) * part,
      z: was.z + (body.z - was.z) * part,
      ux,
      uy,
      light: 1,
      struck: seen.struck,
      alive: seen.alive && {
        since: seen.alive.since,
        moving: seen.alive.moving,
        stride: body === this.me ? this.stride : 0,
        action: action && (action.id === 'hide' ? { motion: 'hide', at: at * 2 } : { motion: action.id.split('.').at(-1)!, at }),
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
    const far = 2.4 + Math.max(width, depth, height) * 1.75 + (this.options.compare ? 1.4 : 0);
    const middle = height / 2 + 0.1;
    const flat = Math.cos(up) * far;
    this.stage.freeCamera = {
      from: [feet.x + Math.sin(around) * flat, middle + Math.sin(up) * far, feet.y + Math.cos(around) * flat],
      to: [feet.x, middle, feet.y],
      fieldOfView: 38,
    };
  }

  private mark() {
    this.marks.clear();
    if (!this.options.reach) return;
    const { width, depth, height } = this.size;
    const box = new LineSegments(new EdgesGeometry(new BoxGeometry(width, height, depth)), BLUE);
    box.position.set(this.me?.x ?? MIDDLE, (this.me?.z ?? 0) + height / 2, this.me?.y ?? MIDDLE);
    if (this.me) box.rotation.y = Math.atan2(this.me.ux, this.me.uy);
    this.marks.add(box);
    const which = this.doing?.move === 'skill' ? 'skill' : 'attack';
    for (const phase of (characters[this.id] as Partial<Furniture>)?.[which]?.phases ?? []) {
      for (const ref of phase.each ?? []) {
        const area = (ref.with as { area?: Area } | undefined)?.area;
        if (area) this.markArea(area, (phase.dash ?? 0) * phase.seconds);
      }
    }
  }

  private markArea(area: Area, run: number) {
    let shape: BufferGeometry;
    let ahead = 0;
    if (area.kind === 'around') {
      shape = new PlaneGeometry(this.size.width + area.grow * 2, this.size.depth + area.grow * 2 + run);
      ahead = run / 2;
    } else {
      const half = area.kind === 'cone' ? Math.acos(area.cosine) : area.to;
      shape = new CircleGeometry(area.kind === 'cone' ? area.range : area.length, 32, -Math.PI / 2 - half, half * 2);
    }
    const mesh = new Mesh(shape.rotateX(-Math.PI / 2), RED);
    mesh.position.set(MIDDLE, 0.02, MIDDLE + ahead);
    this.marks.add(mesh);
  }

  dispose() {
    cancelAnimationFrame(this.request);
    this.stage.dispose();
  }
}

type Area = { kind: 'cone'; range: number; cosine: number } | { kind: 'around'; grow: number } | { kind: 'sweep'; length: number; to: number };
const BLUE = new LineBasicMaterial({ color: '#2f6bff' });
const RED = new MeshBasicMaterial({ color: '#ff5a4d', transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide });
