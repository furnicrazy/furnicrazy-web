import { useState } from 'preact/hooks';
import { classic, roomSettings } from 'furnicrazy-core/content';
import { Chat } from './chat.tsx';
import { KeySettings } from './key_settings.tsx';
import { FurniturePicker } from './picker.tsx';
import { isHost, leave, pick, players, room, settings, tell, you } from './store.ts';

function Invitation() {
  const [copied, setCopied] = useState(false);
  // LINE opens links in a browser of its own unless told otherwise.
  const link = `${location.origin}${location.pathname}?openExternalBrowser=1#/r/${room.value}`;
  const copy = async () => {
    await navigator.clipboard.writeText(link);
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
    </header>
  );
}

const state = (p: (typeof players.value)[number]) => (p.host ? '房主' : !p.here ? '離線' : p.ready ? '好了' : '還在選');

/** Made from the list of settings, so a new one appears by itself. */
function Settings() {
  return (
    <section>
      {roomSettings.map((s) => (
        <label key={s.id} class="setting">
          {s.name}
          <input
            type="range"
            min={s.least}
            max={s.most}
            step={s.step}
            value={settings.value[s.id]}
            disabled={!isHost.value}
            onChange={(e) => tell.setting(s.id, e.currentTarget.valueAsNumber)}
          />
          <output>{settings.value[s.id]}</output>
        </label>
      ))}
    </section>
  );
}

export function Lobby() {
  const here = players.value.filter((p) => p.here);
  const me = players.value.find((p) => p.id === you.value);
  const waitingFor = here.filter((p) => !p.ready && !p.host);
  const enough = here.length >= classic.players[0];
  const hint = !enough
    ? '至少要兩個人才能開始，把連結傳給朋友。'
    : waitingFor.length > 0
      ? `還在等 ${waitingFor.map((p) => p.name).join('、')}`
      : '大家都好了。';
  return (
    <main class="lobby">
      <Invitation />
      <section class="card people">
        <h2>
          玩家 {here.length}／{classic.players[1]}
        </h2>
        <ul>
          {players.value.map((p) => (
            <li key={p.id} class={p.ready || p.host ? 'ready' : ''}>
              <span>
                {p.name}
                {p.id === you.value && '（你）'}
              </span>
              <em>{state(p)}</em>
            </li>
          ))}
        </ul>
        <Settings />
      </section>
      <section class="card">
        <FurniturePicker chosen={pick.value} />
        <p class="note">選了什麼只有你自己看得到。</p>
        <p class="hint" role="status">
          {hint}
        </p>
        {isHost.value ? (
          <button type="button" class="main" disabled={!enough || waitingFor.length > 0} onClick={tell.start}>
            開始
          </button>
        ) : (
          <button type="button" class="main" aria-pressed={me?.ready} onClick={() => tell.ready(!me?.ready)}>
            {me?.ready ? '再等一下' : '準備好了'}
          </button>
        )}
      </section>
      <section class="card">
        <h2>按鍵</h2>
        <KeySettings />
      </section>
      <section class="card talk">
        <h2>聊天</h2>
        <Chat />
      </section>
    </main>
  );
}
