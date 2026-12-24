import type { Intent } from 'furnicrazy-core';

/** What thumbs on the screen want. The buttons and the stick write it, the match reads it. */
export const touch = { mx: 0, my: 0, press: undefined as Intent['press'], use: false };

/** Thumb movement in points for full speed. */
export const STICK_REACH = 44;
const DEAD = 0.22;

export function pushStick(dx: number, dy: number) {
  const l = Math.hypot(dx, dy) / STICK_REACH;
  const scale = l < DEAD ? 0 : 1 / Math.max(STICK_REACH, Math.hypot(dx, dy));
  touch.mx = dx * scale;
  touch.my = dy * scale;
}
export function takeTouch(): Intent {
  const { mx, my, press, use } = touch;
  touch.press = undefined;
  return { mx, my, ...(press && { press }), ...(use && { use }) };
}
export function letGo() {
  touch.mx = touch.my = 0;
  touch.press = undefined;
  touch.use = false;
}
