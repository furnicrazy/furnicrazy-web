import {
  compileScene,
  Computer,
  createMatch,
  facingToStep,
  sceneSchema,
  standings,
  step,
  viewOf,
  wholeView,
  type Intent,
  type Rules,
  type SceneFile,
  type World,
} from 'furnicrazy-core';
import {
  houseFor,
  makeRules,
  modeFor,
  objectRules,
  practiceHouse,
  PUBLISHED,
  readyFurniture,
  practiceSettings,
  type Numbers,
  type SettingValue,
} from 'furnicrazy-core/content';
import type { ClientMessage, ServerMessage, SlimSnapshot, Snapshot, WireBody } from 'furnicrazy-core/protocol';

import { words } from '../words/index.ts';

const AFTERMATH_SECONDS = 2;
const QUIET_SECONDS = 5;

type Input = Extract<ClientMessage, { t: 'in' }>;

/** What a match in this page says: the same as the server, but snapshots in full, as nothing has to be sent. `decoy`: the player has just hit one. */
export type Told = Exclude<ServerMessage, SlimSnapshot> | Snapshot | { t: 'decoy' };

/** What is played with instead of what comes with the game. */
export interface Own {
  house?: SceneFile | null;
  numbers?: Numbers | null;
}

/** Whoever practises is left some time to try things out. */
const BOLDNESS = 0.3;

/** A match in this page alone, spoken to through the same messages as a match on the server. */
export class Practice {
  private readonly rules: Rules;
  private readonly world: World;
  private readonly me: number;
  private readonly others: [body: number, computer: Computer][];
  private readonly hear: (message: Told) => void;
  private inputs: Input[] = [];
  private ack = 0;
  private known = new Set<number>();
  /** The numbers of the computers. */
  readonly names: ReadonlyMap<number, string>;
  private sinceEnd = 0;
  private quietUntil = 0;

  /** Without a kind nobody plays: the whole house is shown, for looking on. */
  constructor(kind: string | null, hear: (message: Told) => void, settings: Record<string, SettingValue> = {}, own: Own = {}) {
    this.hear = hear;
    const mode = modeFor({ ...practiceSettings(), ...settings });
    const seed = Math.floor(Math.random() * 2 ** 31);
    const file = own.house ?? houseFor(String(settings.house ?? practiceHouse.scene.id), seed, readyFurniture().length + 1);
    const numbers = own.numbers ?? PUBLISHED;
    this.rules = makeRules(mode, numbers);
    const kinds = readyFurniture();
    const scene = compileScene(sceneSchema.parse(file), objectRules);
    const { world, seats } = createMatch(scene, this.rules, kind ? [kind, ...kinds] : kinds, kinds, seed);
    this.world = world;
    Computer.prepare(world);
    this.me = kind ? seats[0]! : -1;
    // They leave each other alone as long as the player is there, so that there is always somebody to practise with; then they
    // play it out among themselves. Where nobody plays, they only walk about.
    const temper = { boldness: kind ? BOLDNESS : 0, spares: (id: number) => id !== this.me && this.isIn };
    this.others = seats.filter((id) => id !== this.me).map((id, i) => [id, new Computer(seed + i, temper)]);
    this.names = new Map(this.others.map(([id], i) => [id, String(i + 1)]));
    hear({ t: 'start', scene: file, mode: mode.id, seconds: mode.seconds, numbers, hz: world.hz, ticksPerSnapshot: 1, left: this.players });
  }

  /** Whether the player is not out for good. */
  private get isIn() {
    return this.world.bodies.some((b) => b.id === this.me) || this.world.repairs.some((r) => r.body.id === this.me);
  }

  /** How many are left, the player included. */
  get players() {
    return this.world.bodies.filter((b) => b.actor).length + this.world.repairs.length;
  }

  input = (message: Input) => void this.inputs.push(message);

  tick() {
    const { world } = this;
    if (world.over) return this.end();
    const intents = new Map<number, Intent>();
    const input = this.inputs.shift();
    if (input) {
      this.ack = input.seq;
      const { mx, my, press, use } = input;
      intents.set(this.me, { mx, my, press, use });
    }
    for (const [id, computer] of this.others) {
      const body = world.bodies.find((b) => b.id === id);
      if (body) intents.set(id, computer.next(world, this.rules, body));
    }
    step(world, this.rules, intents);
    this.explain();
    this.tell();
  }

  /** Hitting a decoy achieves nothing, which is hard to tell from missing until one knows. */
  private explain() {
    const { world } = this;
    const hits = world.bodies.find((b) => b.id === this.me)?.actor?.action?.hits ?? {};
    const isDecoy = world.bodies.some((b) => !b.actor && !b.npc && b.hitTick === world.tick && b.id in hits);
    if (!isDecoy || world.tick < this.quietUntil) return;
    this.quietUntil = world.tick + QUIET_SECONDS * world.hz;
    this.hear({ t: 'decoy' });
  }

  /** The last hit is shown for a moment before the results are. */
  private end() {
    if (++this.sinceEnd !== AFTERMATH_SECONDS * this.world.hz) return;
    const places = standings(this.world, this.rules).map(({ body, ...how }) => ({
      ...how,
      player: body === this.me ? 0 : body,
      computer: body !== this.me,
      name: this.names.get(body) ?? words.you,
    }));
    this.hear({ t: 'over', places });
  }

  private tell() {
    const { world, rules } = this;
    const body = world.bodies.find((b) => b.id === this.me);
    const repair = world.repairs.find((r) => r.body.id === this.me);
    const eyes = body ?? repair?.body;
    const view = eyes && viewOf(world, rules, eyes);
    const { bodies, thrown } = view ?? wholeView(world);
    const on = [...bodies, ...thrown].map(({ key, ...looks }): WireBody => ({ id: key, ...looks }));
    const ids = new Set(on.map((b) => b.id));
    const off = [...this.known].filter((id) => !ids.has(id));
    this.known = ids;
    const debris = (view ? view.debris : world.debris).map(({ kind, x, y, z, ux, uy }) => ({ kind, x, y, z, facing: facingToStep(ux, uy) }));
    const movers = (view ? view.movers : world.movers).map(({ id, open, opening }): [string, number, boolean] => [id, open, opening]);
    this.hear({
      t: 'snap',
      tick: world.tick,
      ack: this.ack,
      spare: 0,
      me: eyes ? structuredClone(eyes) : null,
      back: repair ? Math.max(0, repair.back - world.tick) / world.hz : null,
      broke: world.broke[this.me] ?? 0,
      on,
      off,
      debris,
      movers,
    });
    const left = this.players;
    for (const e of world.events)
      if (e.type === 'eliminated') this.hear({ t: 'out', player: e.body === this.me ? 0 : e.body, left, yours: e.by.includes(this.me) });
  }
}
