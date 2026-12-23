import { compileScene, ContentError, createMatch, sceneSchema, type SceneFile } from 'furnicrazy-core';
import { allObjects, classic, makeRules, objectRules, readyFurniture } from 'furnicrazy-core/content';

/** Everything snaps to this many centimetres. */
export const SNAP = 10;
export const snap = (v: number) => Math.round(v / SNAP) * SNAP;

export type List = 'surfaces' | 'walls' | 'objects' | 'stairs' | 'zones';
export interface Selected {
  list: List;
  id: string;
}
type Area = [number, number, number, number];
type Wall = SceneFile['walls'][number];
type Opening = NonNullable<Wall['openings']>[number];

export const LIST_NAMES: Record<List, string> = { surfaces: '地板', walls: '牆', objects: '東西', stairs: '樓梯', zones: '擺放區' };
export const FLOOR_LOOKS: [string, string][] = [
  ['plank', '木地板'],
  ['tile', '磁磚'],
  ['tatami', '榻榻米'],
];
export const objectName = (id: string) => allObjects.find((o) => o.rules.id === id)?.name ?? id;

/** What stops the house from being played, or an empty list. */
export function problemsOf(file: SceneFile): string[] {
  const parsed = sceneSchema.safeParse(file);
  if (!parsed.success) {
    return parsed.error.issues.map(({ path: [list, place, ...rest], message }) => {
      // Told by its id, not by its place in the list.
      const item = (file as unknown as Record<string, { id?: string }[]>)[String(list)]?.[place as number];
      return `${[list ?? 'file', item?.id ?? place, ...rest].filter((p) => p !== undefined).join('.')}: ${message}`;
    });
  }
  try {
    const kinds = readyFurniture();
    const scene = compileScene(parsed.data, objectRules);
    createMatch(scene, makeRules({ ...classic, furniture: 12 }), Array.from({ length: 8 }, (_, i) => kinds[i % kinds.length]!), kinds, 1); // prettier-ignore
    return [];
  } catch (error) {
    if (error instanceof ContentError) return error.issues;
    throw error;
  }
}

/** What a problem is about, so that it can be selected. */
export function subjectOf(issue: string): Selected | null {
  const found = /^(surfaces|walls|objects|stairs|zones)\.(\w+)[.:]/.exec(issue);
  return found && { list: found[1] as List, id: found[2]! };
}

/** An id nothing else in the house has. */
function freshId(file: SceneFile, name: string) {
  const used = new Set((['surfaces', 'walls', 'objects', 'stairs', 'zones'] as const).flatMap((l) => file[l].map((i) => i.id)));
  for (let n = 1; ; n++) if (!used.has(`${name}_${n}`)) return `${name}_${n}`;
}

/** Changes a copy, so that every step can be undone. */
export function changed(file: SceneFile, change: (copy: SceneFile) => void): SceneFile {
  const copy = structuredClone(file);
  change(copy);
  return copy;
}
export const find = <L extends List>(file: SceneFile, { list, id }: { list: L; id: string }) =>
  file[list].find((i) => i.id === id) as SceneFile[L][number] | undefined;

/** How far a sliding door runs into the wall next to its opening. */
const LEAVES = 20;

/** The floor under a point, or any floor if there is none. */
function floorAt(file: SceneFile, storey: string, x: number, y: number) {
  const here = file.surfaces.filter((s) => s.storey === storey);
  const under = here.findLast(({ area: [left, top, w, d] }) => x >= left && x <= left + w && y >= top && y <= top + d);
  return (under ?? here[0] ?? file.surfaces[0]!).id;
}

/** Adds something in the middle of what is shown. Returns what to select. */
export function add(file: SceneFile, what: 'floor' | 'wall' | 'zone' | 'stairs' | { object: string }, storey: string, x: number, y: number): Selected {
  if (what === 'floor') {
    const id = freshId(file, 'floor');
    file.surfaces.push({ id, storey, area: [snap(x - 150), snap(y - 150), 300, 300], look: 'plank' });
    return { list: 'surfaces', id };
  }
  if (what === 'wall') {
    const id = freshId(file, 'wall');
    file.walls.push({ id, storey, path: [[snap(x - 250), snap(y)], [snap(x + 250), snap(y)]], thickness: 10, height: 240, look: 'plaster', openings: [] }); // prettier-ignore
    return { list: 'walls', id };
  }
  if (what === 'zone') {
    const id = freshId(file, 'zone');
    const surface = floorAt(file, storey, x, y);
    file.zones.push({ id, surface, area: [snap(x - 100), snap(y - 100), 200, 200], max: 6 });
    return { list: 'zones', id };
  }
  if (what === 'stairs') {
    const id = freshId(file, 'stairs');
    const from = floorAt(file, storey, x, y);
    const to = file.objects.find((o) => objectRules[o.object]?.stand);
    file.stairs.push({ id, area: [snap(x - 40), snap(y - 50), 80, 100], climb: 'north', from, to: to ? `${to.id}.top` : from, steps: 4, look: 'steps' });
    return { list: 'stairs', id };
  }
  const id = freshId(file, what.object);
  file.objects.push({ id, storey, object: what.object, at: [snap(x), snap(y)], turn: 0 });
  return { list: 'objects', id };
}

/** Everything that has a place, moved by whole snaps. */
export function move(file: SceneFile, selected: Selected, dx: number, dy: number) {
  const item = find(file, selected);
  if (!item) return;
  if ('path' in item) item.path = item.path.map(([x, y]) => [x + dx, y + dy]);
  else if ('area' in item) {
    const [x, y, w, d] = item.area;
    item.area = [x + dx, y + dy, w, d];
    // What lies on a floor belongs to the floor it is dragged to.
    const key = 'surface' in item ? 'surface' : 'from' in item ? 'from' : null;
    const floor = key && file.surfaces.find((s) => s.id === (item as Record<string, unknown>)[key]);
    if (floor) Object.assign(item, { [key]: floorAt(file, floor.storey, x + dx + w / 2, y + dy + d / 2) });
  } else if ('at' in item) item.at = [item.at[0] + dx, item.at[1] + dy];
}

/** Room for the largest furniture, plus a little. */
const OPENING = 220;

/** Makes a way through a wall, with a sliding door in it if there is room for the door to slide. */
export function addOpening(file: SceneFile, wallId: string, withDoor: boolean): string | null {
  const wall = file.walls.find((w) => w.id === wallId)!;
  const [a, b] = [wall.path[0]!, wall.path[1]!];
  const length = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
  const wide = withDoor ? OPENING + LEAVES : OPENING;
  const needed = withDoor ? wide * 2 - LEAVES + 20 : wide + 20;
  const taken = (wall.openings ?? []).filter((o) => o.segment === 0);
  // The door needs unbroken wall in front of the opening to slide into.
  const reach = withDoor ? wide - LEAVES : 0;
  for (let from = 10 + reach; from + wide + 10 <= length; from += SNAP) {
    if (taken.some((o: Opening) => from - reach < o.to && from + wide > o.from)) continue;
    wall.openings = [...(wall.openings ?? []), { id: `way${(wall.openings?.length ?? 0) + 1}`, segment: 0, from, to: from + wide }];
    if (!withDoor) return null;
    const middle = from + wide / 2;
    const [dx, dy] = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
    const id = freshId(file, 'door');
    // Turned so that it slides back towards the start of the wall.
    const turn = dx > 0 ? 0 : dx < 0 ? 180 : dy > 0 ? 90 : 270;
    file.objects.push({ id, storey: wall.storey, object: 'sliding_door', at: [a[0] + dx * middle, a[1] + dy * middle], turn, size: [wide, 6] });
    return null;
  }
  return `這面牆不夠長，至少要 ${needed} 公分的空間。`;
}

export const footprintOf = (o: SceneFile['objects'][number]): Area => {
  const rules = objectRules[o.object];
  const [long, deep] = o.size ?? rules?.size ?? [50, 50];
  const [w, d] = o.turn % 180 === 0 ? [long, deep] : [deep, long];
  return [o.at[0] - w / 2, o.at[1] - d / 2, w, d];
};
