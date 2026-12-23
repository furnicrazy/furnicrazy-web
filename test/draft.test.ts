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
let local: Store;
let tab: Store;
let listeners: ((e: { key: string }) => void)[];
beforeEach(() => {
  [local, tab, listeners] = [new Store(), new Store(), []];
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
    expect(again.list()).toEqual(['vacuum.hp 90→120', 'vacuum.speed 3→2.6']);
    again.publish({ vacuum: { speed: 3, hp: 90 } });
    expect(again.list()).toEqual(['vacuum.hp 90→120', 'vacuum.speed 3→2.6']);
    expect(again.clashes.value).toEqual([]);
  });

  it('moves on to newer published numbers, also when an older state is brought back', async () => {
    const page = await load();
    page.turn('sofa', 'speed', 2);
    page.turn('sofa', 'hp', 150);
    page.publish({ fridge: { hp: 200 } });
    expect(page.list()).toEqual(['sofa.hp 100→150', 'sofa.speed 2.6→2']);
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
    expect(page.list()).toEqual(['sofa.hp 100→150', 'fridge.hp 100→200']);
    page.undo();
    expect(page.list()).toEqual(['sofa.hp 100→150']);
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

  it('stay as they are when the file has a mistake, and it is told', async () => {
    const page = await load();
    const { publishedProblem } = await import('../src/tuning/published.ts');
    page.publish({ sofa: { hp: 80 } });
    expect(page.publish({ sofa: { hp: 9999 } })).toBe(false);
    expect(page.published.value).toEqual({ sofa: { hp: 80 } });
    expect(publishedProblem.value).toEqual(['sofa.hp: must be from 20 to 400']);
  });
});
