import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { drawing } from './cannot_draw.ts';
import { FurnitureBatch } from './furniture_batch.ts';
import { looks } from './looks.ts';

const SIZE = 220;
let made: Record<string, string> | null = null;

/** Small pictures of furniture with its eyes open, drawn once. None where the browser cannot draw them. */
export const thumbnails = (ids: string[]): Record<string, string> => (made ??= drawing(() => draw(ids)) ?? {});

function draw(ids: string[]): Record<string, string> {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  const scene = new Scene();
  const sun = new DirectionalLight('#fff1d8', 1.6);
  sun.position.set(-2, 5, 3);
  const furniture = new FurnitureBatch();
  scene.add(new HemisphereLight('#ffffff', '#e8cfae', 2.3), sun, ...furniture.parts);
  const camera = new PerspectiveCamera(30, 1, 0.1, 30);
  const pictures: Record<string, string> = {};
  for (const id of ids) {
    const { width, depth, height } = looks[id]!.size;
    const far = Math.max(width, depth, height) * 1.55 + 1.3;
    camera.position.set(far * 0.42, height / 2 + far * 0.85, far * 0.85);
    camera.lookAt(0, height / 2, 0);
    furniture.update([{ key: id, look: id, x: 0, y: 0, z: 0, ux: 0, uy: 1, light: 1, alive: { since: 0, stride: 0, moving: false, action: undefined } }]);
    furniture.update([{ key: id, look: id, x: 0, y: 0, z: 0, ux: 0, uy: 1, light: 1, alive: { since: 1, stride: 0, moving: false } }]);
    renderer.render(scene, camera);
    pictures[id] = renderer.domElement.toDataURL();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}
