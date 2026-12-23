const STORE = 'furnicrazy.played';

/** Whoever has played before finds the explanation folded up. */
export function hasPlayed() {
  try {
    localStorage.setItem(STORE, '1');
  } catch {
    // It will be unfolded next time as well.
  }
}
export function isNew() {
  try {
    return localStorage.getItem(STORE) === null;
  } catch {
    return false;
  }
}
