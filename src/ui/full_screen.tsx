import { useEffect, useState } from 'preact/hooks';
import { words } from '../words/index.ts';
import { isTouch } from './store.ts';

const w = words.fullScreen;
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
        <summary>{w.title}</summary>
        <p>{w.why}</p>
        <ol>
          {w.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p>{w.note}</p>
      </details>
    );
  }
  if (!document.fullscreenEnabled) return null;
  const change = () => (isFull ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' }));
  return (
    <button type="button" onClick={() => void change().catch(() => {})}>
      {isFull ? w.leave : w.enter}
    </button>
  );
}
