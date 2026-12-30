import {
  beyond,
  blockersFor,
  canSee,
  compileScene,
  createWorld,
  eyeOf,
  facingToStep,
  isCovered,
  isSafe,
  isUnder,
  makeBody,
  panelOf,
  sceneSchema,
  stepToFacing,
  step,
  storeyOf,
  withoutEnd,
  type Blocker,
  type Body,
  type Intent,
  type Rules,
  type Scene,
  type World,
} from 'furnicrazy-core';
import { makeRules, modeById, objectRules } from 'furnicrazy-core/content';
import type { ClientMessage, ServerMessage, Snapshot, WireBody } from 'furnicrazy-core/protocol';
import type { Drawn, Frame } from '../render/frame.ts';
import { mainColour } from '../render/looks.ts';
import { Ears } from './noises.ts';

type Start = Extract<ServerMessage, { t: 'start' }>;
type Input = Extract<ClientMessage, { t: 'in' }>;

/** Others are shown this far in the past, so that there is always a later position to move towards. */
const DELAY_SECONDS = 0.12;
/** Whatever comes into sight all at once, such as behind a door, comes out of the dark this fast; what is lost goes faster. */
const COME_SECONDS = 0.3;
const GO_SECONDS = 0.15;
/** Inputs without an answer that are still replayed; beyond that the connection is as good as gone. */
const MOST_PENDING = 45;
/** A correction of more than this many metres is shown at once instead of smoothly. */
const JUMP = 1.2;
const FREE_CAMERA_SPEED = 7;
/** So far from the edge of a floor, metres, there is more to see than what lies beyond it. */
const FROM_EDGE = 1.5;
/** Whoever cannot be hurt yet goes dark and bright again so many times a second: easy to see, and slow enough for sensitive eyes. */
const BLINKS = 2.5;
/** How much faster the own clock runs while inputs reach the server too late. */
const HURRY = 1.03;
/** How much slower it runs for every input that waits needlessly. */
const SLOWER = 0.03;
const MOST_SLOWER = 0.08;

/**
 * Numbers every input of this page, whatever match it is for. A match that is joined again goes on counting: the server
 * takes only what comes after the last one, and something from before the connection was lost may still arrive.
 */
let lastInput = 0;

interface Track {
  id: number;
  samples: { tick: number; body: WireBody }[];
  since: number;
  lostAt: number | null;
  stride: number;
  last: { x: number; y: number } | null;
}

/** Where whoever looks on begins: over the floor nearest to the middle, as some houses lie around a court. */
function lookOut({ size, storeys, surfaces }: Scene) {
  const [mx, my] = [size[0] / 2, size[1] / 2];
  const places = surfaces
    .filter((s) => s.top === storeys[0] && !s.id.endsWith('.top'))
    .map(({ area: [x0, y0, x1, y1] }) => {
      const within = (v: number, low: number, high: number) =>
        Math.min(Math.max(v, low + Math.min(FROM_EDGE, (high - low) / 2)), high - Math.min(FROM_EDGE, (high - low) / 2));
      return { x: within(mx, x0, x1), y: within(my, y0, y1), z: storeys[0]! };
    })
    .toSorted((a, b) => Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my));
  return places[0] ?? { x: mx, y: my, z: 0 };
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * One match as this player knows it. Own furniture answers at once: the same rules run here on the inputs the server
 * has not confirmed yet. Everything else is shown as the server told it, a moment late.
 */
export class MatchClient {
  readonly scene: Scene;
  readonly rules: Rules;
  /** Holds the fixed house, own furniture, and what is in sight of others. */
  private readonly world: World;
  private readonly send: (message: Input) => void;
  private readonly start: Start;
  private readonly tracks = new Map<number, Track>();
  private me: Body | null = null;
  /** Own furniture as it was when it broke, for as long as it is being repaired. */
  private broken: Body | null = null;
  private before = { x: 0, y: 0, z: 0 };
  private slip = { x: 0, y: 0, z: 0 };
  private stride = 0;
  private pending: Input[] = [];
  private isCutOff = false;
  private latest: Snapshot | null = null;
  private shownTick = 0;
  private seconds = 0;
  private roaming = { x: 0, y: 0, z: 0 };
  private wish: Intent = { mx: 0, my: 0 };
  /** How far every attack goes beyond the front of whoever uses it, by the id of the action. */
  private readonly reaches = new Map<string, number>();
  readonly ears: Ears;

  constructor(start: Start, send: (message: Input) => void) {
    this.start = start;
    this.send = send;
    // When the match ends and who has how many points is for the server to say; here only one player is known at all.
    this.rules = withoutEnd(makeRules(modeById(start.mode), start.numbers));
    this.scene = compileScene(sceneSchema.parse(start.scene), objectRules);
    this.world = createWorld(this.scene, 0);
    this.world.hz = start.hz;
    this.roaming = lookOut(this.scene);
    this.ears = new Ears(start.hz, (id) => {
      const mover = this.world.movers.find((m) => m.id === id);
      return { x: mover?.homeX ?? 0, y: mover?.homeY ?? 0 };
    });
  }

  get ready() {
    return this.latest !== null;
  }
  /** Own furniture as predicted, or null once it is broken. */
  get self() {
    return this.me;
  }
  /** Seconds until own furniture is repaired, or null if it is not being repaired. */
  get back() {
    return this.latest?.back ?? null;
  }
  /** Seconds for which nothing can hurt own furniture. */
  get safe() {
    return this.me && isSafe(this.world, this.me) ? (this.me.actor!.safeUntil - this.world.tick) / this.hz : 0;
  }
  get hz() {
    return this.start.hz;
  }
  /** Points so far. Those for being whole at the end come at the end. */
  get points() {
    return (this.latest?.broke ?? 0) * this.rules.mode.points.broke;
  }
  /** What own furniture lies beneath: all of it, some of it, or nothing. */
  get cover(): 'whole' | 'part' | 'none' {
    const { me } = this;
    if (!me?.low) return 'none';
    const above = this.above(me);
    return above.length === 0 ? 'none' : above.some((b) => isCovered(me, b)) ? 'whole' : 'part';
  }
  private above = (body: Body) => this.world.bodies.filter((b) => b !== body && isUnder(body, b));

  /** Seconds that a match without a limit may still last because other rooms wait, as the server last told; null while none does. */
  limit: number | null = null;
  /** Seconds until the match is over, or null if it has no limit. */
  get secondsLeft() {
    const { seconds } = this.start;
    return seconds === null ? this.limit : Math.max(0, seconds - (this.latest?.tick ?? 0) / this.hz);
  }
  /** Length of the next tick. A little off while too many or too few inputs wait on the server, until that is even again. */
  get tickSeconds() {
    const spare = this.latest?.spare ?? 0;
    const pace = spare < 0 ? HURRY : 1 - Math.min(MOST_SLOWER, Math.max(0, spare - 1) * SLOWER);
    return 1 / (this.hz * pace);
  }

  /** The connection is lost. If it comes back, a match client of its own goes on, and nothing of this one may get in its way. */
  cutOff() {
    this.isCutOff = true;
  }

  receive(snapshot: Snapshot) {
    this.latest = snapshot;
    for (const body of snapshot.on) this.note(body, snapshot.tick);
    this.ears.snapshot(snapshot);
    for (const id of snapshot.off) {
      const track = this.tracks.get(id);
      if (track) track.lostAt = this.seconds;
    }
    this.pending = this.pending.filter((i) => i.seq > snapshot.ack).slice(-MOST_PENDING);
    this.predictAgain(snapshot);
  }

  private note(body: WireBody, tick: number) {
    let track = this.tracks.get(body.id);
    this.ears.other(track?.samples.at(-1)?.body, body, tick);
    if (!track || track.lostAt !== null) {
      track = { id: body.id, samples: [], since: this.seconds, lostAt: null, stride: 0, last: null };
      this.tracks.set(body.id, track);
    }
    // Only changes are sent. If it had been standing still, it stood still until just before this one.
    const last = track.samples.at(-1);
    const previous = tick - this.start.ticksPerSnapshot;
    if (last && last.tick < previous) track.samples.push({ tick: previous, body: { ...last.body } });
    track.samples.push({ tick, body });
    if (track.samples.length > 12) track.samples.shift();
  }

  /** Takes over what the server says and runs the unanswered inputs on top of it. */
  private predictAgain(snapshot: Snapshot) {
    const old = this.me && { x: this.me.x, y: this.me.y, z: this.me.z };
    for (const [id, open, opening] of snapshot.movers) {
      const mover = this.world.movers.find((m) => m.id === id);
      if (!mover) continue;
      mover.open = open;
      mover.opening = opening;
      const panel = panelOf(this.world, mover);
      panel.x = mover.homeX + mover.travelX * open;
      panel.y = mover.homeY + mover.travelY * open;
    }
    if (this.me && !snapshot.me) this.roaming = { x: this.me.x, y: this.me.y, z: this.me.z };
    const own = snapshot.me && structuredClone(snapshot.me);
    this.broken = snapshot.back === null ? null : own;
    this.me = snapshot.back === null ? own : null;
    if (this.broken) this.pending = [];
    this.world.tick = snapshot.tick;
    this.world.bodies = [...this.tracks.values()].flatMap((t) => (t.lostAt === null ? (this.standIn(t) ?? []) : []));
    // Whatever is thrown here is only a guess, and the server tells where it is.
    this.world.thrown = [];
    if (!this.me) return;
    this.world.bodies.push(this.me);
    // Whoever is where something taller is has gone beneath it, or the two would have pushed each other away.
    for (const body of this.world.bodies) {
      if (body === this.me || body.low) continue;
      body.low = true;
      body.low = this.above(body).length > 0;
    }
    for (const input of this.pending) this.runStep(input);
    if (!old) {
      this.slip = { x: 0, y: 0, z: 0 };
      this.before = { x: this.me.x, y: this.me.y, z: this.me.z };
      return;
    }
    const off = { x: old.x - this.me.x, y: old.y - this.me.y, z: old.z - this.me.z };
    this.before = { x: this.before.x - off.x, y: this.before.y - off.y, z: this.before.z - off.z };
    this.slip = { x: this.slip.x + off.x, y: this.slip.y + off.y, z: this.slip.z + off.z };
    if (Math.hypot(this.slip.x, this.slip.y) > JUMP) this.slip = { x: 0, y: 0, z: 0 };
  }

  /** Others take part in the prediction as things that can be pushed. What has been thrown is nothing to bump into. */
  private standIn(track: Track): Body | null {
    const { kind, x, y, z, facing, alive } = track.samples.at(-1)!.body;
    if (!this.rules.kinds[kind]) return null;
    const body = makeBody(this.rules.kinds[kind], track.id, x, y, z, 'unknown', stepToFacing(facing), null);
    const phase = alive?.action && this.rules.actions[alive.action.id]?.phases[alive.action.phase];
    body.low = phase?.under === true;
    return body;
  }

  private runStep({ mx, my, press, use }: Intent) {
    step(this.world, this.rules, new Map([[this.me!.id, { mx, my, press, use }]]));
  }

  /** One tick of the player's own time. */
  tick(intent: Intent) {
    this.wish = intent;
    if (!this.me && !this.broken && intent.press === 'jump') this.otherStorey();
    this.ears.self(this.me);
    if (!this.me || !this.latest || this.isCutOff) return;
    const input: Input = { t: 'in', seq: ++lastInput, ...intent };
    this.send(input);
    this.pending.push(input);
    this.before = { x: this.me.x, y: this.me.y, z: this.me.z };
    this.runStep(intent);
    const { actor, x, y } = this.me;
    this.stride = !actor || actor.hidden ? 0 : this.stride + Math.hypot(x - this.before.x, y - this.before.y);
  }

  /** What to draw now. `part` is how much of the current tick has passed. */
  frame(seconds: number, part: number): Frame {
    this.seconds += seconds;
    this.follow(seconds);
    const settle = Math.exp(-seconds * 10);
    this.slip = { x: this.slip.x * settle, y: this.slip.y * settle, z: this.slip.z * settle };

    const me = this.me;
    const at = me
      ? {
          x: mix(this.before.x, me.x, part) + this.slip.x,
          y: mix(this.before.y, me.y, part) + this.slip.y,
          z: mix(this.before.z, me.z, part) + this.slip.z,
        }
      : this.broken
        ? { x: this.broken.x, y: this.broken.y, z: this.broken.z }
        : this.roam(seconds);
    const eyes = me ?? this.broken;
    const others = this.others();
    const bodies = me ? [...others, this.ownDrawn(me, at)] : [...others];
    for (const d of this.latest?.debris ?? []) {
      const [ux, uy] = stepToFacing(d.facing);
      bodies.push({ key: `debris:${d.x},${d.y}`, look: 'shards', x: d.x, y: d.y, z: d.z, ux, uy, light: 1, tint: mainColour(d.kind) });
    }
    const movers = new Map(this.world.movers.map((m) => [m.id, m.open]));
    const storey = storeyOf(this.world.storeys, eyes ? eyes.z : at.z);
    const shown = eyes ? bodies : bodies.filter((b) => storeyOf(this.world.storeys, b.z) === storey);
    return { feet: at, storey, sight: eyes && this.sightFrom(eyes, at, others), bodies: shown, movers };
  }

  /** Keeps the time at which others are shown steadily behind the newest snapshot. */
  private follow(seconds: number) {
    if (!this.latest) return;
    const target = this.latest.tick - DELAY_SECONDS * this.hz;
    const gap = target - this.shownTick;
    if (Math.abs(gap) > this.hz / 2) this.shownTick = target;
    else this.shownTick += seconds * this.hz + (gap + this.start.ticksPerSnapshot / 2) * Math.min(1, seconds * 4);
  }

  /** Whoever is out can look at the other storeys too. */
  private otherStorey() {
    const { storeys } = this.world;
    this.roaming.z = storeys[(storeyOf(storeys, this.roaming.z) + 1) % storeys.length]!;
  }

  /** How many storeys the house has. */
  get storeys() {
    return this.world.storeys.length;
  }

  /** Whoever is out moves the picture with the same keys. */
  private roam(seconds: number) {
    const [width, depth] = this.scene.size;
    this.roaming.x = Math.min(width, Math.max(0, this.roaming.x + this.wish.mx * FREE_CAMERA_SPEED * seconds));
    this.roaming.y = Math.min(depth, Math.max(0, this.roaming.y + this.wish.my * FREE_CAMERA_SPEED * seconds));
    return { ...this.roaming };
  }

  /** The shadows of others fall from where they are drawn. What lies above throws none. */
  private sightFrom(me: Body, at: { x: number; y: number; z: number }, others: Drawn[]): Frame['sight'] {
    const { world, rules } = this;
    const eye = eyeOf({ ...me, ...at }, rules.kinds[me.kind]!);
    const above = new Set(this.above(me).map((b) => `body:${b.id}`));
    const outlines = others.flatMap(({ key, look, x, y, z, ux, uy }): Blocker[] => {
      const kind = above.has(key) ? undefined : rules.kinds[look];
      const long = Math.hypot(ux, uy) || 1;
      return kind ? [{ key, x, y, ux: ux / long, uy: uy / long, hx: kind.depth / 2, hy: kind.width / 2, r: 0, top: z + kind.height }] : [];
    });
    const known = blockersFor(world, rules, me, eye, outlines);
    const solids = new Map(world.solids.map((s) => [s.id, s]));
    const range = rules.kinds[me.kind]!.sight;
    const seenSolids = new Map<string, boolean>();
    const storey = storeyOf(world.storeys, me.z);
    for (const s of world.solids) {
      if (!s.blocksSight || s.storey !== storey || Math.hypot(s.x - eye.x, s.y - eye.y) > range * 3) continue;
      seenSolids.set(s.id, canSee(eye, range, { ...s, key: s.id }, known));
    }
    const blockers = known.map((b) => ({ ...b, stand: solids.get(b.key)?.stand ?? false, loose: !solids.has(b.key) }));
    return { eye, range, blockers, seenSolids };
  }

  private others(): Drawn[] {
    const list: Drawn[] = [];
    for (const [id, track] of this.tracks) {
      if (track.lostAt !== null && this.seconds - track.lostAt > GO_SECONDS) {
        this.tracks.delete(id);
        continue;
      }
      const drawn = this.drawnTrack(track);
      const come = Math.min(1, (this.seconds - track.since) / COME_SECONDS);
      const gone = track.lostAt === null ? 1 : 1 - (this.seconds - track.lostAt) / GO_SECONDS;
      drawn.light = come * Math.max(0, gone) * (track.samples[0]!.body.safe ? this.blink : 1);
      list.push(drawn);
    }
    return list;
  }

  private get blink() {
    return 0.6 + 0.4 * Math.cos(this.seconds * BLINKS * 2 * Math.PI);
  }

  private drawnTrack(track: Track): Drawn {
    const { samples } = track;
    while (samples.length > 2 && samples[1]!.tick <= this.shownTick) samples.shift();
    const a = samples[0]!;
    const b = samples[1] ?? a;
    const k = b.tick === a.tick ? 1 : Math.min(1, Math.max(0, (this.shownTick - a.tick) / (b.tick - a.tick)));
    const now = this.shownTick >= b.tick ? b : a;
    const secondsSince = (tick: number) => (Math.max(now.tick, this.shownTick) - tick) / this.hz;
    const x = mix(a.body.x, b.body.x, k);
    const y = mix(a.body.y, b.body.y, k);
    const [ax, ay] = stepToFacing(a.body.facing);
    const [bx, by] = stepToFacing(b.body.facing);
    if (track.last && now.body.alive) track.stride += Math.hypot(x - track.last.x, y - track.last.y);
    track.last = { x, y };
    const { alive, struck, kind } = now.body;
    return {
      key: `body:${track.id}`,
      look: kind,
      x,
      y,
      z: mix(a.body.z, b.body.z, k),
      ux: mix(ax, bx, k),
      uy: mix(ay, by, k),
      struck: struck === undefined ? undefined : secondsSince(struck),
      alive: alive && {
        since: secondsSince(alive.since),
        moving: alive.moving,
        stride: track.stride,
        action: alive.action && this.motionOf(kind, alive.action, secondsSince(alive.action.from)),
      },
      light: 1,
    };
  }

  /** `seconds`: since the phase began. */
  private motionOf(kind: string, action: { id: string; phase: number }, seconds: number) {
    if (this.rules.kinds[kind]!.npc) return { motion: action.id.split('.').at(-1)!, at: seconds };
    const def = this.rules.actions[action.id];
    if (!def || action.id === 'door.slide') return undefined;
    const length = def.phases[action.phase]?.seconds ?? 1;
    const at = action.phase + Math.min(1, seconds / length);
    // The clip for hiding spends its first half with open eyes.
    if (action.id.endsWith('.hide')) return { motion: 'hide', at: at * 2 };
    const motion = action.id.split('.').at(-1)!;
    if (motion === 'jump') return { motion, at, amp: this.rules.kinds[kind]!.hop };
    return { motion, at, reach: this.reachOf(kind, motion) };
  }

  private reachOf(kind: string, motion: string) {
    if (motion !== 'attack' && motion !== 'skill') return 0;
    const id = `${kind}.${motion}`;
    let reach = this.reaches.get(id);
    if (reach === undefined) this.reaches.set(id, (reach = beyond(this.rules, kind, motion)));
    return reach;
  }

  private ownDrawn(me: Body, at: { x: number; y: number; z: number }): Drawn {
    const actor = me.actor!;
    const running = actor.action;
    const [ux, uy] = stepToFacing(facingToStep(me.ux, me.uy));
    const struck = (this.world.tick - me.hitTick) / this.hz;
    const drawn: Drawn = {
      key: 'me',
      look: me.kind,
      ...at,
      ux,
      uy,
      light: this.safe > 0 ? this.blink : 1,
      own: true,
      through: this.cover !== 'none',
      struck: struck < 0.5 ? struck : undefined,
    };
    if (actor.hidden) return drawn;
    drawn.alive = {
      since: (this.world.tick - actor.revealedTick) / this.hz,
      moving: Math.hypot(me.x - this.before.x, me.y - this.before.y) > 1e-4,
      stride: this.stride,
      action: running ? this.motionOf(me.kind, running, running.ticks / this.hz) : undefined,
    };
    return drawn;
  }
}
