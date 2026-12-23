import { Packr } from 'msgpackr';
import { CORE_VERSION, PROTOCOL, type ClientMessage, type Farewell, type ServerMessage } from 'furnicrazy-core/protocol';
import { freeSeat, keepSeat } from './seats.ts';

const packr = new Packr({ useRecords: false });
const server = new URL((import.meta.env?.VITE_SERVER as string | undefined) ?? 'http://localhost:8080');
/** A sleeping server needs about a minute. */
const WAKING_SECONDS = 100;
const RETRY_SECONDS = [0.5, 1, 2, 4, 8, 8, 8, 8];

/** Why it ended. `updating`: the page is newer than the server, which will follow in a few minutes. */
export type End = Farewell | 'unreachable' | 'updating';
export type State = 'waking' | 'open' | 'retrying' | 'closed';
interface Handlers {
  message(message: ServerMessage): void;
  state(state: State): void;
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
      const response = await fetch(new URL('/health', server), { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
      if (response.ok) {
        const { core } = (await response.json()) as { core?: string };
        return core && isOlder(core, CORE_VERSION) ? 'updating' : null;
      }
    } catch {
      // Not there yet.
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return 'unreachable';
}

/** The mark of the numbers that the game server uses now; undefined if it does not tell. Wakes it if need be. */
export async function markOnServer(): Promise<string | undefined> {
  const response = await fetch(new URL('/health', server), { cache: 'no-store', signal: AbortSignal.timeout(WAKING_SECONDS * 1000) });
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
    socket.onopen = () => this.send({ t: 'hello', protocol: PROTOCOL, core: CORE_VERSION, name: this.name, room: this.room, seat: this.seat });
    socket.onmessage = ({ data }) => this.receive(packr.unpack(new Uint8Array(data as ArrayBuffer)) as ServerMessage);
    socket.onclose = () => this.lost();
  }

  private receive(message: ServerMessage) {
    if (message.t === 'bye') return this.finish(message.why);
    if (message.t === 'welcome') {
      this.tries = 0;
      this.room = message.room;
      this.seat = message.seat;
      keepSeat(message.room, message.seat);
      this.on.state('open');
    }
    this.on.message(message);
  }

  private lost() {
    if (this.over) return;
    const wait = RETRY_SECONDS[this.tries++];
    if (wait === undefined) return this.finish('unreachable');
    this.on.state('retrying');
    setTimeout(() => this.open(), wait * 1000);
  }

  private finish(why: End) {
    if (this.over) return;
    this.over = true;
    this.socket?.close();
    this.on.state('closed');
    this.on.closed(why);
  }

  send(message: ClientMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(packr.pack(message));
  }

  /** Sends a file: a house or tuned numbers. Returns what is wrong with it, or an empty list. */
  async bring(what: 'house' | 'numbers', text: string): Promise<string[]> {
    const address = new URL(`/rooms/${this.room}/${what}`, server);
    const response = await fetch(address, { method: 'POST', body: text, headers: { 'content-type': 'application/json', 'x-seat': this.seat ?? '' } });
    const { issues } = (await response.json()) as { issues?: string[] };
    if (response.ok) return [];
    return issues && issues.length > 0 ? issues : ['refused'];
  }

  /** Leaves on purpose: nobody waits for this player to come back. */
  leave() {
    this.send({ t: 'leave' });
    this.close();
  }

  close() {
    this.over = true;
    this.socket?.close();
  }
}
