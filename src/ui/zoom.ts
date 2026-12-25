import { focus } from './store.ts';

/** On the page as long as it is zoomed in. Styles then give all gestures back to the browser. */
const ZOOMED = 'zoomed';
const isZoomed = () => document.documentElement.classList.contains(ZOOMED);

/**
 * Phones zoom in on what is tapped twice or pulled apart. The match takes all gestures for itself, so nobody could zoom out
 * again. The page of the game is therefore not zoomed at all, and if it ever is, the match lets go until it is not.
 */
export function keepFromZooming() {
  const look = () => document.documentElement.classList.toggle(ZOOMED, (visualViewport?.scale ?? 1) > 1.01);
  visualViewport?.addEventListener('resize', look);
  look();
  // Only Safari has this event, which comes before two fingers zoom.
  document.addEventListener('gesturestart', (e) => !isZoomed() && e.preventDefault(), { passive: false });
}

/** What is pressed by a click, or scrolled. The round buttons of the match act as soon as they are touched. */
const LEFT_TO_BROWSER = 'button:not(.thumb), a, input, summary, .menu, .chat.open';

/** For touches on the match: without what a browser does with them by itself, whatever it is. */
export function takeTouches(e: TouchEvent) {
  if (focus.value !== 'match' || isZoomed() || (e.target as Element).closest(LEFT_TO_BROWSER)) return;
  if (e.cancelable) e.preventDefault();
}
