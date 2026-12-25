import { isOpen } from '../account/account.ts';
import { recallText } from '../kept.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { End } from '../net/connection.ts';
import { ROOM_CODE } from 'furnicrazy-core/protocol';
import { MatchClient } from '../play/match_client.ts';
import { Player } from '../play/player.ts';
import { Practice } from '../play/practice.ts';
import { drawing } from '../render/cannot_draw.ts';
import { FullScreen } from './full_screen.tsx';
import { HowTo } from './how_to.tsx';
import { NoPicture } from './no_picture.tsx';
import { SettingsForm } from './settings_form.tsx';
import { codeInAddress, connection, enter, farewell, noPractice, pick, practising, practise, returning } from './store.ts';
import { FurniturePicker } from './picker.tsx';

const REASONS: Record<End, string> = {
  full: '這個房間已經滿了。',
  unknown_room: '找不到這個房間，可能已經關了。檢查代碼，或開一個新的。',
  removed: '房主請你離開了這個房間。',
  started: '這個房間正在對戰，等這場結束再加入。',
  replaced: '你在另一個分頁打開了同一個位置，這裡已經斷開。',
  restarting: '伺服器剛剛更新，請重新開房間。',
  version: '遊戲更新了，請重新整理頁面。',
  bad: '連線出了問題，請再試一次。',
  busy: '現在同時在線上的人太多，過一會兒再試。',
  updating: '伺服器正在更新，過幾分鐘再試。',
  unreachable: '連不上伺服器。檢查網路後再試一次。',
};

/** A house in which furniture wanders about by itself, behind the first page. */
function Diorama() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let client: MatchClient | null = null;
    const forever = { seconds: '0' };
    const house = new Practice(
      null,
      (m) => {
        if (m.t === 'start') client = new MatchClient(m, () => {});
        else if (m.t === 'snap') client!.receive(m);
      },
      forever,
    );
    const began = performance.now();
    const drift = () => {
      const t = (performance.now() - began) / 9000;
      return { mx: Math.cos(t) * 0.09, my: Math.sin(t * 1.3) * 0.06 };
    };
    const player = drawing(() => new Player(canvas.current!, client!, { intent: drift, beforeTick: () => house.tick(), afterTick() {} }, false));
    return () => player?.dispose();
  }, []);
  return <canvas ref={canvas} class="stage" aria-hidden="true" />;
}

export function Entry() {
  const [name, setName] = useState(recallText('furnicrazy.name') ?? '');
  const [code, setCode] = useState(codeInAddress());
  const waiting = connection.value !== null || returning.value;
  const invited = ROOM_CODE.test(code);
  const go = (room?: string) => enter(name.trim(), room);
  return (
    <main class="entry">
      <Diorama />
      <form
        class="card entry-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!waiting) go(invited ? code : undefined);
        }}
      >
        <h1>傢俱瘋</h1>
        <NoPicture />
        <p class="lead">你是一件傢俱。混在假的裡面，別被認出來。</p>
        {farewell.value && <p class="problem">{REASONS[farewell.value]}</p>}
        {noPractice.value && <p class="problem">{noPractice.value}</p>}
        {waiting ? (
          <p class="waking" role="status">
            {returning.value ? '正在回到房間裡你的位置…' : '正在叫醒伺服器，可能要等一到兩分鐘。'}
          </p>
        ) : (
          <>
            <label>
              你的名字
              <input value={name} maxLength={12} onInput={(e) => setName(e.currentTarget.value)} placeholder="玩家" autocomplete="nickname" />
            </label>
            <label>
              房間代碼
              <input
                value={code}
                maxLength={5}
                class="code"
                onInput={(e) => setCode(e.currentTarget.value.toUpperCase())}
                placeholder="有代碼才填"
                autocomplete="off"
                spellcheck={false}
              />
            </label>
            <div class="row">
              <button type="submit" class="main">
                {invited ? `加入 ${code}` : '開新房間'}
              </button>
              <button type="button" onClick={practise}>
                自己練習
              </button>
            </div>
            <HowTo />
            <FullScreen />
            <FurniturePicker chosen={pick.value} />
            <details>
              <summary>練習時的玩法和房子</summary>
              <SettingsForm values={practising.value} />
            </details>
          </>
        )}
        <p class="links">
          <a href="editor.html">畫自己的房子</a>
          {isOpen.value && <a href="workshop.html">傢俱後台</a>}
        </p>
      </form>
    </main>
  );
}
