import { useEffect, useState } from 'preact/hooks';
import { isTouch } from './store.ts';

const isInstalled = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
/**
 * Only iPhones and iPads know this property. No page gets rid of the browser's bars there: iPhones have no full screen for
 * pages, and iPads leave it as soon as a thumb moves down. What is opened from the home screen has no bars from the start.
 */
const needsHomeScreen = () => 'standalone' in navigator;

/** How to play without the bars of the browser around the picture, on phones and tablets. */
export function FullScreen() {
  const [isFull, setFull] = useState(document.fullscreenElement !== null);
  useEffect(() => {
    const look = () => setFull(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', look);
    return () => document.removeEventListener('fullscreenchange', look);
  }, []);
  if (!isTouch.value || (isInstalled() && !isFull)) return null;
  if (needsHomeScreen()) {
    return (
      <details class="how-to">
        <summary>全螢幕玩</summary>
        <p>iPhone 和 iPad 的瀏覽器不讓網頁自己變成全螢幕，加入主畫面就可以：</p>
        <ol>
          <li>用 Safari 打開這一頁，按「分享」（方框加向上的箭頭）。</li>
          <li>往下找到「加入主畫面」，按「加入」。</li>
          <li>以後從主畫面的「傢俱瘋」打開，就沒有網址列。</li>
        </ol>
        <p>第一次打開要重新填名字。朋友傳來的連結會用瀏覽器打開，想用全螢幕玩，就在「房間代碼」填他的代碼。</p>
      </details>
    );
  }
  if (!document.fullscreenEnabled) return null;
  const change = () => (isFull ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' }));
  return (
    <button type="button" onClick={() => void change().catch(() => {})}>
      {isFull ? '離開全螢幕' : '全螢幕'}
    </button>
  );
}
