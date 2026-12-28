import { isOpen } from '../account/account.ts';
import { recallText } from '../kept.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ROOM_CODE } from 'furnicrazy-core/protocol';
import { MatchClient } from '../play/match_client.ts';
import { Player } from '../play/player.ts';
import { Practice } from '../play/practice.ts';
import { drawing } from '../render/cannot_draw.ts';
import { inSameLanguage, words } from '../words/index.ts';
import { FullScreen } from './full_screen.tsx';
import { HowTo } from './how_to.tsx';
import { NoPicture } from './no_picture.tsx';
import { SettingsForm } from './settings_form.tsx';
import { codeInAddress, connection, enter, farewell, noPractice, pick, practising, practise, returning } from './store.ts';
import { FurniturePicker } from './picker.tsx';

const w = words.entry;

const CODE_LENGTH = 5;
/** What was typed or pasted as the code of a room, which may be the whole link to it. */
function codeFrom(text: string) {
  const [, linked] = /#\/r\/(\w+)/.exec(text) ?? [];
  return (linked ?? text.replace(/\s/g, '')).toUpperCase().slice(0, CODE_LENGTH);
}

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
  const [isWrong, setWrong] = useState(false);
  const waiting = connection.value !== null || returning.value;
  const go = (room?: string) => enter(name.trim(), room);
  return (
    <main class="entry">
      <Diorama />
      <form
        class="card entry-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (waiting) return;
          // Whoever has a code wants to join somebody, not to sit in a new room alone.
          if (code && !ROOM_CODE.test(code)) return setWrong(true);
          go(code || undefined);
        }}
      >
        <h1>{words.game}</h1>
        <NoPicture />
        <p class="lead">{w.lead}</p>
        {farewell.value && <p class="problem">{w.ends[farewell.value]}</p>}
        {noPractice.value && <p class="problem">{noPractice.value}</p>}
        {waiting ? (
          <p class="waking" role="status">
            {returning.value ? w.returning : w.waking}
          </p>
        ) : (
          <>
            <label>
              {w.name}
              <input value={name} maxLength={12} onInput={(e) => setName(e.currentTarget.value)} placeholder={words.player} autocomplete="nickname" />
            </label>
            <label>
              {w.code}
              <input
                value={code}
                class="code"
                onInput={(e) => {
                  const field = e.currentTarget;
                  const next = codeFrom(field.value);
                  if (field.value !== next) field.value = next;
                  setCode(next);
                  setWrong(false);
                }}
                placeholder={w.codeHint}
                autocomplete="off"
                spellcheck={false}
              />
            </label>
            {isWrong && (
              <p class="problem" role="alert">
                {w.wrongCode}
              </p>
            )}
            <div class="row">
              <button type="submit" class="main">
                {code ? w.join(code) : w.newRoom}
              </button>
              <button type="button" onClick={practise}>
                {w.practise}
              </button>
            </div>
            <HowTo />
            <FullScreen />
            <FurniturePicker chosen={pick.value} />
            <details>
              <summary>{w.practiceSettings}</summary>
              <SettingsForm values={practising.value} />
            </details>
          </>
        )}
        <p class="links">
          <a href={inSameLanguage('editor.html')}>{w.drawHouse}</a>
          {isOpen.value && <a href={inSameLanguage('workshop.html')}>{w.workshop}</a>}
        </p>
      </form>
    </main>
  );
}
