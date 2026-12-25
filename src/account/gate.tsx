import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { check, CLIENT_ID, isOpen, isSigningIn, problem, wakeServer } from './account.ts';
import { drawButton } from './google.ts';
import { inSameLanguage } from '../words/language.ts';

function SignIn() {
  const place = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!CLIENT_ID) return;
    wakeServer();
    drawButton(place.current!).catch(() => setFailed(true));
  }, []);
  return (
    <main class="gate">
      <section class="card">
        <h1>傢俱後台</h1>
        <p>{CLIENT_ID ? '只有管理的人能用，請先登入。' : '還沒有設定 Google 登入，所以現在誰都進不來。'}</p>
        {problem.value && (
          <p class="problem" role="alert">
            {problem.value}
          </p>
        )}
        {failed && (
          <p class="problem" role="alert">
            Google 的登入按鈕讀不到。檢查網路，或關掉擋廣告的外掛，再重新整理。
          </p>
        )}
        {isSigningIn.value && <p role="status">正在確認。伺服器在睡的話，可能要等一到兩分鐘…</p>}
        <div ref={place} class="google" hidden={isSigningIn.value} />
        <a href={inSameLanguage('./')}>回遊戲</a>
      </section>
    </main>
  );
}

/** Shows what is behind it only to whoever is signed in. */
export function Gate({ children }: { children: ComponentChildren }) {
  useEffect(() => void check(), []);
  return isOpen.value ? <>{children}</> : <SignIn />;
}
