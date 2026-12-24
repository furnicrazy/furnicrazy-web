/** What stays in this browser after the page is closed. Where a browser allows no storage, nothing is kept, and nothing breaks. */

const lasting = () => localStorage;
/** For as long as the tab is open. */
export const inTab = () => sessionStorage;

export function recallText(key: string, store = lasting): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}
/** False if the browser did not keep it. */
export function keepText(key: string, text: string, store = lasting): boolean {
  try {
    store().setItem(key, text);
    return true;
  } catch {
    return false;
  }
}

export function forget(key: string, store = lasting) {
  try {
    store().removeItem(key);
  } catch {
    // Then nothing was kept either.
  }
}

/** Null if there is nothing, or nothing that can be read. Whoever asks has to look at what they get: it may be from another version. */
export function recall(key: string, store = lasting): unknown {
  try {
    return JSON.parse(recallText(key, store) ?? 'null');
  } catch {
    return null;
  }
}
export const keep = (key: string, value: unknown, store = lasting) => keepText(key, JSON.stringify(value), store);
