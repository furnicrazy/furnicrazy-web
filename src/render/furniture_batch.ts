import { marks, type Mark } from 'furnicrazy-core/content';
import {
  BackSide,
  BatchedMesh,
  CanvasTexture,
  Color,
  DataTexture,
  Euler,
  FloatType,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import type { Drawn } from './frame.ts';
import { clips, looks, markLook, motionOf } from './looks.ts';
import { modelGeometry, type JointGeometry } from './model_geometry.ts';
import { poseOf, type Alive, type Offsets } from './pose.ts';
import { Seen, type SightShade } from './sight_shade.ts';

const MOST_PARTS = 1600;
const MOST_BODIES = 240;
/** What is looked up for the light keeps this far inside the outline of a body, metres: about as much as the picture of sight is coarse. */
const INSET = 0.06;
/** Things without a size of their own are about this high, metres. */
const LOW = 0.1;
/** Metres that a mark hovers above somebody. */
const HOVERS = 0.2;

/** One part on screen: its place in the batch of fills and in that of outlines. */
type Piece = [fill: number, outline: number];
interface Live {
  look: string;
  joints: [name: string, piece: Piece][];
  eyes: Piece[];
  /** Colour that was set last. */
  shade: string;
}

function offsetMatrix(o: Offsets | undefined, at: readonly number[]) {
  const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, squash = 0, scale = 0, long = 0 } = o ?? {};
  const size = 1 + scale;
  // Squashed flat it gets wider, as if its volume stayed the same.
  const wide = size / Math.sqrt(1 + squash);
  return new Matrix4().compose(
    new Vector3(at[0]! + x, at[1]! + y, at[2]! + z),
    new Quaternion().setFromEuler(new Euler(rx * MathUtils.DEG2RAD, ry * MathUtils.DEG2RAD, rz * MathUtils.DEG2RAD, 'YXZ')),
    new Vector3(wide, size * (1 + squash), wide * (1 + long)),
  );
}

/** What the shade has to know about the body that a part belongs to, in the order in which it is looked up. */
type Outline = [x: number, y: number, ux: number, uy: number, hx: number, hy: number, top: number, seen: Seen];
function outlineOf({ look, x, y, z, ux, uy, own }: Drawn): Outline {
  const { width, depth, height } = looks[look]!.size;
  const long = Math.hypot(ux, uy) || 1;
  const seen = own ? Seen.Always : width > 0 ? Seen.Outline : Seen.Flat;
  return [x, y, ux / long, uy / long, Math.max(0, depth / 2 - INSET), Math.max(0, width / 2 - INSET), z + (height || LOW), seen];
}

/** Many parts drawn in one go, with the outline of its body for each of them. */
class Batch {
  readonly mesh: BatchedMesh;
  private readonly ids = new Map<BufferGeometry, number>();
  private readonly outlines = new DataTexture(new Float32Array(MOST_PARTS * 8), MOST_PARTS, 2, RGBAFormat, FloatType);

  constructor(list: BufferGeometry[], material: MeshLambertMaterial | MeshBasicMaterial, shade: SightShade | undefined) {
    const points = list.reduce((n, g) => n + g.attributes.position!.count, 0);
    const indices = list.reduce((n, g) => n + g.index!.count, 0);
    this.mesh = new BatchedMesh(MOST_PARTS, points, indices, material);
    this.mesh.frustumCulled = false;
    for (const g of list) this.ids.set(g, this.mesh.addGeometry(g));
    shade?.applyToBodies(material, this.outlines);
  }

  add = (geometry: BufferGeometry) => this.mesh.addInstance(this.ids.get(geometry)!);

  set(part: number, matrix: Matrix4, outline: Outline) {
    this.mesh.setMatrixAt(part, matrix);
    const data = this.outlines.image.data as Float32Array;
    for (let i = 0; i < 4; i++) {
      data[part * 4 + i] = outline[i]!;
      data[(MOST_PARTS + part) * 4 + i] = outline[i + 4]!;
    }
  }

  /** To be called once everything is in its place. */
  done() {
    this.outlines.needsUpdate = true;
  }

  dispose() {
    this.outlines.dispose();
    this.mesh.dispose();
  }
}

/** Draws all furniture and people in two draw calls, however many there are. */
export class FurnitureBatch {
  private readonly geometry: Record<string, Record<string, JointGeometry>> = {};
  private readonly fills: Batch;
  private readonly outlines: Batch;
  private readonly shadows: InstancedMesh;
  private readonly live = new Map<string, Live>();
  /** What shows through whatever is above it, drawn once more on top of everything. */
  private readonly ghost = new Group();
  private readonly ghostLook = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false });
  readonly parts: Object3D[];

  /** Without a shade everything is lit. */
  constructor(shade?: SightShade) {
    for (const [id, look] of Object.entries(looks)) this.geometry[id] = modelGeometry(look.model, id === 'eyes' ? 0.12 : 1);
    const all = Object.values(this.geometry).flatMap((joints) => Object.values(joints));
    this.fills = new Batch(
      all.map((j) => j.fill),
      new MeshLambertMaterial({ vertexColors: true }),
      shade,
    );
    this.outlines = new Batch(
      all.flatMap((j) => j.outline ?? []),
      new MeshBasicMaterial({ vertexColors: true, side: BackSide }),
      shade,
    );
    this.shadows = new InstancedMesh(
      new PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: softSquare(), transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      MOST_BODIES,
    );
    this.shadows.frustumCulled = false;
    this.parts = [this.fills.mesh, this.outlines.mesh, this.shadows, this.ghost];
  }

  update(bodies: Drawn[]) {
    const shown = bodies.slice(0, MOST_BODIES);
    const wanted = new Set(shown.flatMap((body) => [body.key, ...(markOf(body) ? [markKey(body)] : [])]));
    for (const key of this.live.keys()) if (!wanted.has(key)) this.remove(key);
    this.ghost.clear();
    for (const body of shown) this.place(body, outlineOf(body));
    shown.forEach((body, i) => this.placeShadow(body, i));
    this.shadows.count = shown.length;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.fills.done();
    this.outlines.done();
  }

  private add({ fill, outline }: JointGeometry): Piece {
    return [this.fills.add(fill), outline ? this.outlines.add(outline) : -1];
  }

  private set([fill, line]: Piece, matrix: Matrix4, outline: Outline) {
    this.fills.set(fill, matrix, outline);
    if (line >= 0) this.outlines.set(line, matrix, outline);
  }

  private drop(pieces: Piece[]) {
    for (const [fill, outline] of pieces) {
      this.fills.mesh.deleteInstance(fill);
      if (outline >= 0) this.outlines.mesh.deleteInstance(outline);
    }
  }

  private remove(key: string) {
    const live = this.live.get(key)!;
    this.drop([...live.joints.map(([, piece]) => piece), ...live.eyes]);
    this.live.delete(key);
  }

  private place(body: Drawn, outline: Outline) {
    const { model, motions } = looks[body.look]!;
    let live = this.live.get(body.key);
    if (live && live.look !== body.look) {
      this.remove(body.key);
      live = undefined;
    }
    if (!live) {
      const joints = Object.entries(this.geometry[body.look]!).map(([name, g]): [string, Piece] => [name, this.add(g)]);
      this.live.set(body.key, (live = { look: body.look, joints, eyes: [], shade: '' }));
    }

    const pose = poseOf(motions, clips, body.alive, body.struck);
    const root = new Matrix4()
      .makeRotationY(Math.atan2(body.ux, body.uy))
      .setPosition(body.x, body.z, body.y)
      .multiply(offsetMatrix(pose.root, [0, 0, 0]));
    const done: Record<string, Matrix4> = {};
    const matrixOf = (name: string): Matrix4 =>
      (done[name] ??= (() => {
        const joint = model.joints?.[name];
        if (!joint) return root;
        const from = joint.parent ? model.joints![joint.parent]!.pivot : [0, 0, 0];
        const at = joint.pivot.map((v, i) => v - from[i]!);
        return (joint.parent ? matrixOf(joint.parent) : root).clone().multiply(offsetMatrix(pose[name], at));
      })());
    for (const [name, piece] of live.joints) {
      this.set(piece, matrixOf(name), outline);
      if (body.through) this.showThrough(this.geometry[body.look]![name]!, matrixOf(name));
    }
    this.placeEyes(body, live, root, pose.tell?.scale ?? 0, outline);
    this.shade(body, live);
    const mark = markOf(body);
    if (!mark) return;
    const [right, down] = PLACES[marks[mark]!.at];
    const { x, z } = new Vector3().setFromMatrixPosition(matrixOf('head'));
    const place = { x: x + right, y: z + down, z: body.z + looks[body.look]!.size.height + HOVERS, ux: 0, uy: 1 };
    const alive: Alive = { since: 9, stride: 0, moving: false, action: { motion: 'show', at: body.alive!.since } };
    // It takes the light of whoever it belongs to.
    this.place({ key: markKey(body), look: markLook(mark), ...place, light: body.light, alive }, outline);
  }

  private showThrough({ fill }: JointGeometry, matrix: Matrix4) {
    const mesh = new Mesh(fill, this.ghostLook);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    mesh.renderOrder = 1;
    this.ghost.add(mesh);
  }

  /** Eyes exist only while revealed; hidden furniture has none that could show by mistake. */
  private placeEyes(body: Drawn, live: Live, root: Matrix4, change: number, outline: Outline) {
    const socket = looks[body.look]!.model.sockets?.tell;
    if (!body.alive || !socket) {
      this.drop(live.eyes.splice(0));
      return;
    }
    while (live.eyes.length < 2) {
      live.eyes.push(this.add(this.geometry.eyes!.body!));
      live.shade = '';
    }
    const scale = Math.max(0.001, socket.size * (1 + change));
    live.eyes.forEach((piece, i) => {
      const side = ((i ? 1 : -1) * socket.gap) / 2;
      const [x, y, z] = socket.at;
      const matrix = root.clone().multiply(new Matrix4().makeScale(scale, scale, scale).setPosition(x + side, y, z));
      this.set(piece, matrix, outline);
      if (body.through) this.showThrough(this.geometry.eyes!.body!, matrix);
    });
  }

  private shade(body: Drawn, live: Live) {
    const shade = `${body.light.toFixed(2)}${body.tint ?? ''}`;
    if (shade === live.shade) return;
    live.shade = shade;
    const colour = new Color(body.tint ?? '#ffffff').multiplyScalar(body.light);
    for (const [fill, outline] of [...live.joints.map(([, piece]) => piece), ...live.eyes]) {
      this.fills.mesh.setColorAt(fill, colour);
      if (outline >= 0) this.outlines.mesh.setColorAt(outline, colour);
    }
  }

  private placeShadow(body: Drawn, index: number) {
    const { size, shadow = 0 } = looks[body.look]!;
    // What is low throws less of it.
    const spread = Math.min(1, 0.72 + size.height * 0.7);
    const m = new Matrix4()
      .makeRotationY(Math.atan2(body.ux, body.uy))
      .scale(new Vector3(size.width * spread || shadow, 1, size.depth * spread || shadow))
      .setPosition(body.x + 0.03, body.z + 0.012, body.y + 0.05);
    this.shadows.setMatrixAt(index, m);
  }

  dispose() {
    this.fills.dispose();
    this.outlines.dispose();
  }
}

/** Where a mark is on the picture, metres to the right and down from the head, or from the middle of whoever has none. */
const PLACES: Record<Mark['at'], [right: number, down: number]> = { above: [0, -0.48], corner: [0.27, -0.27], around: [0, 0] };
/** The mark that belongs to what somebody is doing. */
const markOf = ({ look, alive }: Drawn) => (alive ? motionOf(look, alive.action?.motion)?.mark : undefined);
const markKey = ({ key }: Drawn) => `${key}:mark`;

function softSquare() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  // Rings of growing darkness; canvas filters are missing in some browsers.
  for (let i = 0; i < 14; i++) {
    // Black, so that it cannot be seen where the floor is dark.
    c.fillStyle = `rgba(0, 0, 0, ${0.1 + i * 0.006})`;
    c.beginPath();
    c.roundRect(2 + i, 2 + i, 60 - 2 * i, 60 - 2 * i, 16 - i);
    c.fill();
  }
  return new CanvasTexture(canvas);
}
