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
  demoHouse,
  houseById,
  makeRules,
  modeFor,
  objectRules,
  PUBLISHED,
  readyFurniture,
  usualSettings,
  type Numbers,
  type SettingValue,
} from 'furnicrazy-core/content';
import type { ClientMessage, ServerMessage, WireBody } from 'furnicrazy-core/protocol';

const AFTERMATH_SECONDS = 2;

type Input = Extract<ClientMessage, { t: 'in' }>;

/** What is played with instead of what comes with the game. */
export interface Own {
  house?: SceneFile | null;
  numbers?: Numbers | null;
}

/** Somebody to practise with: wanders about, hides for a while, hits what comes close. */
class Wanderer {
  private until = 2 + Math.random() * 6;
  private awake = false;
  private way: Intent = { mx: 0, my: 0 };

  next(world: World, body: number): Intent {
    const now = world.tick / world.hz;
    const me = world.bodies.find((b) => b.id === body)!;
    if (now > this.until) {
      this.awake = !this.awake;
      this.until = now + 4 + Math.random() * (this.awake ? 4 : 9);
      if (!this.awake) return { mx: 0, my: 0, press: 'hide' };
      this.turn();
    }
    if (!this.awake) return { mx: 0, my: 0 };
    if (Math.random() < 0.02) this.turn();
    const near = world.bodies.some((b) => b !== me && b.actor && !b.actor.hidden && Math.hypot(b.x - me.x, b.y - me.y) < 1.8);
    return near && Math.random() < 0.05 ? { ...this.way, press: 'attack' } : this.way;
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

  /** Without a kind nobody plays: the whole house is shown, for looking on. */
  constructor(kind: string | null, hear: (message: ServerMessage) => void, settings: Record<string, SettingValue> = {}, own: Own = {}) {
    this.hear = hear;
    const mode = modeFor({ ...usualSettings(), ...settings });
    const file = own.house ?? houseById(String(settings.house ?? demoHouse.id));
    const numbers = own.numbers ?? PUBLISHED;
    this.rules = makeRules(mode, numbers);
    const kinds = readyFurniture();
    const scene = compileScene(sceneSchema.parse(file), objectRules);
    const { world, seats } = createMatch(scene, this.rules, kind ? [kind, ...kinds] : kinds, kinds, Math.floor(Math.random() * 2 ** 31));
    this.world = world;
    this.me = kind ? seats[0]! : -1;
    this.others = seats.filter((id) => id !== this.me).map((id) => [id, new Wanderer()]);
    this.names = new Map(this.others.map(([id], i) => [id, `對手 ${i + 1}`]));
    hear({ t: 'start', scene: file, mode: mode.id, seconds: mode.seconds, numbers, hz: world.hz, ticksPerSnapshot: 1 });
  }

  input = (message: Input) => void this.inputs.push(message);

  tick() {
    const { world } = this;
    if (world.winners) return this.end();
    const intents = new Map<number, Intent>();
    const input = this.inputs.shift();
    if (input) {
      this.ack = input.seq;
      intents.set(this.me, input.press ? { mx: input.mx, my: input.my, press: input.press } : { mx: input.mx, my: input.my });
    }
    for (const [id, wanderer] of this.others) if (world.bodies.some((b) => b.id === id)) intents.set(id, wanderer.next(world, id));
    step(world, this.rules, intents);
    this.tell();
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
    const movers = (view ? view.movers : world.movers).map(({ id, open }): [string, number] => [id, open]);
    this.hear({ t: 'snap', tick: world.tick, ack: this.ack, spare: 0, me: body ? structuredClone(body) : null, on, off, debris, movers });
    const out = world.out.flat();
    const left = world.bodies.filter((b) => b.actor).length;
    for (const id of out.slice(this.told)) this.hear({ t: 'out', player: id === this.me ? 0 : id, left });
    this.told = out.length;
  }
}
