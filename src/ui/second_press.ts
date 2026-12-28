/** Two presses in the same place within this time are a double click. */
const DOUBLE_MS = 500;
/** As far as a finger strays between them, in points. */
const SAME_PLACE = 24;

/**
 * Some people press everything twice. The second press then lands on whatever has just come up in the same place, or on the
 * same button when it means something else by now: that one is sure, or that what the first press asked for is not wanted any
 * more. Such a press does not count. Pressing the same button again and again does, as long as it says the same.
 *
 * Counts by when somebody pressed, not by when the page got around to it: a slow phone is still busy with the first press.
 */
export function ignoreSecondPresses() {
  let last = { at: -Infinity, x: 0, y: 0, on: null as Element | null, says: '' };
  const isSecond = (e: MouseEvent, on: Element) => {
    if (e.timeStamp - last.at > DOUBLE_MS) return false;
    // A press of a key has no place.
    const isSamePlace = e.detail === 0 ? on === last.on : Math.hypot(e.clientX - last.x, e.clientY - last.y) < SAME_PLACE;
    return isSamePlace && (on !== last.on || on.textContent !== last.says);
  };
  const look = (e: MouseEvent) => {
    // What the page presses by itself is meant.
    if (!e.isTrusted) return;
    const on = e.target instanceof Element ? e.target.closest('button, a, summary') : null;
    if (on && isSecond(e, on)) {
      e.preventDefault();
      e.stopPropagation();
      // Whoever goes on pressing has to pause first.
      last.at = e.timeStamp;
      return;
    }
    last = { at: e.timeStamp, x: e.clientX, y: e.clientY, on, says: on?.textContent ?? '' };
  };
  addEventListener('click', look, { capture: true });
}
