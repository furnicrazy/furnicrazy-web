import type { Intent, World } from 'furnicrazy-core';
import type { ClientMessage, ServerMessage, Snapshot, WireBody } from 'furnicrazy-core/protocol';
import { describe, expect, it } from 'vitest';
import { MatchClient } from '../src/play/match_client.ts';
import { Practice, type Told } from '../src/play/practice.ts';
import { Ears } from '../src/play/noises.ts';
import { ACTIONS, rebind, usualBindings } from '../src/play/keys.ts';

type Input = Extract<ClientMessage, { t: 'in' }>;
/** Tests count on the numbers in the files, whatever has been published since. */
const usualNumbers = { numbers: {} };

/** A client whose messages take `ticks` ticks each way. */
function delayed(ticks: number) {
  const down: [at: number, message: Told][] = [];
  const up: [at: number, message: Input][] = [];
  let now = 0;
  const practice = new Practice('pouf', (m) => down.push([now + ticks, structuredClone(m)]), {}, usualNumbers);
  const first = down.shift()![1] as Extract<ServerMessage, { t: 'start' }>;
  const client = new MatchClient(first, (m) => up.push([now + ticks, m]));
  const run = (intent: Intent, each: () => void = () => {}) => {
    now++;
    while (up.length > 0 && up[0]![0] <= now) practice.input(up.shift()![1]);
    practice.tick();
    while (down.length > 0 && down[0]![0] <= now) {
      const [, message] = down.shift()!;
      if (message.t === 'snap') client.receive(message);
    }
    client.tick(intent);
    client.frame(1 / 30, 1);
    each();
  };
  return { client, run, world: practice as unknown as { world: { bodies: { id: number; x: number; y: number }[] }; me: number } };
}

describe('own furniture', () => {
  it('answers in the same tick, however slow the connection', () => {
    const { client, run } = delayed(5);
    for (let i = 0; i < 30; i++) run({ mx: 0, my: 0 });
    const { x, y } = client.self!;
    let moved = false;
    for (const [mx, my] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      run({ mx, my });
      moved ||= Math.hypot(client.self!.x - x, client.self!.y - y) > 0.03;
    }
    expect(moved).toBe(true);
  });

  it('ends up where the server has it', () => {
    const { client, run, world } = delayed(4);
    const real = () => world.world.bodies.find((b) => b.id === world.me);
    for (let i = 0; i < 90; i++) run({ mx: Math.sign(Math.sin(i / 9)), my: Math.sign(Math.cos(i / 13)) });
    // Somebody else may push it just now, which the client only hears of later.
    for (let i = 0, still = 0; i < 600 && still < 15; i++) {
      const before = real()?.x;
      run({ mx: 0, my: 0 });
      if (!real()) return; // beaten by one of the others
      still = real()!.x === before ? still + 1 : 0;
    }
    expect(Math.hypot(client.self!.x - real()!.x, client.self!.y - real()!.y)).toBeLessThan(0.05);
  });

  it('runs a little slower while its inputs wait on the server, and faster while they come late', () => {
    let start!: Extract<ServerMessage, { t: 'start' }>;
    let snap!: Snapshot;
    const practice = new Practice('pouf', (m) => void (m.t === 'start' ? (start = m) : m.t === 'snap' && (snap = m)), {}, usualNumbers);
    practice.tick();
    const client = new MatchClient(start, () => {});
    const paceAt = (spare: number) => {
      client.receive({ ...snap, spare });
      return 1 / client.tickSeconds / client.hz;
    };
    expect(paceAt(0)).toBe(1);
    expect(paceAt(1)).toBe(1);
    expect(paceAt(3)).toBeLessThan(1);
    expect(paceAt(6)).toBeGreaterThan(0.9);
    expect(paceAt(-1)).toBeGreaterThan(1);
  });

  it('goes on counting its inputs in a match that is joined again, and is silent once the connection is lost', () => {
    let start!: Extract<ServerMessage, { t: 'start' }>;
    let snap!: Snapshot;
    const practice = new Practice('pouf', (m) => void (m.t === 'start' ? (start = m) : m.t === 'snap' && (snap = m)), {}, usualNumbers);
    practice.tick();
    const sent: number[] = [];
    const join = () => {
      const client = new MatchClient(start, (input) => sent.push(input.seq));
      client.receive(snap);
      return client;
    };
    const first = join();
    for (let i = 0; i < 5; i++) first.tick({ mx: 0, my: 0 });
    first.cutOff();
    for (let i = 0; i < 5; i++) first.tick({ mx: 1, my: 0 });
    expect(sent).toHaveLength(5);
    const second = join();
    second.tick({ mx: 0, my: 0 });
    expect(sent.at(-1)).toBe(sent[4]! + 1);
  });

  it('is drawn without leaps', () => {
    const { client, run } = delayed(4);
    let last: { x: number; y: number } | null = null;
    let furthest = 0;
    for (let i = 0; i < 15; i++) run({ mx: 0, my: 0 });
    for (let i = 0; i < 200; i++) {
      run({ mx: Math.sign(Math.sin(i / 20)), my: Math.sign(Math.cos(i / 31)) }, () => {
        const { feet } = client.frame(0, 1);
        if (last) furthest = Math.max(furthest, Math.hypot(feet.x - last.x, feet.y - last.y));
        last = feet;
      });
    }
    expect(furthest).toBeLessThan(0.4);
  });
});

describe('what can be heard', () => {
  it('goes on for as long as somebody goes on, although nothing more is told', () => {
    const ears = new Ears(30, () => ({ x: 0, y: 0 }));
    const crying: WireBody = { id: 7, kind: 'baby', x: 1, y: 2, z: 0, facing: 0, alive: { since: 0, moving: false, action: { id: 'baby.cry', phase: 0, from: 100 } } };
    const told = (tick: number, off: number[] = []) => ears.snapshot({ t: 'snap', tick, ack: 0, spare: 0, me: null, back: null, broke: 0, on: [], off, debris: [], movers: [] });
    ears.other({ ...crying, alive: undefined }, crying, 100);
    for (let tick = 100; tick < 400; tick += 2) told(tick);
    const heard = ears.take();
    expect(heard.length).toBeGreaterThan(4);
    expect(heard.length).toBeLessThan(12);
    told(400, [7]);
    for (let tick = 400; tick < 700; tick += 2) told(tick);
    expect(ears.take()).toEqual([]);
  });
}); // prettier-ignore

describe('keys', () => {
  it('change places, so that every action keeps one', () => {
    const changed = rebind(usualBindings(), 'attack', 'KeyX');
    expect([changed.attack, changed.skill]).toEqual(['KeyX', 'KeyZ']);
    expect(new Set(Object.values(changed)).size).toBe(ACTIONS.length);
    expect(rebind(changed, 'jump', 'Enter')).toEqual(changed);
  });
});

describe('practice', () => {
  /** Puts `target` right in front of the player, who attacks it once. */
  const hit = (isPlayer: boolean) => {
    const told: Told[] = [];
    const practice = new Practice('fridge', (m) => told.push(m), {}, usualNumbers);
    const { world, me } = practice as unknown as { world: World; me: number };
    const own = world.bodies.find((b) => b.id === me)!;
    const target = world.bodies.find((b) => b !== own && Boolean(b.actor) === isPlayer)!;
    Object.assign(own, { x: 8, y: 6.4, z: 0, support: 'living', ux: 1, uy: 0 });
    Object.assign(target, { x: 8.85, y: 6.4, z: 0, support: 'living' });
    world.bodies = world.bodies.filter((b) => b === own || b === target || Math.hypot(b.x - 8, b.y - 6.4) > 3);
    practice.input({ t: 'in', seq: 1, mx: 0, my: 0, press: 'attack' });
    for (let i = 0; i < 30; i++) practice.tick();
    return { told, isStanding: world.bodies.includes(target) };
  };
  it('lets an opponent be broken with one hit', () => {
    const { told, isStanding } = hit(true);
    expect(isStanding).toBe(false);
    expect(told.some((m) => m.t === 'out')).toBe(true);
  });
  it('says so when what was hit is a decoy', () => {
    const { told, isStanding } = hit(false);
    expect(isStanding).toBe(true);
    expect(told.filter((m) => m.t === 'decoy')).toHaveLength(1);
  });
});
