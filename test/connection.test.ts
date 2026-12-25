import { Packr } from 'msgpackr';
import type { ClientMessage, ServerMessage } from 'furnicrazy-core/protocol';
import { CORE_VERSION } from 'furnicrazy-core/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const packr = new Packr({ useRecords: false });

/** The other end of every connection the page opens. */
class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  said: ClientMessage[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: ArrayBuffer }) => void) | null = null;
  constructor() {
    FakeSocket.all.push(this);
  }
  accept() {
    this.readyState = 1;
    this.onopen?.();
  }
  say(message: ServerMessage) {
    const data = packr.pack(message);
    this.onmessage?.({ data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer });
  }
  send = (data: Uint8Array) => void this.said.push(packr.unpack(data) as ClientMessage);
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
}
const last = () => FakeSocket.all.at(-1)!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  FakeSocket.all = [];
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ core: CORE_VERSION })));
  const held = new Set<string>();
  const request = async (name: string, _: unknown, use: (lock: object | null) => unknown) => {
    const isFree = !held.has(name);
    if (isFree) held.add(name);
    await use(isFree ? {} : null);
  };
  vi.stubGlobal('navigator', { locks: { request } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function join(room?: string) {
  const { Connection } = await import('../src/net/connection.ts');
  const states: string[] = [];
  const ends: string[] = [];
  const seated: boolean[] = [];
  const link = new Connection('x', room, undefined, {
    message: () => {},
    state: (s) => states.push(s),
    closed: (why) => ends.push(why),
    seated: (isNew) => seated.push(isNew),
  });
  await vi.advanceTimersByTimeAsync(10);
  return { link, states, ends, seated };
}
const welcome = (seat = 'my seat'): ServerMessage => ({ t: 'welcome', room: 'ABCDE', seat, you: 1 });
const phase = (p: 'lobby' | 'match'): ServerMessage => ({
  t: 'room',
  phase: p,
  players: [],
  settings: {},
  pick: 'sofa',
  ownHouse: null,
  ownNumbers: null,
  waiting: false,
});

it('notices when nothing comes any more, sooner during a match, and takes the same place again', async () => {
  const { states, seated } = await join();
  last().accept();
  last().say(welcome());
  last().say(phase('lobby'));
  // The server says something every ten seconds.
  for (let i = 0; i < 6; i++) {
    await vi.advanceTimersByTimeAsync(10_000);
    last().say(phase('lobby'));
  }
  expect(FakeSocket.all).toHaveLength(1);
  last().say({ t: 'start' } as ServerMessage);
  await vi.advanceTimersByTimeAsync(4600);
  expect(states.at(-1)).toBe('retrying');
  await vi.advanceTimersByTimeAsync(500);
  const [first, second] = FakeSocket.all;
  expect(FakeSocket.all).toHaveLength(2);
  second!.accept();
  second!.say(welcome());
  expect(second!.said[0]).toMatchObject({ t: 'hello', seat: 'my seat' });
  expect(seated).toEqual([true, false]);
  // What the old one still says ends nothing.
  first!.say({ t: 'bye', why: 'replaced' });
  expect(states.at(-1)).toBe('open');
});

it('stops asking at once when nobody can come in now, and says why', async () => {
  const asked = vi.fn();
  for (const [answer, why] of [
    [() => new Response(JSON.stringify({ core: CORE_VERSION, closed: 'used_up' })), 'used_up'],
    [() => new Response(null, { status: 429 }), 'busy'],
  ] as const) {
    asked.mockClear();
    vi.stubGlobal('fetch', async () => (asked(), answer()));
    const { ends, states } = await join('ABCDE');
    await vi.advanceTimersByTimeAsync(10_000);
    expect([ends, states.at(-1), asked.mock.calls.length, FakeSocket.all.length]).toEqual([[why], 'closed', 1, 0]);
  }
});

it('gives up at last, and pressing the button then leads back to the same place', async () => {
  const { ends } = await join();
  last().accept();
  last().say(welcome());
  last().close();
  for (let i = 0; i < 12; i++) await vi.advanceTimersByTimeAsync(10_000);
  expect(ends).toEqual(['unreachable']);
  const again = await join('ABCDE');
  last().accept();
  expect(last().said[0]).toMatchObject({ t: 'hello', room: 'ABCDE', seat: 'my seat' });
  last().say(welcome());
  expect(again.seated).toEqual([false]);
  again.link.leave();
}); // prettier-ignore
