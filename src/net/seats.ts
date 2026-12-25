import { keep, recall } from '../kept.ts';

/** Places in rooms that this browser holds, so that a page that was closed or reloaded gets its own back. */
const STORE = 'furnicrazy.seats';
const MOST_KEPT = 12;
interface Seat {
  room: string;
  seat: string;
}

function kept(): Seat[] {
  const list = recall(STORE);
  return Array.isArray(list) ? list.filter((s): s is Seat => typeof s?.room === 'string' && typeof s?.seat === 'string') : [];
}

/** Seats that this page holds itself, so that it gets back to them after it has given up on a connection. */
const mine = new Set<string>();
/** Holds a seat for as long as the page is open. False if another tab has it. */
function hold(seat: string): Promise<boolean> {
  if (mine.has(seat)) return Promise.resolve(true);
  return new Promise((done) => {
    void navigator.locks.request(`furnicrazy.seat.${seat}`, { ifAvailable: true }, (lock) => {
      if (lock) mine.add(seat);
      done(lock !== null);
      return lock ? new Promise(() => {}) : undefined;
    });
  });
}

/** A seat in this room that no other tab is using; two tabs are two players. From then on it is held by this page. */
export async function freeSeat(room: string): Promise<string | undefined> {
  if (!navigator.locks) return kept().find((s) => s.room === room)?.seat;
  for (const s of kept()) if (s.room === room && (await hold(s.seat))) return s.seat;
  return undefined;
}
/** Right after a reload, the page from before may still be letting go of its seat. */
export async function ownSeat(room: string): Promise<string | undefined> {
  for (let i = 0; i < 4 && kept().some((s) => s.room === room); i++) {
    const seat = await freeSeat(room);
    if (seat) return seat;
    await new Promise((r) => setTimeout(r, 150));
  }
  return undefined;
}

export function keepSeat(room: string, seat: string) {
  const list = kept();
  if (list.some((s) => s.seat === seat && s.room === room)) return;
  // Without storage a reload simply joins as somebody new.
  // The room of a seat can get another code.
  keep(STORE, [{ room, seat }, ...list.filter((s) => s.seat !== seat)].slice(0, MOST_KEPT));
  if (navigator.locks) void hold(seat);
}
