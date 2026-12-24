import { allFloors, allObjects, allWallLooks, type FixedObject, type Floor } from 'furnicrazy-core/content';
import type { Rect, Scene, Solid } from 'furnicrazy-core';
import { BufferGeometry, Color, Float32BufferAttribute, MathUtils, Matrix4 } from 'three';
import { modelGeometry, type JointGeometry } from './model_geometry.ts';
import { Lit } from './sight_shade.ts';

/** x, height, y */
type Point = [number, number, number];

const PLAIN: Record<string, [top: string, side: string]> = {
  steps: ['#fbdcae', '#c98a50'],
  ...Object.fromEntries(allWallLooks.map((w) => [w.id, [w.top, w.side] as const])),
};
const objectOf: Record<string, FixedObject> = Object.fromEntries(allObjects.map((o) => [o.rules.look, o]));
const coloursOf = (look: string): [string, string] => objectOf[look]?.colours ?? PLAIN[look] ?? ['#ff00ff', '#880088'];
const EDGE = '#c98a50';

class MeshBuilder {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly colour: number[] = [];
  private readonly lit: number[] = [];
  private readonly slot: number[] = [];

  /** Corners go around the face; the first two get `low`, the others `high`. */
  face(corners: Point[], normal: Point, low: Color, high: Color, lit: Lit, slot: number) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const c = i < 2 ? low : high;
      this.position.push(...corners[i]!);
      this.normal.push(...normal);
      this.colour.push(c.r, c.g, c.b);
      this.lit.push(lit);
      this.slot.push(slot);
    }
  }

  top([x0, y0, x1, y1]: Rect, height: number, colour: string, lit: Lit = Lit.Floor, slot = 0) {
    const c = new Color(colour);
    this.face([[x0, height, y0], [x0, height, y1], [x1, height, y1], [x1, height, y0]], [0, 1, 0], c, c, lit, slot); // prettier-ignore
  }

  block(area: Rect, bottom: number, top: number, look: string, litTop: Lit, litSide: Lit, slot: number) {
    const [x0, y0, x1, y1] = area;
    const [topColour, sideColour] = coloursOf(look);
    const high = new Color(sideColour);
    // Sides darken towards the floor, which shows how tall something is from straight above.
    const low = high.clone().multiplyScalar(0.62);
    const side = (ax: number, ay: number, bx: number, by: number, n: Point) =>
      this.face([[ax, bottom, ay], [bx, bottom, by], [bx, top, by], [ax, top, ay]], n, low, high, litSide, slot); // prettier-ignore
    this.top(area, top, topColour, litTop, slot);
    side(x0, y1, x1, y1, [0, 0, 1]);
    side(x1, y0, x0, y0, [0, 0, -1]);
    side(x1, y1, x1, y0, [1, 0, 0]);
    side(x0, y0, x0, y1, [-1, 0, 0]);
  }

  /** Puts a model where a solid is, turned by quarters. */
  model(joints: Record<string, JointGeometry>, at: Solid, turn: number, lit: Lit, slot: number) {
    const place = new Matrix4().makeRotationY(-MathUtils.degToRad(turn)).setPosition(at.x, at.bottom, at.y);
    for (const { fill } of Object.values(joints)) {
      const g = fill.clone().applyMatrix4(place);
      const { position, normal, color } = g.attributes;
      const count = g.index?.count ?? position!.count;
      for (let i = 0; i < count; i++) {
        const v = g.index ? g.index.getX(i) : i;
        this.position.push(position!.getX(v), position!.getY(v), position!.getZ(v));
        this.normal.push(normal!.getX(v), normal!.getY(v), normal!.getZ(v));
        this.colour.push(color!.getX(v), color!.getY(v), color!.getZ(v));
        this.lit.push(lit);
        this.slot.push(slot);
      }
    }
  }

  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.colour, 3));
    g.setAttribute('aLit', new Float32BufferAttribute(this.lit, 1));
    g.setAttribute('aSlot', new Float32BufferAttribute(this.slot, 1));
    return g;
  }
}

const floorOf: Record<string, Floor> = Object.fromEntries(allFloors.map((f) => [f.id, f]));
/** Lays the pieces of a floor in rows. */
function layFloor(b: MeshBuilder, area: Rect, height: number, look: string) {
  const { piece, colours, joint, shift = 0 } = floorOf[look] ?? allFloors[0]!;
  const [x0, y0, x1, y1] = area;
  const [w, d] = piece;
  if (joint) b.top(area, height, joint.colour);
  const lift = joint ? 0.003 : 0;
  const [beside, between] = joint ? [joint.beside / 2, joint.between / 2] : [0, 0];
  for (let row = 0; y0 + row * d < y1 - 1e-6; row++) {
    const start = x0 - (row % 2 ? shift * w : 0);
    for (let column = 0; start + column * w < x1 - 1e-6; column++) {
      const x = Math.max(x0, start + column * w);
      const y = y0 + row * d;
      const right = Math.min(x1, start + (column + 1) * w);
      if (right - x < beside * 2 + 1e-3) continue;
      const r: Rect = [x + beside, y + between, right - beside, Math.min(y1, y + d) - between];
      if (r[3] > r[1]) b.top(r, height + lift, colours[(column * 3 + row * 7) % colours.length]!);
    }
  }
}

const areaOf = (s: Solid): Rect => [s.x - s.hx, s.y - s.hy, s.x + s.hx, s.y + s.hy];

/** Which brightness each fixed or sliding object uses. */
export function brightnessSlots(scene: Scene): Map<string, number> {
  const slots = new Map<string, number>();
  for (const s of scene.solids) if (objectOf[scene.looks[s.id]!]) slots.set(s.id, slots.size + 1);
  return slots;
}

/** One storey of the house except what slides, as one mesh. */
export function houseMesh(scene: Scene, storey: number, slots: Map<string, number>): BufferGeometry {
  const b = new MeshBuilder();
  const floor = scene.storeys[storey]!;
  const floors = new Set<string>();
  for (const s of scene.surfaces) {
    if (s.id.endsWith('.top')) continue;
    floors.add(s.id);
    if (Math.abs(s.top - floor) > 0.01) continue;
    layFloor(b, s.area, s.top, s.look);
  }
  for (const solid of scene.solids) {
    if (floors.has(solid.id) || scene.movers.some((m) => m.id === solid.id)) continue;
    const look = scene.looks[solid.id]!;
    // A stair is also seen from the storey it leads up to.
    const leadsHere = look === 'steps' && solid.storey === storey - 1 && leadsUp(scene, solid);
    if (solid.storey !== storey && !leadsHere) continue;
    if (look === 'steps') step(b, solid);
    else if (look === 'house_door' || !objectOf[look]) b.block(areaOf(solid), solid.bottom, solid.top, look, Lit.Wall, Lit.Wall, 0);
    else fixedObject(b, solid, look, scene.turns[solid.id] ?? 0, slots.get(solid.id)!);
  }
  return b.build();
}

/** Whether the stair this step belongs to reaches the next storey. */
function leadsUp(scene: Scene, step: Solid) {
  const stair = step.id.slice(0, step.id.lastIndexOf('.') + 1);
  const next = scene.storeys[step.storey + 1]!;
  return scene.solids.some((s) => s.id.startsWith(stair) && Math.abs(s.top - next) < 0.01);
}

function step(b: MeshBuilder, solid: Solid) {
  const [x0, y0, x1, y1] = areaOf(solid);
  b.block([x0, y0, x1, y1], solid.bottom, solid.top, 'steps', Lit.Floor, Lit.Wall, 0);
  const edge = 0.05;
  b.top(solid.hx > solid.hy ? [x0, y1 - edge, x1, y1] : [x0, y0, x0 + edge, y1], solid.top + 0.004, EDGE);
}

function fixedObject(b: MeshBuilder, solid: Solid, look: string, turn: number, slot: number) {
  // What hides nothing is seen like the floor it lies on.
  const isFlat = !solid.blocksSight;
  const litTop = solid.stand || isFlat ? Lit.Floor : Lit.Object;
  const { model } = objectOf[look]!;
  if (model) return b.model(modelGeometry(model), solid, turn, isFlat ? Lit.Floor : Lit.Object, slot);
  const [x0, y0, x1, y1] = areaOf(solid);
  b.block([x0, y0, x1, y1], solid.bottom, solid.top, look, litTop, isFlat ? Lit.Floor : Lit.Object, slot);
  const lengthwise = solid.hx > solid.hy;
  for (const [a0, c0, a1, c1, colour, lift = 0.004] of objectOf[look]?.patches ?? []) {
    const [u0, v0, u1, v1] = lengthwise ? [a0, c0, a1, c1] : [c0, a0, c1, a1];
    b.top([x0 + (x1 - x0) * u0, y0 + (y1 - y0) * v0, x0 + (x1 - x0) * u1, y0 + (y1 - y0) * v1], solid.top + lift, colour, litTop, slot);
  }
}

/** A paper sliding door around its own origin, so that it only needs to be moved. */
export function slidingDoorMesh(panel: Solid, slot: number): BufferGeometry {
  const b = new MeshBuilder();
  const height = panel.top - panel.bottom;
  b.block([-panel.hx, -panel.hy, panel.hx, panel.hy], 0, height, 'sliding_door', Lit.Object, Lit.Object, slot);
  const alongX = panel.hx > panel.hy;
  const half = alongX ? panel.hx : panel.hy;
  const front = (alongX ? panel.hy : panel.hx) + 0.004;
  const wood = new Color('#a9794a');
  const bar = (from: number, to: number, low: number, high: number) => {
    for (const side of [-1, 1]) {
      const corners = ([[from, low], [to, low], [to, high], [from, high]] as const).map(([a, z]): Point => (alongX ? [a, z, side * front] : [side * front, z, a])); // prettier-ignore
      if (side > 0 !== alongX) corners.reverse();
      b.face(corners, alongX ? [0, 0, side] : [side, 0, 0], wood, wood, Lit.Object, slot);
    }
  };
  for (let i = 0; i <= 6; i++) bar(-half + ((2 * half - 0.04) * i) / 6, -half + ((2 * half - 0.04) * i) / 6 + 0.04, 0, height);
  for (let i = 0; i <= 5; i++) bar(-half, half, ((height - 0.05) * i) / 5, ((height - 0.05) * i) / 5 + 0.05);
  return b.build();
}
