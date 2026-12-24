import { createWorld, makeActor, makeBody, type Rules, step, strokesOf, type World } from 'furnicrazy-core';
import { classic, dialsOf, fullName, type Numbers, onlyChanges, readTuning, readyFurniture } from 'furnicrazy-core/content';
import type { ServerMessage } from 'furnicrazy-core/protocol';
import { describe, expect, it } from 'vitest';
import { detach, differences, rebase, release, restore, toFile, toPublish, turnTo } from '../src/tuning/change.ts';
import { measure, rulesFor, secondsToBreak } from '../src/tuning/measure.ts';
import { odditiesOf, odditiesOfAdult, odditiesOfDog, usesToBreak } from '../src/tuning/oddities.ts';
import { inWords } from '../src/tuning/problems.ts';
import { adviceFor } from '../src/workshop/advice.ts';
import { attackersOf, FACTS, topicOf, tryOut } from '../src/workshop/facts.ts';
import { readNumber, stepped } from '../src/workshop/typing.ts';
import { empty } from './floor.ts';
import { Practice } from '../src/play/practice.ts';
import { outlinesOf } from '../src/workshop/marks.ts';

/** Whether an attack does anything to a pouf that stands `z` metres in front and `x` to the side; null if there is no room for it. */
function touches(rules: Rules, id: string, slot: 'attack' | 'skill', x: number, z: number): boolean | null {
  const [kind, pouf] = [rules.kinds[id]!, rules.kinds.pouf!];
  if (Math.abs(x) < (kind.width + pouf.width) / 2 && Math.abs(z) < (kind.depth + pouf.depth) / 2) return null;
  const world = createWorld(empty, 1);
  // Front is down the plan, so to the right on screen is to the left of the furniture.
  const me = makeBody(kind, 1, 10, 10, 0, 'floor', [0, 1], makeActor(kind));
  const target = makeBody({ ...pouf, mass: 1e9 }, 2, 10 + x, 10 + z, 0, 'floor', [0, 1], makeActor({ ...pouf, hp: 1e9 }));
  world.bodies = [me, target];
  step(world, rules, new Map([[1, { mx: 0, my: 0, press: slot }]]));
  while (me.actor!.action || world.thrown.some((t) => t.left > 0)) step(world, rules, new Map());
  return target.hitTick > 0;
}

describe('turning a number', () => {
  it('counts as a change only while it is not where it was', () => {
    const turned = turnTo({}, 'vacuum', 'speed', 3);
    expect(turned).toEqual({ vacuum: { speed: 3 } });
    expect(turnTo(turned, 'vacuum', 'speed', 2.6)).toEqual({});
  });

  it('can be taken back to what is published, or to having no value of its own', () => {
    const published = { vacuum: { speed: 3 } };
    const turned = turnTo(published, 'vacuum', 'speed', 4);
    expect(restore(turned, published, 'vacuum', 'speed')).toEqual(published);
    expect(release(turned, 'vacuum', 'speed')).toEqual({});
    // Turned by hand to what all the others have, it follows them again; that is one change.
    const followed = turnTo(published, 'vacuum', 'speed', 2.6);
    expect(followed).toEqual({});
    expect(differences(published, followed).map((d) => [d.from, d.to, d.follows])).toEqual([[3, 2.6, true]]);
  });

  it('gets a value of its own without changing it, and then stays where it is', () => {
    let draft = detach({}, 'sofa', 'speed');
    expect(draft).toEqual({ sofa: { speed: 2.6 } });
    expect(dialsOf('sofa', draft).find((d) => d.key === 'speed')).toMatchObject({ value: 2.6, follows: false });
    expect(differences({}, draft)).toEqual([]);
    draft = turnTo(draft, 'shared', 'speed', 3);
    expect(dialsOf('sofa', draft).find((d) => d.key === 'speed')!.value).toBe(2.6);
    expect(toPublish(draft, {})).toEqual(draft);
  });

  it('never loses a value set by hand when the shared one passes it', () => {
    let draft = turnTo({}, 'sofa', 'speed', 2);
    for (const speed of [1.5, 2, 2.4]) draft = turnTo(draft, 'shared', 'speed', speed);
    expect(draft).toEqual({ sofa: { speed: 2 }, shared: { speed: 2.4 } });
    expect(dialsOf('sofa', draft).find((d) => d.key === 'speed')).toMatchObject({ value: 2, follows: false });
    expect(dialsOf('vacuum', draft).find((d) => d.key === 'speed')).toMatchObject({ value: 2.4, follows: true });
  });

  it('is no change if in the end everything is as it was', () => {
    let draft = turnTo({}, 'shared', 'speed', 3);
    draft = turnTo(draft, 'vacuum', 'speed', 2.6);
    expect(differences({}, draft).map((d) => [d.owner, d.from, d.to])).toEqual([
      ['shared', 2.6, 3],
      ['vacuum', 2.6, 2.6],
    ]);
    draft = turnTo(draft, 'shared', 'speed', 2.6);
    expect(differences({}, draft)).toEqual([]);
    expect(onlyChanges(draft)).toEqual({});
  });

  it('leaves what it was given alone', () => {
    const before = Object.freeze({ sofa: Object.freeze({ hp: 80 }) }) as Numbers;
    expect(turnTo(before, 'sofa', 'speed', 2)).toEqual({ sofa: { hp: 80, speed: 2 } });
    expect(before).toEqual({ sofa: { hp: 80 } });
  });

  it('goes from mark to mark with the buttons, wherever it starts', () => {
    const angle = dialsOf('vacuum').find((d) => d.key === 'skill.suck.angle')!;
    expect(angle.value).toBe(70);
    expect([stepped(69.8, 1, angle), stepped(70, 1, angle), stepped(69.8, -1, angle), stepped(70, 10, angle)]).toEqual([70, 75, 65, 120]);
    expect([stepped(angle.most, 1, angle), stepped(angle.least, -1, angle)]).toEqual([angle.most, angle.least]);
  });

  it('understands what people type', () => {
    expect(['2.5', ' 2,5 ', '２．５', '0', '', 'abc', '1e999'].map(readNumber)).toEqual([2.5, 2.5, 2.5, 0, null, null, null]);
  });
});

describe('differences', () => {
  it('list what was changed, but not what only follows', () => {
    const list = differences({ sofa: { hp: 80 } }, { shared: { speed: 3 }, sofa: { speed: 2 } });
    expect(list.map((d) => [d.owner, d.dial.key, d.from, d.to, d.follows])).toEqual([
      ['shared', 'speed', 2.6, 3, false],
      ['sofa', 'speed', 2.6, 2, false],
      ['sofa', 'hp', 80, 1, true],
    ]);
  });

  it('do not list a number of its own that stands as it did, and publishing keeps it', () => {
    const published = { shared: { speed: 3 }, vacuum: { speed: 2.6 } };
    const draft = { vacuum: { speed: 2.6 } };
    expect(differences(published, draft).map((d) => [d.owner, d.from, d.to])).toEqual([['shared', 3, 2.6]]);
    expect(toPublish(draft, published)).toEqual({ vacuum: { speed: 2.6 } });
    expect(toPublish(draft, {})).toEqual({});
  });
});

describe('what the numbers come to', () => {
  /** What is only to be looked at, or shows on the row itself. */
  const NO_FACT = ['jump.height', 'jump.seconds'];
  /** How fast it turns, how long things lie about, and from which height somebody is drawn in who is not hurt by it. */
  const ON_THE_ROW = /\.(aim|stays)$|^skill\.suck\.reach/;
  it('moves with every number that is not folded away, or it is said what to turn instead', async () => {
    const vain: string[] = [];
    for (const id of readyFurniture()) {
      const usual = tryOut({}, id);
      for (const dial of dialsOf(id)) {
        if (dial.rare || NO_FACT.includes(dial.key) || ON_THE_ROW.test(dial.key)) continue;
        const say = (numbers: Numbers) => JSON.stringify(FACTS[topicOf(dial)]!(numbers === usual.numbers ? usual : tryOut(numbers, id), id));
        const [some, ...ends] = [stepped(dial.value, 8, dial), dial.most, dial.least].map((v) => turnTo({}, id, dial.key, v));
        const isMoved = [some!, ...ends].some((n) => say(n) !== say(usual.numbers));
        if (!isMoved && (await adviceFor(id, some!, {}, new AbortController().signal)).length === 0) vain.push(`${id}: ${fullName(dial)}`);
      }
    }
    expect(vain).toEqual([]);
  }, 30_000);

  it('names what would make an attack reach farther where its distance does not', async () => {
    const stop = new AbortController().signal;
    const [advice, ...more] = await adviceFor('vacuum', { vacuum: { 'skill.suck.pull': 0, 'skill.suck.range': 4 } }, {}, stop);
    expect(more).toEqual([]);
    expect(advice).toMatchObject({ keys: ['skill.suck.range'] });
    expect(advice!.text).toMatch(/^真的打得到多遠沒有變，還是 [\d.]+ 公尺。要更遠，可以調.*「吸到嘴邊」的攻擊距離/);
    expect(await adviceFor('fridge', { fridge: { 'attack.hit.length': 1.6 } }, {}, stop)).toEqual([]);
    expect(await adviceFor('vacuum', { vacuum: { 'attack.hit.reach': 1.6 } }, {}, stop)).toEqual([]);
    expect(await adviceFor('washer', { washer: { 'skill.throw.far': 6 } }, {}, stop)).toEqual([]);
  });
});

describe('newer published numbers', () => {
  it('are taken over by an older draft, except where it was changed', () => {
    const basedOn = { sofa: { speed: 2, hp: 80 } };
    const draft = { sofa: { speed: 2.2, hp: 80 }, pouf: { hp: 60 } };
    const published = { sofa: { speed: 2, hp: 90 }, fridge: { hp: 150 } };
    expect(rebase(draft, basedOn, published)).toEqual({
      numbers: { sofa: { speed: 2.2, hp: 90 }, pouf: { hp: 60 }, fridge: { hp: 150 } },
      clashes: [],
    });
  });

  it('are pointed out where both sides changed the same number, and the draft wins', () => {
    const { numbers, clashes } = rebase({ sofa: { hp: 120 } }, { sofa: { hp: 100 } }, { sofa: { hp: 70 } });
    expect(numbers).toEqual({ sofa: { hp: 120 } });
    expect(clashes).toEqual([{ owner: 'sofa', key: 'hp' }]);
  });

  it('that take a number away do so in the draft as well', () => {
    expect(rebase({ sofa: { hp: 80 } }, { sofa: { hp: 80 } }, {}).numbers).toEqual({});
  });
});

describe('what is wrong with a file', () => {
  it('is said in words, never in the words of the program', () => {
    const file = (numbers: unknown) => JSON.stringify({ format: 'tuning', formatVersion: 1, name: 'x', numbers });
    const said = (text: string) => readTuning(text).issues.map(inWords);
    expect(said(file({ sofa: { speed: 99 } }))).toEqual(['單人座沙發的「走路速度」要在 0.5 到 6 之間。']);
    expect(said(file({ sofa: { speed: '3' } }))).toEqual(['單人座沙發的「走路速度」要填數字。']);
    expect(said(file({ sofa: { 'attack.active.dash': 5 } }))).toEqual(['單人座沙發衝得太快：0.35 秒最多衝 3.66 公尺。請縮短距離，或把出招時間加長。']);
    expect(said(file({ vacuum: { 'skill.grind.damage': 999 } }))).toEqual(['吸塵器的「特殊攻擊・吸到嘴邊：傷害」要在 0 到 100 之間。']);
    expect(said(file({ dog: { sight: 99 } }))).toEqual(['狗的「看到：視野範圍」要在 1 到 15 之間。']);
    for (const text of ['{', 'null', '[]', file({ sofa: 3 }), file(3), '{"format":"scene"}', file({ ghost: { hp: 1 } })]) {
      for (const line of said(text)) expect(/^[^a-z]+$/i.test(line.replace(/「ghost.hp」/, '')), line).toBe(true);
    }
  });
});

describe('the file', () => {
  it('is always in the same order and is accepted by the game', () => {
    const a = toFile('x', { sofa: { speed: 2, hp: 80 }, shared: { sight: 5 } });
    expect(a).toBe(toFile('x', { shared: { sight: 5 }, sofa: { hp: 80, speed: 2 } }));
    const { tuning, issues } = readTuning(a);
    expect(issues).toEqual([]);
    expect(onlyChanges(tuning!.numbers)).toEqual({ shared: { sight: 5 }, sofa: { hp: 80, speed: 2 } });
  });
});

describe('measuring', () => {
  const usual = rulesFor({});
  it('agrees with the numbers where those can be read off directly', () => {
    const { attack } = measure(usual, 'fridge');
    expect(attack!.damage).toBe(20);
    // 0.5 wind-up, 0.25 swing, 0.45 recovery.
    expect(attack!.lasts).toBeCloseTo(1.2, 1);
    expect(attack!.startsAfter).toBeGreaterThan(0.5);
  });

  it('knows when an attack can be used again', () => {
    for (const [id, cooldown] of [
      ['fridge', 1.5],
      ['vacuum', 0],
      ['sofa', 3],
    ] as const) {
      const rules = rulesFor({ [id]: { 'attack.cooldown': cooldown } });
      const world = createWorld(empty, 1);
      const me = makeBody(rules.kinds[id]!, 1, 5, 10, 0, 'floor', [1, 0], makeActor(rules.kinds[id]!));
      world.bodies = [me];
      const starts: number[] = [];
      while (starts.length < 2) {
        const before = me.actor!.action;
        step(world, rules, new Map([[1, { mx: 0, my: 0, press: 'attack' }]]));
        if (me.actor!.action && me.actor!.action !== before) starts.push(world.tick);
      }
      expect(measure(rules, id).attack!.again, id).toBeCloseTo((starts[1]! - starts[0]!) / world.hz, 5);
    }
  });

  it('follows the numbers', () => {
    const before = measure(usual, 'sofa');
    const after = measure(rulesFor({ sofa: { speed: 1.3, 'attack.active.dash': 1.1, 'attack.hit.damage': 5 } }), 'sofa');
    expect(after.walk).toBeCloseTo(before.walk * 2, 0);
    expect(after.attack!.damage).toBe(5);
    expect(before.attack!.reach - after.attack!.reach).toBeGreaterThan(1);
    expect(before.attack!.reach - after.attack!.reach).toBeLessThan(1.25);
  });

  it('finds what an attack hits farther off although it misses what is right in front', () => {
    const { attack } = measure(rulesFor({ sofa: { 'attack.hit.grow': 0 } }), 'sofa');
    expect(attack!.damage).toBe(20);
    expect(attack!.reach).toBeGreaterThan(1.8);
  });

  it('comes to an end even with numbers that nobody may play with', () => {
    const wild = { vacuum: { 'skill.suck.range': 1e9, 'skill.vacuuming.seconds': 1e9 }, shared: { speed: -5 } };
    const mended = { vacuum: { 'skill.suck.range': 6, 'skill.vacuuming.seconds': 10 }, shared: { speed: 0.5 } };
    expect(measure(rulesFor(wild), 'vacuum')).toEqual(measure(rulesFor(mended), 'vacuum'));
  });

  it('is about ordinary furniture, not about the numbers of a pouf', () => {
    const heavy = rulesFor({ pouf: { mass: 150, speed: 0.5, hp: 20 } });
    expect(measure(heavy, 'vacuum')).toEqual(measure(usual, 'vacuum'));
  });

  it('knows from how near nobody gets away, which a longer wind-up makes smaller', () => {
    const near = (windup: number) => measure(rulesFor({ fridge: { 'attack.windup.seconds': windup } }), 'fridge').attack!;
    expect(near(0.2).inescapable).toBeGreaterThan(near(0.2).reach);
    expect(near(0.5).inescapable).toBeLessThan(near(0.5).reach);
    expect(near(0.8).inescapable).toBe(0);
  });

  it('counts on an attacker who keeps coming', () => {
    const trap = (move: number) => measure(rulesFor({ vacuum: { 'skill.vacuuming.move': move } }), 'vacuum').skill!.inescapable;
    expect(trap(80)).toBeGreaterThan(trap(0) + 1);
  });

  it('knows that a narrow blow is stepped aside from, however far it goes', () => {
    const topple = (angle: number) => measure(rulesFor({ fridge: { 'skill.hit.angle': angle } }), 'fridge').skill!;
    expect(topple(10).inescapable).toBe(0);
    expect(topple(60).inescapable).toBeGreaterThan(1);
  });

  it('knows what never hurts, and who is not broken within a minute', () => {
    expect(measure(usual, 'robot_vacuum').skill).toMatchObject({ damage: 0, startsAfter: null, reach: 0 });
    const weak = rulesFor({ shared: { hp: 100 }, sofa: { 'attack.hit.damage': 1 } });
    expect(secondsToBreak(weak, 'sofa', 'pouf', 2)).toBeNull();
    expect(secondsToBreak(usual, 'sofa', 'pouf', 2)).toBeLessThan(1.5);
    const seconds = secondsToBreak(rulesFor({ shared: { hp: 100 } }), 'sofa', 'pouf', 2)!;
    // Five hits, one every three seconds or so.
    expect(seconds).toBeGreaterThan(11);
    expect(seconds).toBeLessThan(14);
  });
});

describe('hints about odd numbers', () => {
  const hints = (numbers: Numbers, owner = 'sofa') =>
    odditiesOf(dialsOf(owner, numbers), measure(rulesFor(numbers), owner), { framed: 6, hp: 100, speed: 2.6, weight: 1, adult: 3.8, attackers: [] }).map(
      (o) => [o.keys[0], o.text.slice(0, 6)],
    );
  it('are silent about the usual numbers', () => {
    for (const owner of readyFurniture()) expect(hints({}, owner), owner).toEqual([]);
  });
  it('point at the number that causes it', () => {
    expect(hints({ sofa: { 'attack.windup.seconds': 0.1 } })).toEqual([['attack.windup.seconds', '預備不到 0']]);
    expect(hints({ sofa: { sight: 2 } }).map(([key]) => key)).toEqual(['sight']);
    expect(hints({ sofa: { sight: 8 } }).map(([key]) => key)).toEqual(['sight']);
    expect(hints({ sofa: { 'attack.cooldown': 0 } }).map(([key]) => key)).toEqual(['attack.cooldown']);
    expect(hints({ sofa: { safeFall: 0.5 } }).map(([key]) => key)).toEqual(['safeFall']);
    expect(hints({ sofa: { speed: 4 } }).map(([key]) => key)).toEqual(['speed']);
    expect(hints({ vacuum: { 'skill.suck.pull': 3 } }, 'vacuum').map(([key]) => key)).toEqual(['skill.suck.pull']);
  });
  it('warn of matches that would not end', () => {
    expect(hints({ sofa: { 'attack.cooldown': 20 } })).toEqual([['attack.cooldown', '對方站著不動']]);
    expect(hints({ sofa: { 'attack.hit.damage': 0 } })).toEqual([['attack.hit.damage', '傷害都是 0']]);
    const numbers = { shared: { hp: 900 } };
    const around = { framed: 6, hp: 900, speed: 2.6, weight: 1, adult: 3.8, attackers: attackersOf(numbers) };
    expect(odditiesOf(dialsOf('shared', numbers), null, around, true).map((o) => [o.keys, o.text])).toEqual([
      [['hp'], '對方站著不動，單人座沙發也要 130 秒才打得壞。'],
    ]);
  });
  it('tell when the adult could not catch somebody', () => {
    expect(odditiesOfAdult(3.8, [{ name: '單人座沙發', speed: 2.6 }])).toEqual([]);
    expect(
      odditiesOfAdult(2, [
        { name: '單人座沙發', speed: 2.6 },
        { name: '圓凳', speed: 3 },
      ])[0],
    ).toMatchObject({ keys: ['speed'], text: expect.stringContaining('圓凳') });
  });
  it('tell when nobody could shake off a dog', () => {
    const keys = (numbers: Numbers) => odditiesOfDog(dialsOf('dog', numbers)).map((o) => o.keys[0]);
    expect(keys({})).toEqual([]);
    expect(keys({ dog: { share: 100 } })).toEqual(['share']);
    expect(keys({ dog: { giveUp: 4 } })).toEqual(['giveUp']);
    expect(keys({ dog: { 'rest.least': 9 } })).toEqual(['rest.least']);
  });
  it('tell how much damage would save a hit', () => {
    expect(usesToBreak(20, 100)).toEqual({ uses: 5, fewerFrom: 25 });
    expect(usesToBreak(100, 100)).toEqual({ uses: 1, fewerFrom: null });
    expect(usesToBreak(0, 100)).toBeNull();
  });
});

describe('what is drawn on the floor', () => {
  const rules = rulesFor({});
  /** Whether a point in front (z) and to the side (x) lies in the outline. */
  const inside = (points: [number, number][], x: number, z: number) => {
    let within = false;
    points.forEach(([ax, az], i) => {
      const [bx, bz] = points[(i + 1) % points.length]!;
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) within = !within;
    });
    return within;
  };
  it.each(readyFurniture().flatMap((id) => (['attack', 'skill'] as const).map((slot) => [id, slot] as const)))('is where it hits: %s, %s', (id, slot) => {
    const size = rules.kinds[id]!;
    // What only draws things in is drawn as well, but in another colour.
    const areas = strokesOf(rules, id, slot).flatMap((s) => (s.damage > 0 ? outlinesOf(s, size) : []));
    let compared = 0;
    for (let x = -3; x <= 3; x += 0.5) {
      for (let z = -1; z <= 4; z += 0.5) {
        const hit = touches(rules, id, slot, x, z);
        if (hit === null) continue;
        compared++;
        // A target that is hit reaches into the area: some point of it lies inside, give or take its own half width.
        const near = areas.some((points) =>
          [-0.35, -0.17, 0, 0.17, 0.35].some((dx) => [-0.35, -0.17, 0, 0.17, 0.35].some((dz) => inside(points, x + dx, z + dz))),
        );
        if (hit) expect(near, `${id} hits at ${x}, ${z} but nothing is drawn there`).toBe(true);
        if (areas.some((points) => inside(points, x, z)) && Math.abs(x) < 0.2 && z > 0) expect(hit, `${id} should hit at ${x}, ${z}`).toBe(true);
      }
    }
    expect(compared, id).toBeGreaterThan(50);
  });
});

describe('practice', () => {
  it('goes on when the player is out, until the time is up or one is left', () => {
    const heard: ServerMessage[] = [];
    const practice = new Practice('sofa', (m) => heard.push(m));
    const { world, me } = practice as unknown as { world: World; me: number };
    const overs = () => heard.flatMap((m) => (m.t === 'over' ? [m.places] : []));
    world.damage.push({ to: me, by: 0, amount: 1e6, cause: 'test' });
    for (let i = 0; i < (classic.seconds! + 4) * 30 && overs().length === 0; i++) {
      practice.tick();
      if (practice.players > 1 && world.tick < classic.seconds! * 30) expect(overs()).toEqual([]);
    }
    const [places] = overs();
    expect(practice.players === 1 || world.tick === classic.seconds! * 30).toBe(true);
    expect(places!.at(-1)).toMatchObject({ player: 0, name: '你', points: 0, survived: false });
  });

  it('ends with results when only one is left', () => {
    const heard: ServerMessage[] = [];
    const practice = new Practice('sofa', (m) => heard.push(m), { numbers: 'own' }, { numbers: { sofa: { speed: 1 } } });
    const { world, me } = practice as unknown as { world: World; me: number };
    expect(heard[0]).toMatchObject({ t: 'start', numbers: { sofa: { speed: 1 } } });
    for (const b of world.bodies) if (b.actor && b.id !== me) world.damage.push({ to: b.id, by: me, amount: 1e6, cause: 'test' });
    for (let i = 0; i < 100; i++) practice.tick();
    const over = heard.filter((m) => m.t === 'over');
    expect(over).toHaveLength(1);
    expect(over[0]!.places[0]).toMatchObject({
      player: 0,
      name: '你',
      kind: 'sofa',
      place: 1,
      points: readyFurniture().length + 2,
      broke: readyFurniture().length,
      survived: true,
      unbroken: false,
    });
    expect(over[0]!.places.slice(1).every((p) => p.place === 2 && p.name.startsWith('電腦'))).toBe(true);
  });
});
