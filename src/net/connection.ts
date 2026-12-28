import { Packr } from 'msgpackr';
import { CORE_VERSION, HOUSE_BYTES, PROTOCOL, type ClientMessage, type Farewell, type ServerMessage, type ServerVersion } from 'furnicrazy-core/protocol';
import { freeSeat, keepSeat } from './seats.ts';
import { server, WAKING_SECONDS } from './server.ts';

const packr = new Packr({ useRecords: false });
const RETRY_SECONDS = [0.5, 1, 2, 4, 8, 8, 8, 8];
/**
 * A connection can go silent without the browser noticing. During a match something comes many times a second, in a room every
 * ten seconds, and a new connection is answered at once. After longer than this it counts as lost.
 */
const SILENCE_SECONDS = { match: 3, room: 25, opening: 8 };
const LOOK_MS = 1000;

/** Why it ended. `updating`: the page is newer than the server, which will follow in a few minutes. */
export type End = Farewell | 'unreachable' | 'updating';
export type State = 'waking' | 'open' | 'retrying' | 'closed';
interface Handlers {
  message(message: ServerMessage): void;
  state(state: State): void;
  /** In a room; `isNew` unless it is the place from before. */
  seated(isNew: boolean): void;
  /** The end; no more attempts are made. */
  closed(why: End): void;
}

/** Whether version `a` came before `b`. */
export function isOlder(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const at = x!.findIndex((n, i) => n !== y![i]);
  return at >= 0 && x![at]! < (y![at] ?? 0);
}

/** Waits until the server answers, waking it if need be. Returns why nobody can play now, if so. */
async function wake(): Promise<End | null> {
  const until = performance.now() + WAKING_SECONDS * 1000;
  while (performance.now() < until) {
    try {
      const response = await fetch(new URL('/version', server), { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
      // A server from before this could be asked.
      if (response.status === 404) return 'updating';
      // Asked too often from here. To go on asking would not help.
      if (response.status === 429) return 'busy';
      if (response.ok) {
        const { core, closed } = (await response.json()) as Partial<ServerVersion>;
        if (closed) return closed;
        return core && isOlder(core, CORE_VERSION) ? 'updating' : null;
      }
    } catch {
      // Not there yet.
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return 'unreachable';
}

/** Has the game server look for newer numbers, and returns the mark of those it uses then; undefined if it does not tell. Wakes it if need be. */
export async function markOnServer(): Promise<string | undefined> {
  const response = await fetch(new URL('/numbers', server), { cache: 'no-store', signal: AbortSignal.timeout(WAKING_SECONDS * 1000) });
  return ((await response.json()) as { numbers?: string }).numbers;
}

/** Keeps one place in one room, through reloads and short losses of the connection. */
export class Connection {
  private socket: WebSocket | null = null;
  private room: string | undefined;
  private seat: string | undefined;
  private readonly name: string;
  private readonly on: Handlers;
  private tries = 0;
  private over = false;
  /** What to expect of the connection, and when something last came. */
  private doing: keyof typeof SILENCE_SECONDS = 'opening';
  private heardAt = 0;
  private lookedAt = 0;
  private watch: ReturnType<typeof setInterval> | undefined;

  /** With a `seat` it goes back to that place; otherwise to a free one of this browser in the room, or a new one. */
  constructor(name: string, room: string | undefined, seat: string | undefined, on: Handlers) {
    this.name = name;
    this.room = room;
    this.seat = seat;
    this.on = on;
    on.state('waking');
    void this.begin();
  }

  private async begin() {
    if (this.room) this.seat ??= await freeSeat(this.room);
    const problem = await wake();
    if (problem) this.finish(problem);
    else this.open();
  }

  private open() {
    if (this.over) return;
    const address = new URL('/ws', server);
    address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(address);
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    this.doing = 'opening';
    this.heardAt = this.lookedAt = performance.now();
    this.watch ??= setInterval(() => this.look(), LOOK_MS);
    socket.onopen = () => this.send({ t: 'hello', protocol: PROTOCOL, core: CORE_VERSION, name: this.name, room: this.room, seat: this.seat });
    socket.onmessage = ({ data }) => this.receive(packr.unpack(new Uint8Array(data as ArrayBuffer)) as ServerMessage);
    socket.onclose = () => this.lost();
  }

  /** Gives up on a connection that has gone silent. */
  private look() {
    const now = performance.now();
    // Whoever was asleep has not heard anything because of that.
    if (now - this.lookedAt > LOOK_MS * 3) this.heardAt = now;
    this.lookedAt = now;
    const { socket } = this;
    if (!socket || this.over || now - this.heardAt < SILENCE_SECONDS[this.doing] * 1000) return;
    // Whatever it still says must not end the next one.
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    this.socket = null;
    this.lost();
  }

  private receive(message: ServerMessage) {
    this.heardAt = performance.now();
    if (message.t === 'start') this.doing = 'match';
    if (message.t === 'room' && message.phase !== 'match') this.doing = 'room';
    if (message.t === 'bye') return this.finish(message.why);
    if (message.t === 'welcome') {
      const isNew = message.seat !== this.seat;
      this.tries = 0;
      if (this.doing === 'opening') this.doing = 'room';
      this.room = message.room;
      this.seat = message.seat;
      keepSeat(message.room, message.seat);
      this.on.state('open');
      this.on.seated(isNew);
    }
    this.on.message(message);
  }

  private lost() {
    this.socket = null;
    if (this.over) return;
    const wait = RETRY_SECONDS[this.tries++];
    if (wait === undefined) return this.finish('unreachable');
    this.on.state('retrying');
    setTimeout(() => this.open(), wait * 1000);
  }

  private finish(why: End) {
    if (this.over) return;
    this.close();
    this.on.state('closed');
    this.on.closed(why);
  }

  /** False without a connection. */
  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(packr.pack(message));
    return true;
  }

  /** Sends a file: a house or tuned numbers. Returns what is wrong with it, or an empty list. */
  async bring(what: 'house' | 'numbers', text: string, headers: Record<string, string> = {}): Promise<string[]> {
    // The server hangs up on what is far too large before it can say why.
    if (text.length > HOUSE_BYTES) return [`the file is larger than ${HOUSE_BYTES / 1024} KiB`];
    const address = new URL(`/rooms/${this.room}/${what}`, server);
    const response = await fetch(address, {
      method: 'POST',
      body: text,
      headers: { 'content-type': 'application/json', 'x-seat': this.seat ?? '', ...headers },
    });
    const { issues } = (await response.json()) as { issues?: string[] };
    if (response.ok) return [];
    return issues && issues.length > 0 ? issues : [response.status === 401 ? 'signed out' : 'refused'];
  }

  /** Leaves on purpose: nobody waits for this player to come back. */
  leave() {
    this.send({ t: 'leave' });
    this.close();
  }

  close() {
    this.over = true;
    clearInterval(this.watch);
    this.socket?.close();
  }
}
