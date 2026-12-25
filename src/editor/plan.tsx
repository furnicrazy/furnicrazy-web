import { useRef } from 'preact/hooks';
import { language, words } from '../words/index.ts';
import type { SceneFile } from 'furnicrazy-core';
import { find, floorColour, footprintOf, objectName, snap, SNAP, thingColour, type List, type Selected } from './house_file.ts';

const MARGIN = 40;

interface Props {
  file: SceneFile;
  storey: string;
  selected: Selected | null;
  select(what: Selected | null): void;
  /** Called while dragging; `begins` is true for the first change of a drag. */
  move(dx: number, dy: number, begins: boolean): void;
  reshape(change: (item: SceneFile[List][number]) => void, begins: boolean): void;
}

/** The part of a wall that is there, between and beside its openings. */
function wallPieces(wall: SceneFile['walls'][number]) {
  const pieces: [number, number, number, number][] = [];
  for (let i = 0; i < wall.path.length - 1; i++) {
    const [ax, ay] = wall.path[i]!;
    const [bx, by] = wall.path[i + 1]!;
    const length = Math.abs(bx - ax) + Math.abs(by - ay);
    const [dx, dy] = [Math.sign(bx - ax), Math.sign(by - ay)];
    let at = 0;
    const openings = (wall.openings ?? []).filter((o) => o.segment === i).sort((p, q) => p.from - q.from);
    for (const o of [...openings, { from: length, to: length }]) {
      if (o.from > at) pieces.push([ax + dx * at, ay + dy * at, ax + dx * o.from, ay + dy * o.from]);
      at = o.to;
    }
  }
  return pieces;
}

/** Has a field that is still being typed in take over what is in it, as long as the thing it belongs to is selected. */
function leaveField() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/** English names are long: on something narrow they run along it. */
const LETTER = 9;
const isTooWide = (name: string, width: number, depth: number) => language === 'en' && depth > width && name.length * LETTER > width;

/** The house from above, to drag things about in. */
export function Plan({ file, storey, selected, select, move, reshape }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean; end: number | 'corner' | null } | null>(null);
  const [width, depth] = file.size;

  const place = (e: PointerEvent) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };
  const grab =
    (what: Selected | null, end: number | 'corner' | null = null) =>
    (e: PointerEvent) => {
      e.stopPropagation();
      leaveField();
      if (what) select(what);
      drag.current = { ...place(e), moved: false, end };
      svg.current!.setPointerCapture(e.pointerId);
    };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || !selected) return;
    const now = place(e);
    const dx = snap(now.x - d.x);
    const dy = snap(now.y - d.y);
    if (dx === 0 && dy === 0) return;
    const begins = !d.moved;
    if (d.end === null) move(dx, dy, begins);
    else {
      reshape((item) => {
        if ('path' in item && typeof d.end === 'number') {
          const [x, y] = item.path[d.end]!;
          const other = item.path[d.end === 0 ? 1 : 0]!;
          // Walls stay level or upright: only their length changes.
          item.path[d.end] = x === other[0] && y !== other[1] ? [x, y + dy] : [x + dx, y];
        }
        if ('area' in item) item.area = [item.area[0], item.area[1], Math.max(SNAP, item.area[2] + dx), Math.max(SNAP, item.area[3] + dy)];
      }, begins);
    }
    drag.current = { ...d, x: d.x + dx, y: d.y + dy, moved: true };
  };
  const is = (list: List, id: string) => selected?.list === list && selected.id === id;
  const on = <T extends { storey: string }>(items: T[]) => items.filter((i) => i.storey === storey);
  const heightOf = (surface: string) => file.surfaces.find((s) => s.id === surface)?.storey ?? file.objects.find((o) => `${o.id}.top` === surface)?.storey;
  const chosen = selected && find(file, selected);

  return (
    <svg
      ref={svg}
      class="plan"
      viewBox={`${-MARGIN} ${-MARGIN} ${width + MARGIN * 2} ${depth + MARGIN * 2}`}
      onPointerDown={() => (leaveField(), select(null))}
      onPointerMove={onMove}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <rect x={0} y={0} width={width} height={depth} class="ground" />
      {on(file.surfaces).map((s) => (
        <rect
          key={s.id}
          x={s.area[0]}
          y={s.area[1]}
          width={s.area[2]}
          height={s.area[3]}
          fill={floorColour(s.look)}
          class={is('surfaces', s.id) ? 'chosen' : ''}
          onPointerDown={grab({ list: 'surfaces', id: s.id })}
        />
      ))}
      {file.stairs
        .filter((s) => heightOf(s.from) === storey)
        .map((s) => {
          const [x, y, w, d] = s.area;
          const upright = s.climb === 'north' || s.climb === 'south';
          return (
            <g key={s.id} class={is('stairs', s.id) ? 'stairs chosen' : 'stairs'} onPointerDown={grab({ list: 'stairs', id: s.id })}>
              <rect x={x} y={y} width={w} height={d} />
              {Array.from({ length: s.steps - 1 }, (_, i) => {
                const at = (i + 1) / s.steps;
                return upright ? <line key={i} x1={x} x2={x + w} y1={y + d * at} y2={y + d * at} /> : <line key={i} x1={x + w * at} x2={x + w * at} y1={y} y2={y + d} />; // prettier-ignore
              })}
              <text x={x + w / 2} y={y + d / 2}>
                {{ north: '↑', south: '↓', east: '→', west: '←' }[s.climb]}
              </text>
            </g>
          );
        })}
      {on(file.objects).map((o) => {
        const [x, y, w, d] = footprintOf(o);
        return (
          <g key={o.id} class={is('objects', o.id) ? 'object chosen' : 'object'} onPointerDown={grab({ list: 'objects', id: o.id })}>
            <rect x={x} y={y} width={w} height={d} fill={thingColour(o.object)} />
            {Math.min(w, d) > 20 && (
              <text x={x + w / 2} y={y + d / 2} transform={isTooWide(objectName(o.object), w, d) ? `rotate(-90 ${x + w / 2} ${y + d / 2})` : undefined}>
                {objectName(o.object)}
              </text>
            )}
          </g>
        );
      })}
      {on(file.walls).map((wall) => (
        <g key={wall.id} class={is('walls', wall.id) ? 'wall chosen' : 'wall'} onPointerDown={grab({ list: 'walls', id: wall.id })}>
          {wallPieces(wall).map(([x1, y1, x2, y2], i) => (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke-width={wall.thickness} />
          ))}
        </g>
      ))}
      {file.zones
        .filter((z) => heightOf(z.surface) === storey)
        .map((z) => (
          <g key={z.id} class={is('zones', z.id) ? 'zone chosen' : 'zone'}>
            <rect x={z.area[0]} y={z.area[1]} width={z.area[2]} height={z.area[3]} />
            <text x={z.area[0] + 6} y={z.area[1] + 20} onPointerDown={grab({ list: 'zones', id: z.id })}>
              {words.editor.lists.zones}
            </text>
          </g>
        ))}
      {file.storeys[0]!.id === storey && file.entrances.map((e) => <circle key={e.id} cx={e.at[0]} cy={e.at[1]} r={14} class="entrance" />)}
      {chosen && 'area' in chosen && (
        <rect
          class="handle"
          x={chosen.area[0] + chosen.area[2] - 9}
          y={chosen.area[1] + chosen.area[3] - 9}
          width={18}
          height={18}
          onPointerDown={grab(null, 'corner')}
        />
      )}
      {chosen &&
        'path' in chosen &&
        chosen.path.length === 2 &&
        chosen.path.map(([x, y], i) => <circle key={i} class="handle" cx={x} cy={y} r={11} onPointerDown={grab(null, i)} />)}
    </svg>
  );
}
