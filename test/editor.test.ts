import { allHouses } from 'furnicrazy-core/content';
import { describe, expect, it } from 'vitest';
import { add, addOpening, changed, find, move, problemsOf, subjectOf } from '../src/editor/house_file.ts';
import { houseProblem } from '../src/editor/problems.ts';
import { wholeHouse } from '../src/editor/drawn_house.ts';

const house = allHouses[0]!;
const floor = house.storeys[0]!.id;

describe('drawing a house', () => {
  it('finds nothing wrong with the houses that come with the game', () => {
    for (const file of allHouses) expect(problemsOf(file), file.id).toEqual([]);
  });

  it('says what is wrong in words, and which thing it is', () => {
    const file = changed(house, (f) => void (f.zones[0]!.area = [5000, 5000, 100, 100]));
    const [issue] = problemsOf(file);
    expect(subjectOf(issue!)).toEqual({ list: 'zones', id: house.zones[0]!.id });
    expect(houseProblem(issue!)).toBe(`「${house.zones[0]!.id}」有數字太大、太小或不對。`);
  });

  it('puts a door into a new wall whichever way it runs, with room to slide', () => {
    for (const upright of [false, true]) {
      const file = changed(house, (f) => {
        // An empty house, so that nothing is in the way.
        f.walls = f.walls.slice(0, 1);
        f.objects = [];
        f.stairs = [];
        f.zones = [
          { id: 'a', surface: 'living', area: [520, 640, 660, 240], max: 40 },
          { id: 'b', surface: 'hall', area: [20, 470, 460, 410], max: 40 },
          { id: 'c', surface: 'kitchen', area: [20, 20, 300, 410], max: 40 },
        ];
        const wall = add(f, 'wall', floor, 600, 300);
        if (upright) f.walls.at(-1)!.path = [[600, 50], [600, 560]]; // prettier-ignore
        expect(addOpening(f, wall.id, true)).toBeNull();
      });
      expect(problemsOf(file)).toEqual([]);
      expect(file.objects.map((o) => o.object)).toEqual(['sliding_door']);
    }
  });

  it('takes only files from which nothing is missing, but also houses that are not finished', () => {
    for (const file of allHouses) expect(wholeHouse(file)).toBe(file);
    const without = (key: string) => Object.fromEntries(Object.entries(house).filter(([k]) => k !== key));
    for (const key of ['walls', 'surfaces', 'storeys', 'objects', 'stairs', 'zones', 'size']) expect(wholeHouse(without(key)), key).toBeNull();
    const broken: ((f: typeof house) => void)[] = [
      (f) => void (f.storeys = []),
      (f) => void delete (f.objects[0] as { at?: unknown }).at,
      (f) => void delete (f.walls[0] as { path?: unknown }).path,
      (f) => void (f.surfaces[0]!.area = [1, 2] as unknown as [number, number, number, number]),
    ];
    for (const breakIt of broken) expect(wholeHouse(changed(house, breakIt))).toBeNull();
    for (const nothing of [null, 3, 'x', [], {}]) expect(wholeHouse(nothing)).toBeNull();
    // Dragged out of the house, and without any place for furniture yet.
    const unfinished = changed(house, (f) => {
      f.zones = [];
      f.objects[0]!.at = [-50, 9000];
    });
    expect(problemsOf(unfinished).length).toBeGreaterThan(0);
    expect(wholeHouse(unfinished)).toBe(unfinished);
  });

  it('gives a zone to the floor it is dragged to', () => {
    const file = changed(house, (f) => {
      const zone = add(f, 'zone', floor, 250, 200);
      expect(find(f, { list: 'zones', id: zone.id })!.surface).toBe('kitchen');
      move(f, zone, 600, 0);
    });
    expect(file.zones.at(-1)!.surface).toBe('tatami');
  });
});
