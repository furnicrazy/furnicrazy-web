import { useState } from 'preact/hooks';
import { classic, OWN } from 'furnicrazy-core/content';
import { isOpen, problem } from '../account/account.ts';
import { inSameLanguage, nameOfPlayer, words } from '../words/index.ts';
import { Chat } from './chat.tsx';
import { KeySettings } from './key_settings.tsx';
import { FurniturePicker } from './picker.tsx';
import { HowTo } from './how_to.tsx';
import { OwnHouse, OwnNumbers, SettingsForm } from './settings_form.tsx';
import { Volume } from './volume.tsx';
import { isHost, isTouch, leave, pick, players, queue, room, settings, tell, you } from './store.ts';

const w = words.lobby;

function Invitation() {
  const [copied, setCopied] = useState(false);
  const [refused, setRefused] = useState(false);
  // LINE opens links in a browser of its own unless told otherwise.
  const link = `${location.origin}${inSameLanguage(`${location.pathname}?openExternalBrowser=1#/r/${room.value}`)}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Not allowed, or not there at all: then the link is shown to be copied by hand.
      return setRefused(true);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <header class="invitation">
      <span>{w.room}</span>
      <strong class="code">{room.value}</strong>
      <button type="button" onClick={copy}>
        {copied ? w.copied : w.copy}
      </button>
      <button type="button" class="quiet" onClick={leave}>
        {words.leave}
      </button>
      {refused && (
        <label class="by-hand">
          {w.byHand}
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </header>
  );
}

const state = (p: (typeof players.value)[number]) => (p.host ? w.host : !p.here ? w.offline : p.ready ? w.ready : w.choosing);

/** Why it does not begin although the host has pressed the button. */
function Turn() {
  const { ahead, seconds } = queue.value!;
  return (
    <p class="hint queue" role="status">
      {w.queue(ahead, seconds)}
    </p>
  );
}

/** Asks somebody to leave, after a second press. */
function Remove({ id, name }: { id: number; name: string }) {
  const [sure, setSure] = useState(false);
  return (
    <button
      type="button"
      class="remove"
      onClick={() => (sure ? tell.remove(id) : setSure(true))}
      onBlur={() => setSure(false)}
      aria-label={w.removeNamed(name)}
    >
      {sure ? w.sure : w.remove}
    </button>
  );
}

const SLOTS = Array.from({ length: classic.players[1] }, (_, at) => at);
/** One of the eight places: somebody, a computer, or nobody. The host puts computers in and takes them out by pressing it. */
function Slot({ at }: { at: number }) {
  const p = players.value.find((x) => x.slot === at);
  if (p && !p.computer) {
    return (
      <li class={p.ready || p.host ? 'person ready' : 'person'}>
        <span>{p.name}</span>
        <em>
          {p.id === you.value && w.youAnd}
          {state(p)}
        </em>
        {isHost.value && p.id !== you.value && <Remove key={p.id} id={p.id} name={p.name} />}
      </li>
    );
  }
  const name = p ? nameOfPlayer(p) : w.free;
  const look = p ? 'computer' : 'free';
  if (!isHost.value) return <li class={look}>{name}</li>;
  return (
    <li class={look}>
      <button type="button" onClick={() => tell.slot(at, !p)}>
        <span>{name}</span>
        <em>{p ? w.takeOut : w.putIn}</em>
      </button>
    </li>
  );
}
/** All empty places at once. */
function AllSlots() {
  const taken = players.value.map((p) => p.slot);
  const computers = players.value.filter((p) => p.computer);
  return (
    <div class="row">
      <button
        type="button"
        disabled={taken.length === SLOTS.length}
        onClick={() => SLOTS.filter((at) => !taken.includes(at)).forEach((at) => tell.slot(at, true))}
      >
        {w.fill}
      </button>
      <button type="button" disabled={computers.length === 0} onClick={() => computers.forEach((p) => tell.slot(p.slot, false))}>
        {w.clear}
      </button>
    </div>
  );
}

export function Lobby() {
  const here = players.value.filter((p) => p.here);
  const away = players.value.filter((p) => !p.here);
  const me = players.value.find((p) => p.id === you.value);
  const waitingFor = here.filter((p) => !p.ready && !p.host);
  const enough = here.length >= classic.players[0];
  const allReady = enough && waitingFor.length === 0;
  const hint = !enough
    ? w.tooFew
    : waitingFor.length > 0
      ? w.waitingFor(waitingFor.map((p) => p.name))
      : away.length > 0
        ? w.someAway(away.map((p) => p.name))
        : w.allReady;
  return (
    <main class="lobby">
      <Invitation />
      <section class="card people">
        <h2>{w.players(here.length, classic.players[1])}</h2>
        <ol class="slots">
          {SLOTS.map((at) => (
            <Slot key={at} at={at} />
          ))}
        </ol>
        {isHost.value && <AllSlots />}
        <SettingsForm values={settings.value} locked={!isHost.value} />
        {isHost.value && <OwnHouse />}
        {isHost.value && isOpen.value && <OwnNumbers />}
        {isHost.value && !isOpen.value && problem.value && (
          <p class="problem" role="alert">
            {problem.value}
            <a href={inSameLanguage('workshop.html')} target="_blank" rel="noreferrer">
              {w.signIn}
            </a>
          </p>
        )}
        {!isHost.value && settings.value.numbers === OWN && <p class="note">{w.otherNumbers}</p>}
      </section>
      <section class="card">
        <FurniturePicker chosen={pick.value} />
        <p class="note">{w.secret}</p>
        {queue.value && allReady ? (
          <Turn />
        ) : (
          <p class="hint" role="status">
            {hint}
          </p>
        )}
        {isHost.value && queue.value ? (
          <button type="button" onClick={tell.stay}>
            {w.stay}
          </button>
        ) : isHost.value ? (
          <button type="button" class="main" disabled={!allReady} onClick={tell.start}>
            {w.start}
          </button>
        ) : (
          <button type="button" class="main" aria-pressed={me?.ready} onClick={() => tell.ready(!me?.ready)}>
            {me?.ready ? w.notYet : w.iAmReady}
          </button>
        )}
      </section>
      <section class="card">
        <HowTo />
        <h2>{isTouch.value ? words.sound : words.keysAndSound}</h2>
        {!isTouch.value && <KeySettings />}
        <Volume />
      </section>
      <section class="card talk">
        <h2>{w.chat}</h2>
        <Chat />
      </section>
    </main>
  );
}
