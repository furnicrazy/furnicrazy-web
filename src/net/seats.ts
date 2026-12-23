/** Places in rooms that this browser holds, so that a page that was closed or reloaded gets its own back. */
const STORE = 'furnicrazy.seats';
const MOST_KEPT = 12;
interface Seat {
  room: string;
  seat: string;
}

function kept(): Seat[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(STORE) ?? '[]');
    return Array.isArray(list) ? list.filter((s): s is Seat => typeof s?.room === 'string' && typeof s?.seat === 'string') : [];
  } catch {
    return [];
  }
}

/** Holds a seat for as long as the page is open. False if another tab has it. */
function hold(seat: string): Promise<boolean> {
  return new Promise((done) => {
    void navigator.locks.request(`furnicrazy.seat.${seat}`, { ifAvailable: true }, (lock) => {
      done(lock !== null);
      return lock ? new Promise(() => {}) : undefined;
    });
  });
}

/** A seat in this room that no other tab is using; two tabs are two players. */
export async function freeSeat(room: string): Promise<string | undefined> {
  if (!navigator.locks) return kept().find((s) => s.room === room)?.seat;
  for (const s of kept()) if (s.room === room && (await hold(s.seat))) return s.seat;
  return undefined;
}

export function keepSeat(room: string, seat: string) {
  const list = kept();
  if (list.some((s) => s.seat === seat)) return;
  try {
    localStorage.setItem(STORE, JSON.stringify([{ room, seat }, ...list].slice(0, MOST_KEPT)));
  } catch {
    // Without storage a reload simply joins as somebody new.
  }
  if (navigator.locks) void hold(seat);
}
