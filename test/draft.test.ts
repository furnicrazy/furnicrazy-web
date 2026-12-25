import type { Numbers } from 'furnicrazy-core/content';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** As much of a browser as the draft needs. Its storage outlives a reload of the page. */
class Store {
  kept = new Map<string, string>();
  full = false;
  getItem = (key: string) => this.kept.get(key) ?? null;
  setItem(key: string, value: string) {
    if (this.full) throw new Error('full');
    this.kept.set(key, value);
  }
  numbers = (key: string) => JSON.parse(this.kept.get(key) ?? 'null') as { numbers: Numbers; basedOn: Numbers } | null;
}
/** Whatever is published at the moment must not matter here. */
function freshStore() {
  const store = new Store();
  store.setItem('furnicrazy.published', JSON.stringify({ numbers: {}, sureUntil: 0 }));
  return store;
}
let local: Store;
let tab: Store;
let listeners: ((e: { key: string }) => void)[];
beforeEach(() => {
  [local, tab, listeners] = [freshStore(), new Store(), []];
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', tab);
  vi.stubGlobal('addEventListener', (_: string, heard: (e: { key: string }) => void) => listeners.push(heard));
});
afterEach(() => vi.unstubAllGlobals());

/** Opens the page anew: everything that is not kept is gone. */
async function load() {
  vi.resetModules();
  listeners = [];
  const draft = await import('../src/tuning/draft.ts');
  const { published, take } = await import('../src/tuning/published.ts');
  const publish = (numbers: Numbers) => take(JSON.stringify({ format: 'tuning', formatVersion: 1, name: 'x', numbers }));
  const list = () => draft.changes.value.map((c) => `${c.owner}.${c.dial.key} ${c.from}→${c.to}`);
  return { ...draft, published, publish, list };
}

describe('the draft', () => {
  it('is still there after the page was closed, and so is the way back', async () => {
    const page = await load();
    page.turn('sofa', 'speed', 2);
    page.turn('sofa', 'hp', 150);
    const again = await load();
    expect(again.draft.value).toEqual({ sofa: { speed: 2, hp: 150 } });
    again.undo();
    expect(again.draft.value).toEqual({ sofa: { speed: 2 } });
    again.redo();
    expect(again.draft.value).toEqual({ sofa: { speed: 2, hp: 150 } });
  });

  it('keeps what is not allowed, and says so, instead of dropping it', async () => {
    const page = await load();
    page.turn('sofa', 'attack.active.dash', 6);
    page.turn('sofa', 'attack.active.seconds', 0.25);
    const again = await load();
    expect(again.draft.value).toEqual({ sofa: { 'attack.active.dash': 6, 'attack.active.seconds': 0.25 } });
    expect(again.mistakes.value).toEqual(['sofa.attack.active.dash: goes at most 2.66 metres in 0.25 seconds']);
  });

  it('is not touched by numbers that came with the page once newer ones have been read', async () => {
    const page = await load();
    page.publish({ vacuum: { speed: 3, hp: 90 } });
    page.follow('vacuum', 'speed');
    page.turn('vacuum', 'hp', 120);
    const again = await load();
    expect(again.published.value).toEqual({ vacuum: { speed: 3, hp: 90 } });
    expect(again.list()).toEqual(['vacuum.speed 3→2.6', 'vacuum.hp 90→120']);
    again.publish({ vacuum: { speed: 3, hp: 90 } });
    expect(again.list()).toEqual(['vacuum.speed 3→2.6', 'vacuum.hp 90→120']);
    expect(again.clashes.value).toEqual([]);
  });

  it('moves on to newer published numbers, also when an older state is brought back', async () => {
    const page = await load();
    page.turn('sofa', 'speed', 2);
    page.turn('sofa', 'hp', 150);
    page.publish({ fridge: { hp: 200 } });
    expect(page.list()).toEqual(['sofa.speed 2.6→2', 'sofa.hp 1→150']);
    page.undo();
    // The fridge does not turn up as a change that nobody made.
    expect(page.list()).toEqual(['sofa.speed 2.6→2']);
    expect(page.draft.value.fridge).toEqual({ hp: 200 });
  });

  it('names numbers changed on both sides until one gives way', async () => {
    const page = await load();
    page.turn('sofa', 'hp', 150);
    page.publish({ sofa: { hp: 80 } });
    expect(page.clashes.value).toEqual([{ owner: 'sofa', key: 'hp' }]);
    page.putBack('sofa', 'hp');
    expect(page.clashes.value).toEqual([]);
    expect(page.list()).toEqual([]);
  });

  it('follows another tab, and undoes one thing at a time', async () => {
    const page = await load();
    page.turn('sofa', 'hp', 150);
    local.setItem('furnicrazy.tuning', JSON.stringify({ numbers: { sofa: { hp: 150 }, fridge: { hp: 200 } }, basedOn: {} }));
    for (const heard of listeners) heard({ key: 'furnicrazy.tuning' });
    expect(page.list()).toEqual(['sofa.hp 1→150', 'fridge.hp 1→200']);
    page.undo();
    expect(page.list()).toEqual(['sofa.hp 1→150']);
  });

  it('keeps a number that was put back, also when another tab has not heard of the newest ones', async () => {
    const newest = { sofa: { speed: 2.4 } };
    const a = await load();
    const hearA = [...listeners];
    // The second tab was opened before anything was published.
    const b = await load();
    const hearB = [...listeners];
    a.publish(newest);
    for (const heard of hearB) heard({ key: 'furnicrazy.published' });
    expect(b.published.value).toEqual(newest);
    a.turn('sofa', 'speed', 2);
    for (const heard of hearB) heard({ key: 'furnicrazy.tuning' });
    b.turn('fridge', 'speed', 2);
    for (const heard of hearA) heard({ key: 'furnicrazy.tuning' });
    expect(a.list()).toEqual(['sofa.speed 2.4→2', expect.stringContaining('fridge.speed')]);
  });

  it('stays with the newest numbers when an older answer comes late', async () => {
    let answer!: (r: Response) => void;
    vi.stubGlobal('fetch', () => new Promise<Response>((done) => (answer = done)));
    await load();
    const { published, readNewest, take } = await import('../src/tuning/published.ts');
    const file = (speed: number) => JSON.stringify({ format: 'tuning', formatVersion: 1, name: 'x', numbers: { sofa: { speed } } });
    const slow = readNewest();
    take(file(3), true);
    answer(new Response(file(2)));
    await slow;
    expect(published.value).toEqual({ sofa: { speed: 3 } });
  });

  it('can still be undone after it was published, one step at a time', async () => {
    const page = await load();
    page.turn('sofa', 'hp', 150);
    page.turn('pouf', 'hp', 80);
    page.publish({ sofa: { hp: 150 }, pouf: { hp: 80 } });
    expect(page.list()).toEqual([]);
    page.undo();
    expect(page.list()).toEqual(['pouf.hp 80→1']);
    page.undo();
    expect(page.list()).toEqual(['sofa.hp 150→1', 'pouf.hp 80→1']);
    expect(page.canUndo.value).toBe(false);
    page.redo();
    page.redo();
    expect(page.list()).toEqual([]);
  });

  it('passes over steps that would change nothing any more', async () => {
    const page = await load();
    page.turn('sofa', 'hp', 150);
    page.turn('pouf', 'hp', 80);
    // Somebody else has gone back with the pouf in the meantime.
    local.setItem('furnicrazy.tuning', JSON.stringify({ numbers: { sofa: { hp: 150 } }, basedOn: {} }));
    for (const heard of listeners) heard({ key: 'furnicrazy.tuning' });
    page.undo();
    expect(page.list()).toEqual(['sofa.hp 1→150', 'pouf.hp 1→80']);
    page.undo();
    page.undo();
    expect(page.list()).toEqual([]);
  });

  it('goes to another device in an address, and is a change like any other there', async () => {
    const page = await load();
    page.publish({ fridge: { hp: 90 }, sofa: { speed: 2 } });
    page.turn('vacuum', 'skill.grind.range', 1.25);
    page.turn('fridge', 'hp', 140);
    page.follow('sofa', 'speed');
    const { linkEnd, readLink } = await import('../src/tuning/link.ts');
    const end = linkEnd(page.changes.value);
    expect(end).toBe('#draft?vacuum.skill.grind.range=1.25&sofa.speed=&fridge.hp=140');
    const wanted = page.list();

    local = freshStore();
    tab = new Store();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', tab);
    const there = await load();
    there.publish({ fridge: { hp: 90 }, sofa: { speed: 2 } });
    const carried = (await import('../src/tuning/link.ts')).readLink(end)!;
    expect(there.changedBy(carried).map((d) => d.dial.key)).toEqual(['skill.grind.range', 'speed', 'hp']);
    there.carry(carried);
    expect(there.list()).toEqual(wanted);
    there.undo();
    expect(there.list()).toEqual([]);
    expect(readLink('#sofa')).toBeNull();
    expect(readLink('#draft?sofa.wings=2&ghost.hp=1&sofa.hp=abc&nonsense')).toEqual([]);
    // Trying out how far such an attack goes would never end.
    expect(readLink('#draft?vacuum.skill.suck.range=1e999&sofa.speed=-1&fridge.hp=1e9&pouf.hp=90')).toEqual([{ owner: 'pouf', key: 'hp', value: 90 }]);
  });

  it('is nothing for whoever has never changed anything', async () => {
    const page = await load();
    page.publish({ sofa: { hp: 80 } });
    expect(page.list()).toEqual([]);
    expect(local.numbers('furnicrazy.tuning')).toBeNull();
  });

  it('says when the browser cannot keep it', async () => {
    const page = await load();
    local.full = true;
    page.turn('sofa', 'hp', 150);
    expect(page.isKept.value).toBe(false);
    expect(page.draft.value).toEqual({ sofa: { hp: 150 } });
  });
});

describe('the published numbers', () => {
  const file = (numbers: Numbers) => JSON.stringify({ format: 'tuning', formatVersion: 1, name: 'x', numbers });

  it('do not go back to older ones that are still being given out right after publishing', async () => {
    let answer = file({ sofa: { hp: 80 } });
    vi.stubGlobal('fetch', async () => new Response(answer));
    vi.useFakeTimers();
    await load();
    const { take } = await import('../src/tuning/published.ts');
    take(file({ sofa: { hp: 90 } }), true);
    const again = await load();
    const { readNewest } = await import('../src/tuning/published.ts');
    await readNewest();
    expect(again.published.value).toEqual({ sofa: { hp: 90 } });
    vi.advanceTimersByTime(6 * 60_000);
    answer = file({ sofa: { hp: 95 } });
    await readNewest();
    expect(again.published.value).toEqual({ sofa: { hp: 95 } });
    vi.useRealTimers();
  });

  it('are those before a mistake, and every version tells what it changed', async () => {
    const commits = ['c3', 'c2', 'c1'].map((sha, i) => ({
      sha,
      commit: { message: i === 1 ? 'slower' : 'Update tuning.json', committer: { date: '2027-01-01T00:00:00Z' } },
    }));
    const files: Record<string, string> = {
      c3: `${file({ sofa: { hp: 90 } })} and the rest of what stood there`,
      c2: JSON.stringify({ ...JSON.parse(file({ sofa: { hp: 80, wings: 2 } })) }),
      c1: file({}),
    };
    vi.stubGlobal('fetch', async (address: string) => new Response(address.includes('/commits?') ? JSON.stringify(commits) : files[address.split('/')[5]!]!));
    const page = await load();
    const { publishedProblem } = await import('../src/tuning/published.ts');
    const { catchUp, readFiles, editionOf } = await import('../src/tuning/history.ts');
    const list = await catchUp();
    expect(page.published.value).toEqual({ sofa: { hp: 80 } });
    expect(publishedProblem.value).toEqual(['the file is not valid JSON']);
    expect(list.map((r) => r.note)).toEqual(['', 'slower', '']);
    await readFiles(list);
    expect(list.map((r) => editionOf(r))).toEqual([
      { numbers: null, isGood: false, lost: 0 },
      { numbers: { sofa: { hp: 80 } }, isGood: true, lost: 1 },
      { numbers: {}, isGood: true, lost: 0 },
    ]);
  });

  it('stay as they are when the file has a mistake, and it is told', async () => {
    const page = await load();
    const { publishedProblem } = await import('../src/tuning/published.ts');
    page.publish({ sofa: { hp: 80 } });
    expect(page.publish({ sofa: { hp: 9999 } })).toBe(false);
    expect(page.published.value).toEqual({ sofa: { hp: 80 } });
    expect(publishedProblem.value).toEqual(['sofa.hp: must be from 1 to 400']);
  });
});
