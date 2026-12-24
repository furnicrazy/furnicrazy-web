import { computed, signal } from '@preact/signals';
import { forget, keep, recall } from '../kept.ts';
import { server, WAKING_SECONDS } from '../net/server.ts';

/** Who is signed in to the back office in this browser, and the pass that the game server gave for it. */
interface Kept {
  email: string;
  pass: string;
}
const STORE = 'furnicrazy.account';
/** The page's name at Google; it is no secret. */
export const CLIENT_ID = (import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '';

function read(): Kept | null {
  const kept = recall(STORE) as Partial<Kept> | null;
  return typeof kept?.email === 'string' && typeof kept.pass === 'string' ? { email: kept.email, pass: kept.pass } : null;
}
/** Read back as soon as the page opens. Neither Google nor the server, which may be asleep, is waited for. */
export const account = signal<Kept | null>(read());
/** Why somebody is not signed in, if there is a reason to tell. */
export const problem = signal<string | null>(null);
export const isSigningIn = signal(false);

/** While developing without a client id there is nobody to ask. The published page is never open without a sign-in. */
const isWorkshop = import.meta.env?.DEV === true && CLIENT_ID === '';
/**
 * Whether the back office is open here. This only decides what is shown, for whoever wants to can read the code of a page.
 * What counts is elsewhere: the server takes tuned numbers from nobody without a pass, and publishing takes the owner's GitHub account.
 */
export const isOpen = computed(() => account.value !== null || isWorkshop);

const NOT_PERMITTED = '這個 Google 帳號沒有使用傢俱後台的權限。';

function take(kept: Kept) {
  account.value = kept;
  keep(STORE, kept);
}
function leave(why: string | null) {
  account.value = null;
  problem.value = why;
  forget(STORE);
}
export const signOut = () => leave(null);
/** What a request carries that is only allowed to whoever is signed in. */
export const passHeader = (): Record<string, string> => (account.value ? { authorization: `Bearer ${account.value.pass}` } : {});
/** The server did not accept the pass. */
export const passRefused = () => leave('登入已經過期，請重新登入。');

const ask = (path: string, init: RequestInit = {}) =>
  fetch(new URL(path, server), { cache: 'no-store', signal: AbortSignal.timeout(WAKING_SECONDS * 1000), ...init });
/** So that it is awake by the time somebody has chosen their account. */
export const wakeServer = () => void ask('/health').catch(() => {});

/** Exchanges what Google states about somebody, which lasts an hour, for a pass of the game server. */
export async function signIn(statement: string) {
  isSigningIn.value = true;
  problem.value = null;
  try {
    const response = await ask('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ id_token: statement }),
      headers: { 'content-type': 'application/json' },
    });
    const answer = (await response.json()) as { session_token?: string; email?: string };
    if (response.ok && answer.session_token && answer.email) take({ email: answer.email, pass: answer.session_token });
    else if (response.status === 403) problem.value = NOT_PERMITTED;
    else if (response.status === 503) problem.value = '遊戲伺服器還沒有設定登入，所以現在誰都進不來。';
    else problem.value = 'Google 的登入沒有成功，請再試一次。';
  } catch {
    problem.value = '連不上遊戲伺服器，請再試一次。';
  }
  isSigningIn.value = false;
}

/** Asks whether the pass still counts, behind the open page. Without an answer everything stays as it is. */
export async function check() {
  const kept = account.peek();
  if (!kept) return;
  try {
    const response = await ask('/auth/status', { headers: passHeader() });
    // Meanwhile somebody may have signed out or in again.
    if (account.peek()?.pass !== kept.pass) return;
    if (response.status === 401) return passRefused();
    if (!response.ok) return;
    const { authorized, session_token: renewed } = (await response.json()) as { authorized?: boolean; session_token?: string };
    if (authorized === false) leave(NOT_PERMITTED);
    else if (renewed) take({ ...kept, pass: renewed });
  } catch {
    // No connection, or it does not wake up.
  }
}

if (typeof addEventListener === 'function') {
  // Signing in or out in one tab counts for all of them.
  addEventListener('storage', (e) => {
    if (e.key === STORE) account.value = read();
  });
}
