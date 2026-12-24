import {
  compileScene,
  createMatch,
  facingToStep,
  describe,
  sceneSchema,
  step,
  viewOf,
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
import type { ClientMessage, ServerMessage, WireBody } from 'furnicrazy-core/protocol';

const AFTERMATH_SECONDS = 2;
const QUIET_SECONDS = 5;

type Input = Extract<ClientMessage, { t: 'in' }>;

/** What is played with instead of what comes with the game. */
export interface Own {
  house?: SceneFile | null;
  numbers?: Numbers | null;
}

/** Somebody to practise with: wanders about, hides for a while, hits the player who comes close. They leave each other alone. */
class Wanderer {
  private until = 2 + Math.random() * 6;
  private awake = false;
  private way: Intent = { mx: 0, my: 0 };

  next(world: World, body: number, player: number): Intent {
    const now = world.tick / world.hz;
    const me = world.bodies.find((b) => b.id === body)!;
    if (now > this.until) {
      this.awake = !this.awake;
      this.until = now + 4 + Math.random() * (this.awake ? 5 : 3);
      if (!this.awake) return { mx: 0, my: 0, press: 'hide' };
      this.turn();
    }
    if (!this.awake) return { mx: 0, my: 0 };
    if (Math.random() < 0.02) this.turn();
    const near = world.bodies.some((b) => b.id === player && !b.actor!.hidden && Math.hypot(b.x - me.x, b.y - me.y) < 1.8);
    return near && Math.random() < 0.03 ? { ...this.way, press: 'attack' } : this.way;
  }

  private turn() {
    const angle = Math.random() * 2 * Math.PI;
    this.way = { mx: Math.cos(angle), my: Math.sin(angle) };
  }
}

/** A match in this page alone, spoken to through the same messages as a match on the server. */
export class Practice {
  private readonly rules: Rules;
  private readonly world: World;
  private readonly me: number;
  private readonly others: [body: number, wanderer: Wanderer][];
  private readonly hear: (message: ServerMessage) => void;
  private inputs: Input[] = [];
  private ack = 0;
  private known = new Set<number>();
  private told = 0;
  private readonly names: Map<number, string>;
  private sinceEnd = 0;
  private quietUntil = 0;

  /** Without a kind nobody plays: the whole house is shown, for looking on. */
  constructor(kind: string | null, hear: (message: ServerMessage) => void, settings: Record<string, SettingValue> = {}, own: Own = {}) {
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
    this.me = kind ? seats[0]! : -1;
    this.others = seats.filter((id) => id !== this.me).map((id) => [id, new Wanderer()]);
    this.names = new Map(this.others.map(([id], i) => [id, `對手 ${i + 1}`]));
    hear({ t: 'start', scene: file, mode: mode.id, seconds: mode.seconds, numbers, hz: world.hz, ticksPerSnapshot: 1 });
  }

  /** How many are left, the player included. */
  get players() {
    return this.world.bodies.filter((b) => b.actor).length;
  }

  input = (message: Input) => void this.inputs.push(message);

  tick() {
    const { world } = this;
    if (world.winners) return this.end();
    const intents = new Map<number, Intent>();
    const input = this.inputs.shift();
    if (input) {
      this.ack = input.seq;
      const { mx, my, press, use } = input;
      intents.set(this.me, { mx, my, press, use });
    }
    for (const [id, wanderer] of this.others) if (world.bodies.some((b) => b.id === id)) intents.set(id, wanderer.next(world, id, this.me));
    step(world, this.rules, intents);
    this.explain();
    this.tell();
  }

  /** Hitting a decoy achieves nothing, which is hard to tell from missing until one knows. */
  private explain() {
    const { world } = this;
    const hits = world.bodies.find((b) => b.id === this.me)?.actor?.action?.hits ?? {};
    const isFake = world.bodies.some((b) => !b.actor && !b.npc && b.hitTick === world.tick && b.id in hits);
    if (!isFake || world.tick < this.quietUntil) return;
    this.quietUntil = world.tick + QUIET_SECONDS * world.hz;
    this.hear({ t: 'chat', from: '', text: '這件是假的，打不壞，只會被推開。會長眼睛的才是對手。', dead: false });
  }

  /** The last hit is shown for a moment before the results are. */
  private end() {
    if (++this.sinceEnd !== AFTERMATH_SECONDS * this.world.hz) return;
    const { winners, out, debris, bodies } = this.world;
    const kindOf = (id: number) => (debris.find((d) => d.id === id) ?? bodies.find((b) => b.id === id))!.kind;
    let place = 1;
    const places = [...out, winners!.filter((id) => !out.flat().includes(id))]
      .reverse()
      .filter((group) => group.length > 0)
      .flatMap((group) => {
        const shared = group.map((id) => ({ player: id === this.me ? 0 : id, name: this.names.get(id) ?? '你', kind: kindOf(id), place }));
        place += group.length;
        return shared;
      });
    this.hear({ t: 'over', places });
  }

  private tell() {
    const { world, rules } = this;
    const body = world.bodies.find((b) => b.id === this.me);
    const view = body && viewOf(world, rules, body);
    const seen = view ? view.bodies : world.bodies.map((b) => describe(world, rules, b));
    const on = seen.map(({ key, ...looks }): WireBody => ({ id: key, ...looks }));
    const ids = new Set(on.map((b) => b.id));
    const off = [...this.known].filter((id) => !ids.has(id));
    this.known = ids;
    const debris = (view ? view.debris : world.debris).map(({ kind, x, y, z, ux, uy }) => ({ kind, x, y, z, facing: facingToStep(ux, uy) }));
    const movers = (view ? view.movers : world.movers).map(({ id, open, opening }): [string, number, boolean] => [id, open, opening]);
    this.hear({ t: 'snap', tick: world.tick, ack: this.ack, spare: 0, me: body ? structuredClone(body) : null, on, off, debris, movers });
    const out = world.out.flat();
    const left = world.bodies.filter((b) => b.actor).length;
    for (const id of out.slice(this.told)) this.hear({ t: 'out', player: id === this.me ? 0 : id, left });
    this.told = out.length;
  }
}
