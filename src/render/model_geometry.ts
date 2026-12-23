import {
  BufferAttribute,
  CatmullRomCurve3,
  Color,
  Euler,
  LatheGeometry,
  MathUtils,
  Matrix4,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Model, Part, Shape, V3 } from 'furnicrazy-core/content';

/** One moving part of a model, relative to its pivot, with colours in the vertices. */
export interface JointGeometry {
  fill: BufferGeometry;
  /** A slightly larger dark copy whose inside shows as an outline. */
  outline?: BufferGeometry;
}
const OUTLINE_WIDTH = 0.014;

function boxGeometry({ size: [w, h, d], r = 0.02, top }: Extract<Shape, { kind: 'box' }>) {
  const g = mergeVertices(new RoundedBoxGeometry(w, h, d, r < 0.03 ? 1 : 2, r).deleteAttribute('uv'), 1e-5);
  g.translate(0, h / 2, 0);
  if (!top) return g;
  const [left, right, back, front] = top;
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const f = y / h;
    const kx = 1 - (f * (left + right)) / w;
    const kz = 1 - (f * (back + front)) / d;
    const slopeX = ((-(left + right) / w) * x + (left - right) / 2) / h;
    const slopeZ = ((-(back + front) / d) * z + (back - front) / 2) / h;
    p.setXYZ(i, x * kx + (f * (left - right)) / 2, y, z * kz + (f * (back - front)) / 2);
    v.set(n.getX(i) / kx, 0, n.getZ(i) / kz);
    v.y = n.getY(i) - slopeX * v.x - slopeZ * v.z;
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function geometryOf(shape: Shape): BufferGeometry {
  switch (shape.kind) {
    case 'box':
      return boxGeometry(shape);
    case 'ball':
      return new SphereGeometry(0.5, 16, 10)
        .scale(...(shape.size as [number, number, number]))
        .translate(0, shape.size[1] / 2, 0)
        .deleteAttribute('uv');
    case 'tube': {
      const curve = new CatmullRomCurve3(shape.path.map((p) => new Vector3(...p)));
      const ends = [shape.path[0]!, shape.path.at(-1)!].map((p) => new SphereGeometry(shape.r, 8, 6).translate(...(p as [number, number, number])));
      return mergeGeometries([new TubeGeometry(curve, shape.path.length * 4, shape.r, 8), ...ends]).deleteAttribute('uv');
    }
    case 'lathe':
      return turned(shape.profile);
    case 'cyl': {
      const { r, rTop = r, h, bevel = 0.01 } = shape;
      const quarter = [0, 30, 60, 90].map(MathUtils.degToRad);
      const lower = quarter.map((a) => [r - bevel + bevel * Math.sin(a), bevel - bevel * Math.cos(a)] as const);
      const upper = quarter.map((a) => [rTop - bevel + bevel * Math.cos(a), h - bevel + bevel * Math.sin(a)] as const);
      return turned([[0, 0], ...lower, ...upper, [0, h]]);
    }
  }
}
const turned = (profile: readonly (readonly [number, number])[]) =>
  new LatheGeometry(
    profile.map(([r, y]) => new Vector2(Math.max(r, 1e-4), y)),
    20,
  ).deleteAttribute('uv');

function mirrored(part: Part): Part {
  const { shape } = part;
  const flip = ([x, y, z]: V3): V3 => [-x, y, z];
  const turn = part.rot;
  let other: Shape = shape;
  if (shape.kind === 'tube') other = { ...shape, path: shape.path.map(flip) };
  if (shape.kind === 'box' && shape.top) other = { ...shape, top: [shape.top[1], shape.top[0], shape.top[2], shape.top[3]] };
  const joint = part.mirrorX === true ? part.joint : part.mirrorX;
  return { ...part, shape: other, at: part.at && flip(part.at), rot: turn && [turn[0], -turn[1], -turn[2]], joint, mirrorX: undefined };
}

/** Joint name -> geometry. Parts without a joint are on 'body'. */
export function modelGeometry(model: Model, scale = 1): Record<string, JointGeometry> {
  const joints: Record<string, { fill: BufferGeometry[]; outline: BufferGeometry[] }> = {};
  for (const part of model.parts.flatMap((p) => (p.mirrorX ? [p, mirrored(p)] : [p]))) {
    const joint = part.joint ?? 'body';
    const pivot = model.joints?.[joint]?.pivot ?? [0, 0, 0];
    const colour = new Color(model.colours[part.paint]);
    const [rx, ry, rz] = (part.rot ?? [0, 0, 0]).map(MathUtils.degToRad) as [number, number, number];
    const g = geometryOf(part.shape);
    g.applyMatrix4(new Matrix4().makeRotationFromEuler(new Euler(rx, ry, rz)).setPosition(...((part.at ?? [0, 0, 0]) as [number, number, number])));
    g.translate(-pivot[0], -pivot[1], -pivot[2]);
    paint(g, colour);
    const list = (joints[joint] ??= { fill: [], outline: [] });
    list.fill.push(g);
    if (part.outline !== false) list.outline.push(outlineOf(g, colour, OUTLINE_WIDTH / scale));
  }
  return Object.fromEntries(
    Object.entries(joints).map(([name, { fill, outline }]) => [
      name,
      { fill: mergeGeometries(fill), outline: outline.length > 0 ? mergeGeometries(outline) : undefined },
    ]),
  );
}

function paint(g: BufferGeometry, colour: Color) {
  const { count } = g.attributes.position!;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colour.toArray(colours, i * 3);
  g.setAttribute('color', new BufferAttribute(colours, 3));
}

function outlineOf(g: BufferGeometry, colour: Color, width: number) {
  const o = g.clone();
  const p = o.attributes.position!;
  const n = o.attributes.normal!;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * width, p.getY(i) + n.getY(i) * width, p.getZ(i) + n.getZ(i) * width);
  paint(o, colour.clone().multiplyScalar(0.28));
  return o;
}
