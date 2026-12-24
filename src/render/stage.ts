import type { Scene as House } from 'furnicrazy-core';
import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshLambertMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import type { Frame } from './frame.ts';
import { FurnitureBatch } from './furniture_batch.ts';
import { brightnessSlots, houseMesh, slidingDoorMesh } from './house_mesh.ts';
import { SightShade } from './sight_shade.ts';

/** Height of the camera above the feet of the player's own furniture, metres. */
const CAMERA_HEIGHT = 11;
/** More pixels than this per point cost a lot and show little. */
const MOST_PIXELS_PER_POINT = 1.5;

export interface FreeCamera {
  from: [x: number, height: number, y: number];
  to: [x: number, height: number, y: number];
  fieldOfView: number;
}

/** Draws one house and what is in it onto a canvas. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** Radius of the circle that fits the shorter side of the picture, so that no screen shape shows more than another. */
  shownRadius: number;
  /** Looks from anywhere instead of from straight above. */
  freeCamera: FreeCamera | null = null;
  private readonly camera = new PerspectiveCamera(50, 1, 1, 60);
  private readonly furniture: FurnitureBatch;
  private readonly shade: SightShade;
  private readonly doors = new Map<string, { mesh: Mesh; homeX: number; homeY: number; travelX: number; travelY: number }>();
  /** Everything fixed, one group per storey. */
  private readonly storeys: Group[];
  private readonly floors: number[];
  private shown = -1;
  private readonly observer: ResizeObserver;
  private height = Number.NaN;
  private drawnAt = 0;

  /** `framed`: how far around the middle the picture reaches, in metres. */
  constructor(canvas: HTMLCanvasElement, house: House, framed: number) {
    this.shownRadius = framed;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    // Only the house casts these; they are redrawn when a door moves.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.background = new Color('#000000');

    const slots = brightnessSlots(house);
    this.floors = house.storeys;
    const material = new MeshLambertMaterial({ vertexColors: true });
    this.shade = new SightShade(slots);
    this.shade.apply(material);
    this.furniture = new FurnitureBatch(this.shade);
    this.storeys = house.storeys.map((_, storey) => {
      const walls = new Mesh(houseMesh(house, storey, slots), material);
      walls.castShadow = walls.receiveShadow = true;
      return new Group().add(walls);
    });
    for (const mover of house.movers) {
      const panel = house.solids.find((s) => s.id === mover.id)!;
      const mesh = new Mesh(slidingDoorMesh(panel, slots.get(mover.id)!), material);
      mesh.castShadow = true;
      mesh.position.set(mover.homeX, panel.bottom, mover.homeY);
      this.doors.set(mover.id, { mesh, ...mover });
      this.storeys[panel.storey]!.add(mesh);
    }
    this.scene.add(...this.storeys, ...this.furniture.parts);
    this.addLights(house);
    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(canvas);
    this.fit();
  }

  private addLights(house: House) {
    const [width, depth] = house.size;
    const reach = Math.max(width, depth) * 0.75;
    const sun = new DirectionalLight('#fff1d8', 1.25);
    sun.position.set(width / 2 - 4, 16, depth / 2 - 6);
    sun.target.position.set(width / 2, 0, depth / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.04;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 50 });
    this.scene.add(new HemisphereLight('#ffffff', '#e8cfae', 2.3), sun, sun.target);
  }

  fit() {
    const { clientWidth, clientHeight } = this.renderer.domElement;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, MOST_PIXELS_PER_POINT));
    this.renderer.setSize(clientWidth, clientHeight, false);
    const aspect = clientWidth / clientHeight;
    const half = Math.atan((this.shownRadius * 1.02) / CAMERA_HEIGHT);
    this.camera.aspect = aspect;
    this.camera.fov = (aspect >= 1 ? half : Math.atan(Math.tan(half) / aspect)) * 2 * MathUtils.RAD2DEG;
    this.camera.updateProjectionMatrix();
  }

  draw(frame: Frame) {
    const now = performance.now();
    const seconds = Math.min(0.1, (now - this.drawnAt) / 1000);
    this.drawnAt = now;
    this.showStorey(frame.storey);
    for (const [id, open] of frame.movers) this.moveDoor(id, open);
    this.furniture.update(frame.bodies);
    this.shade.update(this.renderer, frame.sight, this.floors[frame.storey]!, seconds);
    this.aim(frame.feet, seconds);
    this.renderer.render(this.scene, this.camera);
  }

  private showStorey(storey: number) {
    if (storey === this.shown) return;
    this.shown = storey;
    this.storeys.forEach((group, i) => (group.visible = i === storey));
    this.renderer.shadowMap.needsUpdate = true;
  }

  private moveDoor(id: string, open: number) {
    const door = this.doors.get(id);
    if (!door) return;
    const x = door.homeX + door.travelX * open;
    const y = door.homeY + door.travelY * open;
    if (door.mesh.position.x === x && door.mesh.position.z === y) return;
    door.mesh.position.x = x;
    door.mesh.position.z = y;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private aim(feet: Frame['feet'], seconds: number) {
    if (this.freeCamera) {
      const { from, to, fieldOfView } = this.freeCamera;
      this.camera.up.set(0, 1, 0);
      this.camera.fov = fieldOfView;
      this.camera.position.set(...from);
      this.camera.lookAt(...to);
      this.camera.updateProjectionMatrix();
      return;
    }
    // Follows changes of height with a little delay, so that stairs do not shake the picture.
    this.height = Number.isNaN(this.height) ? feet.z : this.height + (feet.z - this.height) * (1 - Math.exp(-seconds * 8));
    this.camera.up.set(0, 0, -1);
    this.camera.position.set(feet.x, CAMERA_HEIGHT + this.height, feet.y);
    this.camera.lookAt(feet.x, 0, feet.y);
  }

  dispose() {
    this.observer.disconnect();
    this.shade.dispose();
    this.furniture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
