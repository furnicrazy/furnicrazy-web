import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const STORE = 'furnicrazy.account';
let kept: Map<string, string>;
let heard: ((e: { key: string }) => void)[];
/** What was asked of the server, and what it answers next. */
let asked: { path: string; init: RequestInit }[];
let answers: (() => Response)[];
beforeEach(() => {
  [kept, heard, asked, answers] = [new Map(), [], [], []];
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'page.apps.example');
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) }); // prettier-ignore
  vi.stubGlobal('addEventListener', (_: string, listen: (e: { key: string }) => void) => heard.push(listen));
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit = {}) => {
    asked.push({ path: url.pathname, init });
    const answer = answers.shift();
    if (!answer) throw new Error('no connection');
    return answer();
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const json = (status: number, body: unknown) => () => Response.json(body, { status });

/** Opens the page anew: everything that is not kept is gone. */
async function open() {
  vi.resetModules();
  return import('../src/account/account.ts');
}
const signedIn = json(200, { session_token: 'fcz1.a.b', email: 'owner@example.com', is_admin: true });

describe('the sign-in of the back office', () => {
  it('is shut for whoever is not signed in', async () => {
    const page = await open();
    expect([page.account.value, page.isOpen.value]).toEqual([null, false]);
    await page.check();
    expect(asked).toEqual([]);
  });

  it('is still there after the page was closed, without asking Google or waiting for the server', async () => {
    const page = await open();
    answers.push(signedIn);
    await page.signIn('what google states');
    expect(JSON.parse(asked[0]!.init.body as string)).toEqual({ id_token: 'what google states' });
    expect(page.isOpen.value).toBe(true);
    // What Google states is good for an hour and is not kept.
    expect(kept.get(STORE)).not.toContain('what google states');

    asked = [];
    const script = vi.fn();
    vi.stubGlobal('document', { createElement: script });
    const again = await open();
    expect(again.isOpen.value).toBe(true);
    expect(again.account.value).toEqual({ email: 'owner@example.com', pass: 'fcz1.a.b' });
    expect(again.passHeader()).toEqual({ authorization: 'Bearer fcz1.a.b' });
    expect([asked, script.mock.calls]).toEqual([[], []]);
    // The server asleep, or no connection: nobody is thrown out for that.
    await again.check();
    expect(again.isOpen.value).toBe(true);
    answers.push(json(503, {}));
    await again.check();
    expect(again.isOpen.value).toBe(true);
  });

  it('tells an account that may not use it, and stays shut', async () => {
    const page = await open();
    answers.push(json(403, { authorized: false, email: 'other@example.com' }));
    await page.signIn('x');
    expect([page.isOpen.value, page.problem.value]).toEqual([false, expect.stringContaining('沒有使用傢俱後台的權限')]);
    expect(kept.has(STORE)).toBe(false);
  });

  it.each([
    ['no longer permitted', json(200, { authorized: false, email: 'owner@example.com' }), '沒有使用傢俱後台的權限'],
    ['no longer valid', json(401, {}), '重新登入'],
  ])('ends when the pass is %s', async (_, answer, text) => {
    kept.set(STORE, JSON.stringify({ email: 'owner@example.com', pass: 'fcz1.a.b' }));
    const page = await open();
    expect(page.isOpen.value).toBe(true);
    answers.push(answer);
    await page.check();
    expect([page.isOpen.value, page.problem.value, kept.has(STORE)]).toEqual([false, expect.stringContaining(text), false]);
  });

  it('takes over a renewed pass', async () => {
    kept.set(STORE, JSON.stringify({ email: 'owner@example.com', pass: 'fcz1.old.b' }));
    const page = await open();
    answers.push(json(200, { authorized: true, email: 'owner@example.com', session_token: 'fcz1.new.b' }));
    await page.check();
    expect((await open()).account.value?.pass).toBe('fcz1.new.b');
  });

  it('is left on purpose, in all tabs', async () => {
    kept.set(STORE, JSON.stringify({ email: 'owner@example.com', pass: 'fcz1.a.b' }));
    const other = await open();
    const page = await open();
    page.signOut();
    expect([page.isOpen.value, page.problem.value, kept.has(STORE)]).toEqual([false, null, false]);
    heard.forEach((listen) => listen({ key: STORE }));
    expect(other.isOpen.value).toBe(false);
  });

  it('is shut on a published page that nobody has set up, and open only while developing', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    expect((await open()).isOpen.value).toBe(true);
    vi.stubEnv('DEV', false);
    expect((await open()).isOpen.value).toBe(false);
  });

  it('does not take anything else that lies in its place', async () => {
    for (const odd of ['{', 'null', '5', '{"email":"x"}', '{"email":1,"pass":2}']) {
      kept.set(STORE, odd);
      expect((await open()).isOpen.value, odd).toBe(false);
    }
  });
});
