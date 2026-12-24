import { TICKS_PER_SECOND, TOP_SPEED, type Rules } from 'furnicrazy-core';
import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
} from 'three';

/** Colours on the floor; the legend of the page uses the same. */
export const MARKS = {
  body: '#2f6bff',
  hurts: '#ff5a4d',
  moves: '#8a5cf0',
  reach: '#d4362a',
  sight: '#1f8d80',
};
const JUST_ABOVE = 0.02;
const STEPS = 72;

type Area =
  | { kind: 'cone'; range: number; cosine: number }
  | { kind: 'around'; grow: number }
  | { kind: 'sweep'; length: number; half: number; from: number; to: number };
interface Hit {
  area: Area;
  damage: number;
}
type Point = [x: number, z: number];

const fill = (colour: string) => new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.3, depthWrite: false, side: DoubleSide });
const FILLS = { hurts: fill(MARKS.hurts), moves: fill(MARKS.moves) };
const line = (colour: string) => new LineBasicMaterial({ color: colour });
const LINES = { body: line(MARKS.body), reach: line(MARKS.reach), sight: line(MARKS.sight), hurts: line(MARKS.hurts), moves: line(MARKS.moves) };

/** Front is +z here, and an angle turns the way the rules turn it. */
const at = (angle: number, distance: number): Point => [-Math.sin(angle) * distance, Math.cos(angle) * distance];

function sector(from: number, to: number, radius: number): Point[] {
  const whole = to - from >= 2 * Math.PI - 1e-6;
  const arc = Array.from({ length: STEPS + 1 }, (_, i) => at(from + ((to - from) * i) / STEPS, radius));
  return whole ? arc : [[0, 0], ...arc];
}
/** What a bar covers that is `half` as thick to each side and turns about one of its ends. */
function swept(from: number, to: number, length: number, half: number): Point[] {
  const far = length + half;
  const more = Math.asin(half / far);
  if (to - from + 2 * more >= 2 * Math.PI) return sector(0, 2 * Math.PI, far);
  const [, ...arc] = sector(from - more, to + more, far);
  return [at(from - Math.PI / 2, half), ...arc, at(to + Math.PI / 2, half)];
}
/** A rectangle with everything within `grow` of it. `ahead` stretches it to the front. */
function rounded(halfWidth: number, halfDepth: number, grow: number, ahead: number): Point[] {
  const corners: Point[] = [
    [halfWidth, halfDepth + ahead],
    [-halfWidth, halfDepth + ahead],
    [-halfWidth, -halfDepth],
    [halfWidth, -halfDepth],
  ];
  return corners.flatMap(([x, z], i) =>
    Array.from({ length: 9 }, (_, k): Point => {
      const angle = ((i + k / 8) * Math.PI) / 2;
      return [x + Math.cos(angle) * grow, z + Math.sin(angle) * grow];
    }),
  );
}
/** The outline of what one hit covers, seen from the furniture, whose front is +z. */
export function outlineOf(area: Area, size: { width: number; depth: number }, ahead: number): Point[] {
  if (area.kind === 'around') return rounded(size.width / 2, size.depth / 2, area.grow, ahead);
  const half = area.kind === 'cone' ? Math.acos(area.cosine) : 0;
  const points = area.kind === 'cone' ? sector(-half, half, area.range) : swept(area.from, area.to, area.length, area.half);
  // Whoever runs ahead covers this at the start, at the end, and in between.
  return ahead > 0 ? hull([...points, ...points.map(([x, z]): Point => [x, z + ahead])]) : points;
}

/** The shortest line around all points. */
function hull(points: Point[]): Point[] {
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => {
    const kept: Point[] = [];
    for (const p of list) {
      while (kept.length > 1) {
        const [a, b] = [kept.at(-2)!, kept.at(-1)!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        kept.pop();
      }
      kept.push(p);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.toReversed())];
}

function outline(points: Point[], material: LineBasicMaterial) {
  const geometry = new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(
      points.flatMap(([x, z]) => [x, JUST_ABOVE, z]),
      3,
    ),
  );
  return new LineLoop(geometry, material);
}
function filled(points: Point[], material: MeshBasicMaterial) {
  const triangles = points.flatMap((_, i) => (i > 0 && i < points.length - 1 ? [points[0]!, points[i]!, points[i + 1]!] : []));
  const geometry = new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(
      triangles.flatMap(([x, z]) => [x, JUST_ABOVE, z]),
      3,
    ),
  );
  return new Mesh(geometry, material);
}

export interface Shown {
  /** Which attack's area to draw. */
  slot: 'attack' | 'skill' | null;
  /** Metres from the front at which it still hurts, as it was tried out. */
  reach: number | null;
  body: boolean;
  sight: boolean;
}

/** Every hit of an action, with how far the furniture has run by the end of that phase. */
export function hitsOf(rules: Rules, id: string, slot: 'attack' | 'skill'): { hit: Hit; ahead: number }[] {
  const action = rules.actions[rules.kinds[id]?.slots[slot] ?? ''];
  return (action?.phases ?? []).flatMap((phase) =>
    (phase.each ?? [])
      .filter((ref) => ref.use === 'attack.hit')
      .map((ref) => ({
        hit: ref.with as Hit,
        ahead: Math.min(TOP_SPEED, phase.dash ?? 0) * (Math.max(1, Math.round(phase.seconds * TICKS_PER_SECOND)) / TICKS_PER_SECOND),
      })),
  );
}

/** What the numbers mean, drawn on the floor around the furniture. */
export function marksFor(rules: Rules, id: string, size: { width: number; depth: number; height: number }, shown: Shown): Group {
  const group = new Group();
  const parts: Object3D[] = [];
  if (shown.body) {
    const box = new LineSegments(new EdgesGeometry(new BoxGeometry(size.width, size.height, size.depth)), LINES.body);
    box.position.y = size.height / 2;
    parts.push(box);
  }
  if (shown.slot) {
    for (const { hit, ahead } of hitsOf(rules, id, shown.slot)) {
      const what = hit.damage > 0 ? 'hurts' : 'moves';
      const points = outlineOf(hit.area, size, ahead);
      parts.push(filled(points, FILLS[what]), outline(points, LINES[what]));
    }
    if (shown.reach) {
      const z = size.depth / 2 + shown.reach;
      const tick = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([-0.5, JUST_ABOVE * 2, z, 0.5, JUST_ABOVE * 2, z], 3));
      parts.push(new LineSegments(tick, LINES.reach));
    }
  }
  const sight = rules.kinds[id]?.sight;
  if (shown.sight && sight) {
    // Where the picture gets darker, and where it ends.
    parts.push(outline(sector(0, 2 * Math.PI, sight), LINES.sight));
  }
  return parts.length > 0 ? group.add(...parts) : group;
}

/** How far around the furniture the marks go, for choosing how much to show. */
export function extentOf(rules: Rules, id: string, size: { width: number; depth: number }, shown: Shown): number {
  const points = shown.slot ? hitsOf(rules, id, shown.slot).flatMap(({ hit, ahead }) => outlineOf(hit.area, size, ahead)) : [];
  const farthest = points.reduce((most, [x, z]) => Math.max(most, Math.hypot(x, z)), 0);
  return Math.max(farthest, shown.slot && shown.reach ? size.depth / 2 + shown.reach : 0, shown.sight ? (rules.kinds[id]?.sight ?? 0) : 0);
}

export function clear(group: Group) {
  group.traverse((o) => 'geometry' in o && (o.geometry as BufferGeometry).dispose());
  group.clear();
}
