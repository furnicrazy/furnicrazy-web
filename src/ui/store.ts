import { computed, signal } from '@preact/signals';
import { passHeader, passRefused } from '../account/account.ts';
import { drawnHouse } from '../editor/drawn_house.ts';
import { keepText, recallText } from '../kept.ts';
import { allFurniture, extras, ON, OWN, practiceSettings, type SettingValue } from 'furnicrazy-core/content';
import { speaker } from '../audio/speaker.ts';
import { Filler, LIMITS, type LobbyPlayer, type ServerMessage, type Snapshot } from 'furnicrazy-core/protocol';
import { Connection, type End, type State } from '../net/connection.ts';
import { ownSeat } from '../net/seats.ts';
import { loadBindings, rebind, saveBindings, usualBindings, type Action } from '../play/keys.ts';
import { MatchClient } from '../play/match_client.ts';
import { hasPlayed } from './newcomer.ts';
import { inSameLanguage, nameOfPlayer, words } from '../words/index.ts';
import { Practice, type Told } from '../play/practice.ts';
import { draft } from '../tuning/draft.ts';
import { published, readNewest } from '../tuning/published.ts';

type Over = Extract<ServerMessage, { t: 'over' }>;
export interface Line {
  id: number;
  from: string;
  text: string;
  kind: 'chat' | 'dead' | 'news';
}

export const connection = signal<State | null>(null);
export const farewell = signal<End | null>(null);
/** Why practice did not begin. */
export const noPractice = signal<string | null>(null);
export const room = signal<string | null>(null);
export const you = signal(0);
export const phase = signal<'lobby' | 'match' | 'results'>('lobby');
export const players = signal<LobbyPlayer[]>([]);
export const settings = signal<Record<string, SettingValue>>({});
/** Names of the house and of the tuned numbers that the host has brought, if any. */
export const brought = signal<{ house: string | null; numbers: string | null }>({ house: null, numbers: null });
/** While the room waits for its turn to play: rooms ahead, and the seconds it takes at most. */
export const queue = signal<{ ahead: number; seconds: number | null } | null>(null);
/** What practice is played with. */
export const practising = signal(practiceSettings());
export const isTouch = signal(matchMedia('(pointer: coarse)').matches);
addEventListener('touchstart', () => (isTouch.value = true), { once: true, passive: true });
export const pick = signal('vacuum');
export const match = signal<MatchClient | null>(null);
export const practice = signal<Practice | null>(null);
export const over = signal<Over['places'] | null>(null);
export const lines = signal<Line[]>([]);
export const left = signal<number | null>(null);
export const bindings = signal(loadBindings());
/** What takes the keys. */
export const focus = signal<'match' | 'chat' | 'menu'>('match');

export const isHost = computed(() => players.value.some((p) => p.id === you.value && p.host));
export const screen = computed(() => {
  if (match.value) return 'match';
  if (over.value) return 'results';
  if (room.value) return 'lobby';
  return 'entry';
});

void readNewest();

let link: Connection | null = null;
/** Completes what the server says about the match that is being played. */
let filler = new Filler();
/** The furniture that was asked for on this page. The server knows it only from being told, and draws one for whoever is new. */
let wanted: string | null = null;
let lineId = 0;
const say = (line: Omit<Line, 'id'>) => (lines.value = [...lines.value, { ...line, id: ++lineId }].slice(-60));
const news = (text: string) => say({ from: '', text, kind: 'news' });
function nameOf(id: number) {
  const player = players.value.find((p) => p.id === id);
  if (player) return nameOfPlayer(player);
  const computer = practice.value?.names.get(id);
  return computer === undefined ? words.somebody : words.computer(computer);
}

function receive(message: Exclude<Told, Snapshot> | ServerMessage) {
  switch (message.t) {
    case 'welcome':
      returning.value = false;
      room.value = message.room;
      you.value = message.you;
      history.replaceState(null, '', `#/r/${message.room}`);
      return;
    case 'room':
      phase.value = message.phase;
      players.value = message.players;
      settings.value = message.settings;
      brought.value = { house: message.ownHouse, numbers: message.ownNumbers };
      pick.value = message.pick;
      queue.value = message.waiting ? (queue.value ?? { ahead: 0, seconds: null }) : null;
      if (message.phase !== 'match') match.value = null;
      if (message.phase === 'lobby') over.value = null;
      return;
    case 'queue':
      queue.value = { ahead: message.ahead, seconds: message.seconds };
      return;
    case 'start':
      queue.value = null;
      over.value = null;
      left.value = message.left;
      filler = new Filler();
      focus.value = 'match';
      // Who was broken in the match before is no news any more.
      lines.value = lines.value.filter((l) => l.kind === 'chat');
      match.value = new MatchClient(message, (input) => link?.send(input));
      speaker.play('begin');
      return;
    case 'snap':
      return match.value?.receive(filler.fill(message));
    case 'limit': {
      const client = match.value;
      if (!client) return;
      // Every second that passes shows on the clock; why there is one is said once.
      if ((client.limit === null) !== (message.seconds === null)) news(words.news.limit(message.seconds));
      client.limit = message.seconds;
      return;
    }
    case 'out':
      left.value = message.left;
      news(
        words.news.out(
          nameOf(message.player),
          message.player === you.value,
          message.yours ? (match.value?.rules.mode.points.broke ?? 1) : null,
          match.value?.rules.mode.repair ? null : message.left,
        ),
      );
      return;
    case 'over':
      hasPlayed();
      over.value = message.places;
      speaker.play(message.places.some((p) => p.place === 1 && p.player === you.value) ? 'win' : 'over');
      match.value = null;
      return;
    case 'chat':
      say({ from: message.from, text: message.text, kind: message.dead ? 'dead' : 'chat' });
      return;
    case 'news':
      return news(words.news.said(message.news));
    case 'decoy':
      return news(words.news.decoy);
    case 'here':
    case 'bye':
      return;
  }
}

/** After these there is no such room any more. */
const GONE: End[] = ['unknown_room', 'removed', 'restarting', 'used_up'];
export function enter(name: string, code?: string, seat?: string) {
  keepText('furnicrazy.name', name);
  farewell.value = null;
  noPractice.value = null;
  lines.value = [];
  link = new Connection(name || words.player, code, seat, {
    message: receive,
    state(s) {
      connection.value = s;
      if (s === 'retrying') match.value?.cutOff();
    },
    seated(isNew) {
      if (isNew && wanted) link?.send({ t: 'pick', kind: wanted });
    },
    closed(why) {
      const address = location.hash;
      reset();
      // Whoever has only lost the connection can go back with one press.
      if (!GONE.includes(why)) history.replaceState(null, '', address);
      farewell.value = why;
    },
  });
}

export const codeInAddress = () => /^#\/r\/([^/]+)$/.exec(location.hash)?.[1]?.toUpperCase() ?? '';
/** On its way back to its place in a room after the page was reloaded. */
export const returning = signal(false);
/** A page that was reloaded, or closed and opened again, goes straight back to its place. Another tab does not. */
export async function returnToSeat() {
  const code = codeInAddress();
  if (!code) return;
  returning.value = true;
  const seat = await ownSeat(code);
  if (seat) enter(recallText('furnicrazy.name') ?? '', code, seat);
  else returning.value = false;
}

/** What was being tuned when somebody came to try the draft out; afterwards it goes back there. */
export const trying = signal<string | null>(null);
/** Which furniture, in which mode with which extras, and what was being tuned. */
const TRY = /^#\/try\/(\w+)\/([\w+]+)\/(\w+)$/;
/** Starts at once if the address asks for it. */
export function tryIfAsked() {
  const [, kind, mode, from] = TRY.exec(location.hash) ?? [];
  if (!kind || !mode || !from || !allFurniture.some((f) => f.id === kind)) return;
  trying.value = from;
  pick.value = kind;
  // Whoever tries numbers out is not to be hurried.
  const on = mode.split('+').filter((id) => extras.some((e) => e.id === id));
  practising.value = { ...practiceSettings(), numbers: OWN, seconds: '0', ...Object.fromEntries(on.map((id) => [id, ON])) };
  practise();
}

export function leave() {
  if (trying.value) return location.assign(inSameLanguage(`workshop.html#${trying.value}`));
  link?.leave();
  reset();
}
function reset() {
  link = null;
  returning.value = false;
  practice.value = null;
  match.value = null;
  over.value = null;
  room.value = null;
  connection.value = null;
  queue.value = null;
  players.value = [];
  history.replaceState(null, '', '#/');
}

export function practise() {
  farewell.value = null;
  lines.value = [];
  left.value = null;
  you.value = 0;
  const { house, numbers } = practising.value;
  over.value = null;
  noPractice.value = null;
  let client: MatchClient | null = null;
  const begin = (): Practice =>
    new Practice(
      pick.value,
      (message) => {
        if (message.t === 'start') {
          client = new MatchClient(message, (input) => local.input(input));
          left.value = message.left;
        } else if (message.t === 'snap') client!.receive(message);
        else receive(message);
      },
      practising.value,
      { house: house === OWN ? drawnHouse.value : null, numbers: numbers === OWN ? draft.value : published.value },
    );
  let local: Practice;
  try {
    local = begin();
  } catch (error) {
    // A house that somebody has drawn, or changed in another tab since it was chosen.
    console.error(error);
    reset();
    noPractice.value = house === OWN ? words.entry.badHouse : words.entry.noPractice;
    return;
  }
  focus.value = 'match';
  practice.value = local;
  match.value = client;
}

/** Messages arrive a little sooner or later than they were sent, and the server drops what comes too soon without a word. */
const TO_BE_SURE_SECONDS = 0.2;
/** When everything that was said is through, counted like on the server: so many at once, then one after another. */
let quietAt = 0;
/** Why something that was said is not on its way. */
export type Unsaid = 'tooFast' | 'cutOff';
function talk(text: string): Unsaid | null {
  const now = performance.now() / 1000;
  const each = LIMITS.chatSecondsPerMessage + TO_BE_SURE_SECONDS;
  if (quietAt - now > each * (LIMITS.chatBurst - 1)) return 'tooFast';
  if (!link?.send({ t: 'chat', text })) return 'cutOff';
  quietAt = Math.max(now, quietAt) + each;
  return null;
}

export const tell = {
  pick(kind: string) {
    wanted = kind;
    if (room.value) link?.send({ t: 'pick', kind });
    else pick.value = kind;
  },
  ready: (on: boolean) => link?.send({ t: 'ready', on }),
  setting(id: string, value: SettingValue) {
    if (room.value) link?.send({ t: 'setting', id, value });
    else practising.value = { ...practising.value, [id]: value };
  },
  async bring(what: 'house' | 'numbers', text: string) {
    if (what === 'house') return link!.bring(what, text);
    const issues = await link!.bring(what, text, passHeader());
    if (issues.includes('signed out')) passRefused();
    return issues;
  },
  remove: (player: number) => link?.send({ t: 'remove', player }),
  slot: (at: number, computer: boolean) => link?.send({ t: 'slot', at, computer }),
  start: () => link?.send({ t: 'start' }),
  stay: () => link?.send({ t: 'stay' }),
  lobby: () => link?.send({ t: 'lobby' }),
  chat: talk,
};

export function bindKey(action: Action, code: string) {
  bindings.value = rebind(bindings.value, action, code);
  saveBindings(bindings.value);
}
export function resetKeys() {
  bindings.value = usualBindings();
  saveBindings(bindings.value);
}
