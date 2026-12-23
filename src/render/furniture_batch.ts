import {
  BackSide,
  BatchedMesh,
  CanvasTexture,
  Color,
  Euler,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import type { Drawn } from './frame.ts';
import { clips, looks } from './looks.ts';
import { modelGeometry, type JointGeometry } from './model_geometry.ts';
import { poseOf, type Offsets } from './pose.ts';

const MOST_PARTS = 1600;
const MOST_BODIES = 240;

/** One part on screen: its place in the batch of fills and in that of outlines. */
type Piece = [fill: number, outline: number];
interface Live {
  look: string;
  joints: [name: string, piece: Piece][];
  eyes: Piece[];
  stars: Piece[];
  /** Colour that was set last. */
  shade: string;
}

function offsetMatrix(o: Offsets | undefined, at: readonly number[]) {
  const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, squash = 0, scale = 0 } = o ?? {};
  const size = 1 + scale;
  // Squashed flat it gets wider, as if its volume stayed the same.
  const wide = size / Math.sqrt(1 + squash);
  return new Matrix4().compose(
    new Vector3(at[0]! + x, at[1]! + y, at[2]! + z),
    new Quaternion().setFromEuler(new Euler(rx * MathUtils.DEG2RAD, ry * MathUtils.DEG2RAD, rz * MathUtils.DEG2RAD, 'YXZ')),
    new Vector3(wide, size * (1 + squash), wide),
  );
}

/** Draws all furniture and people in two draw calls, however many there are. */
export class FurnitureBatch {
  private readonly geometry: Record<string, Record<string, JointGeometry>> = {};
  private readonly ids = new Map<BufferGeometry, number>();
  private readonly fills: BatchedMesh;
  private readonly outlines: BatchedMesh;
  private readonly shadows: InstancedMesh;
  private readonly live = new Map<string, Live>();
  readonly parts: Object3D[];

  constructor() {
    for (const [id, look] of Object.entries(looks)) this.geometry[id] = modelGeometry(look.model, id === 'eyes' ? 0.12 : 1);
    const all = Object.values(this.geometry).flatMap((joints) => Object.values(joints));
    const batch = (list: BufferGeometry[], material: MeshLambertMaterial | MeshBasicMaterial) => {
      const points = list.reduce((n, g) => n + g.attributes.position!.count, 0);
      const indices = list.reduce((n, g) => n + g.index!.count, 0);
      const mesh = new BatchedMesh(MOST_PARTS, points, indices, material);
      mesh.frustumCulled = false;
      for (const g of list) this.ids.set(g, mesh.addGeometry(g));
      return mesh;
    };
    this.fills = batch(
      all.map((j) => j.fill),
      new MeshLambertMaterial({ vertexColors: true }),
    );
    this.outlines = batch(
      all.flatMap((j) => j.outline ?? []),
      new MeshBasicMaterial({ vertexColors: true, side: BackSide }),
    );
    this.shadows = new InstancedMesh(
      new PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: softSquare(), transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      MOST_BODIES,
    );
    this.shadows.frustumCulled = false;
    this.parts = [this.fills, this.outlines, this.shadows];
  }

  update(bodies: Drawn[]) {
    const wanted = new Set(bodies.map((b) => b.key));
    for (const key of this.live.keys()) if (!wanted.has(key)) this.remove(key);
    bodies.slice(0, MOST_BODIES).forEach((body, i) => {
      this.place(body);
      this.placeShadow(body, i);
    });
    this.shadows.count = Math.min(MOST_BODIES, bodies.length);
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  private add({ fill, outline }: JointGeometry): Piece {
    return [this.fills.addInstance(this.ids.get(fill)!), outline ? this.outlines.addInstance(this.ids.get(outline)!) : -1];
  }

  private set([fill, outline]: Piece, matrix: Matrix4) {
    this.fills.setMatrixAt(fill, matrix);
    if (outline >= 0) this.outlines.setMatrixAt(outline, matrix);
  }

  private drop(pieces: Piece[]) {
    for (const [fill, outline] of pieces) {
      this.fills.deleteInstance(fill);
      if (outline >= 0) this.outlines.deleteInstance(outline);
    }
  }

  private remove(key: string) {
    const live = this.live.get(key)!;
    this.drop([...live.joints.map(([, piece]) => piece), ...live.eyes, ...live.stars]);
    this.live.delete(key);
  }

  private place(body: Drawn) {
    const { model, motions, size } = looks[body.look]!;
    let live = this.live.get(body.key);
    if (live && live.look !== body.look) {
      this.remove(body.key);
      live = undefined;
    }
    if (!live) {
      const joints = Object.entries(this.geometry[body.look]!).map(([name, g]): [string, Piece] => [name, this.add(g)]);
      this.live.set(body.key, (live = { look: body.look, joints, eyes: [], stars: [], shade: '' }));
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
    for (const [name, piece] of live.joints) this.set(piece, matrixOf(name));
    this.placeEyes(body, live, root, pose.tell?.scale ?? 0);
    this.placeStars(body, live, size.height);
    this.shade(body, live);
  }

  /** Eyes exist only while revealed; hidden furniture has none that could show by mistake. */
  private placeEyes(body: Drawn, live: Live, root: Matrix4, change: number) {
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
      this.set(piece, root.clone().multiply(new Matrix4().makeScale(scale, scale, scale).setPosition(x + side, y, z)));
    });
  }

  private placeStars(body: Drawn, live: Live, height: number) {
    if (body.alive?.action?.motion !== 'dizzy') {
      this.drop(live.stars.splice(0));
      return;
    }
    if (live.stars.length === 0) {
      live.stars.push(this.add(this.geometry.stars!.body!));
      live.shade = '';
    }
    this.set(live.stars[0]!, new Matrix4().makeRotationY(body.alive.action.at * 18).setPosition(body.x, body.z + height + 0.22, body.y));
  }

  private shade(body: Drawn, live: Live) {
    const shade = `${body.light.toFixed(2)}${body.tint ?? ''}`;
    if (shade === live.shade) return;
    live.shade = shade;
    const colour = new Color(body.tint ?? '#ffffff').multiplyScalar(body.light);
    for (const [fill, outline] of [...live.joints.map(([, piece]) => piece), ...live.eyes, ...live.stars]) {
      this.fills.setColorAt(fill, colour);
      if (outline >= 0) this.outlines.setColorAt(outline, colour);
    }
  }

  private placeShadow(body: Drawn, index: number) {
    const { width, depth } = looks[body.look]!.size;
    const m = new Matrix4()
      .makeRotationY(Math.atan2(body.ux, body.uy))
      .scale(new Vector3(width || 0.8, 1, depth || 0.8))
      .setPosition(body.x + 0.03, body.z + 0.012, body.y + 0.05);
    this.shadows.setMatrixAt(index, m);
  }
}

function softSquare() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  // Rings of growing darkness; canvas filters are missing in some browsers.
  for (let i = 0; i < 14; i++) {
    c.fillStyle = `rgba(42, 28, 16, ${0.12 + i * 0.006})`;
    c.beginPath();
    c.roundRect(2 + i, 2 + i, 60 - 2 * i, 60 - 2 * i, 16 - i);
    c.fill();
  }
  return new CanvasTexture(canvas);
}
