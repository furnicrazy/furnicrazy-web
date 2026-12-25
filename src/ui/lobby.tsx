import { useState } from 'preact/hooks';
import { classic, OWN } from 'furnicrazy-core/content';
import { isOpen, problem } from '../account/account.ts';
import { Chat } from './chat.tsx';
import { KeySettings } from './key_settings.tsx';
import { FurniturePicker } from './picker.tsx';
import { HowTo } from './how_to.tsx';
import { OwnHouse, OwnNumbers, SettingsForm } from './settings_form.tsx';
import { Volume } from './volume.tsx';
import { isHost, isTouch, leave, pick, players, queue, room, settings, tell, you } from './store.ts';

function Invitation() {
  const [copied, setCopied] = useState(false);
  const [refused, setRefused] = useState(false);
  // LINE opens links in a browser of its own unless told otherwise.
  const link = `${location.origin}${location.pathname}?openExternalBrowser=1#/r/${room.value}`;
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
      <span>房間</span>
      <strong class="code">{room.value}</strong>
      <button type="button" onClick={copy}>
        {copied ? '已複製' : '複製邀請連結'}
      </button>
      <button type="button" class="quiet" onClick={leave}>
        離開
      </button>
      {refused && (
        <label class="by-hand">
          瀏覽器不讓網頁複製，請自己選取：
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </header>
  );
}

const state = (p: (typeof players.value)[number]) => (p.host ? '房主' : !p.here ? '離線' : p.ready ? '好了' : '還在選');

const lasts = (seconds: number) => (seconds < 120 ? `${seconds} 秒` : `${Math.ceil(seconds / 60)} 分鐘`);
/** Why it does not begin although the host has pressed the button. */
function Turn() {
  const { ahead, seconds } = queue.value!;
  return (
    <p class="hint queue" role="status">
      伺服器一次只跑得動幾場，現在都在玩。
      {ahead > 0 && `前面還有 ${ahead} 個房間。`}
      輪到你們會自動開始{seconds === null ? '。' : `，最慢再等 ${lasts(seconds)}。`}
    </p>
  );
}

/** Asks somebody to leave, after a second press. */
function Remove({ id, name }: { id: number; name: string }) {
  const [sure, setSure] = useState(false);
  return (
    <button type="button" class="remove" onClick={() => (sure ? tell.remove(id) : setSure(true))} onBlur={() => setSure(false)} aria-label={`請${name}離開`}>
      {sure ? '確定？' : '請離開'}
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
          {p.id === you.value && '你・'}
          {state(p)}
        </em>
        {isHost.value && p.id !== you.value && <Remove key={p.id} id={p.id} name={p.name} />}
      </li>
    );
  }
  const name = p?.name ?? '空位';
  const look = p ? 'computer' : 'free';
  if (!isHost.value) return <li class={look}>{name}</li>;
  return (
    <li class={look}>
      <button type="button" onClick={() => tell.slot(at, !p)}>
        <span>{name}</span>
        <em>{p ? '拿掉' : '放電腦'}</em>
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
        空位都放電腦
      </button>
      <button type="button" disabled={computers.length === 0} onClick={() => computers.forEach((p) => tell.slot(p.slot, false))}>
        電腦都拿掉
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
    ? '至少要兩個才能開始。把連結傳給朋友，或點空位放電腦。'
    : waitingFor.length > 0
      ? `還在等 ${waitingFor.map((p) => p.name).join('、')}`
      : away.length > 0
        ? `在線上的人都好了。${away.map((p) => p.name).join('、')}離線中，剛斷線的可以一起開始。`
        : '大家都好了。';
  return (
    <main class="lobby">
      <Invitation />
      <section class="card people">
        <h2>
          玩家 {here.length}／{classic.players[1]}
        </h2>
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
            <a href="workshop.html" target="_blank" rel="noreferrer">
              到傢俱後台登入
            </a>
          </p>
        )}
        {!isHost.value && settings.value.numbers === OWN && <p class="note">這個房間用的不是正式的數值，傢俱可能跟平常不一樣。</p>}
      </section>
      <section class="card">
        <FurniturePicker chosen={pick.value} />
        <p class="note">選了什麼只有你自己看得到。</p>
        {queue.value && allReady ? (
          <Turn />
        ) : (
          <p class="hint" role="status">
            {hint}
          </p>
        )}
        {isHost.value && queue.value ? (
          <button type="button" onClick={tell.stay}>
            先不要開始
          </button>
        ) : isHost.value ? (
          <button type="button" class="main" disabled={!allReady} onClick={tell.start}>
            開始
          </button>
        ) : (
          <button type="button" class="main" aria-pressed={me?.ready} onClick={() => tell.ready(!me?.ready)}>
            {me?.ready ? '再等一下' : '準備好了'}
          </button>
        )}
      </section>
      <section class="card">
        <HowTo />
        <h2>{isTouch.value ? '聲音' : '按鍵和聲音'}</h2>
        {!isTouch.value && <KeySettings />}
        <Volume />
      </section>
      <section class="card talk">
        <h2>聊天</h2>
        <Chat />
      </section>
    </main>
  );
}
