import { readyFurniture } from 'furnicrazy-core/content';
import {
  Camera,
  DataTexture,
  FloatType,
  GLSL3,
  Mesh,
  PlaneGeometry,
  RedFormat,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Texture,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Material,
  type WebGLRenderer,
} from 'three';
import type { Frame } from './frame.ts';
import { looks } from './looks.ts';

/** How sight ends on screen. All in metres. */
export const SHADE = {
  /** Half width of the soft edge along everything that blocks sight. */
  softness: 0.42,
  /** Over this distance the picture fades out towards the end of sight. */
  rim: 1.7,
};

const SIZE = 256;
const MOST_BLOCKERS = 512;
const MOST_OBJECTS = 1024;
/** Heights above the floor are kept up to this many metres. */
const HIGHEST = 4;

/** How an area of the house takes the light. */
export const enum Lit {
  /** Where the lowest furniture would be seen, so nothing stands unnoticed on lit floor. */
  Floor = 0,
  /** Like the floor in front of it, judged for the tallest furniture. */
  Wall = 1,
  /** All of it at once, by whether it is in sight. */
  Object = 2,
}

/**
 * Darkens everything wherever the player cannot see. A small picture of the sight circle is computed with the same
 * formula as the rules. Blurred, it is looked up by the material of the house. Furniture looks up the heights in it, for
 * how much of a piece is in sight depends on how tall that is: so it comes out of the dark bit by bit, as the floor does.
 */
export class SightShade {
  private readonly targets = [0, 1, 2].map(() => new WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false }));
  private readonly blockers = new DataTexture(new Float32Array(MOST_BLOCKERS * 8), MOST_BLOCKERS, 2, RGBAFormat, FloatType);
  private readonly brightness = new DataTexture(new Uint8Array(MOST_OBJECTS), MOST_OBJECTS, 1, RedFormat, UnsignedByteType);
  private readonly levels = new Float32Array(MOST_OBJECTS);
  private readonly slots: Map<string, number>;
  private readonly camera = new Camera();
  private readonly sightPass: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly blurPass: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly scene = new Scene();
  private readonly uniforms = {
    uSight: { value: null as Texture | null },
    uRaw: { value: null as Texture | null },
    uFloor: { value: 0 },
    uObjects: { value: this.brightness },
    uEye: { value: new Vector2() },
    uShowAll: { value: 0 },
    uRange: { value: 6 },
  };

  constructor(slots: Map<string, number>) {
    this.slots = slots;
    this.uniforms.uRaw.value = this.targets[0]!.texture;
    this.uniforms.uSight.value = this.targets[2]!.texture;
    const heights = readyFurniture().map((id) => looks[id]!.size.height);
    // One centimetre off the real heights, so that nothing is ever exactly at the limit.
    this.sightPass = this.pass(sightShader(Math.min(...heights) - 0.01, Math.max(...heights) + 0.01), {
      uEye: { value: new Vector3() },
      uBlockers: { value: this.blockers },
      uCount: { value: 0 },
      uFloor: this.uniforms.uFloor,
      uRange: this.uniforms.uRange,
    });
    this.blurPass = this.pass(BLUR, { uFrom: { value: null }, uStep: { value: new Vector2() } });
  }

  private pass(fragmentShader: string, uniforms: Record<string, { value: unknown }>) {
    const vertexShader = 'out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0., 1.); }';
    const material = new ShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, uniforms, vertexShader, fragmentShader });
    const mesh = new Mesh(new PlaneGeometry(2, 2), material);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Makes a material of the house obey the shade. Its geometry needs `aLit` and `aSlot`. */
  apply(material: Material) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aLit; attribute float aSlot;\nvarying vec3 vPlace; varying vec3 vFacing; flat varying float vLit; flat varying float vSlot;',
        )
        .replace(
          '#include <fog_vertex>',
          '#include <fog_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.)).xyz; vFacing = normal; vLit = aLit; vSlot = aSlot;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${HOUSE_SHADE}`)
        .replace('#include <opaque_fragment>', 'outgoingLight *= houseLight();\n#include <opaque_fragment>');
    };
  }

  /**
   * Makes a material of furniture obey the shade. `parts` holds, for every instance of its batch, the outline of the body
   * that the part belongs to: x, y, and its direction; half its length and width, its top, and how it takes the light.
   */
  applyToBodies(material: Material, parts: Texture) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, { uParts: { value: parts } });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform highp sampler2D uParts;\nvarying vec3 vPlace; flat varying vec4 vBody; flat varying vec4 vExtent;',
        )
        .replace(
          '#include <fog_vertex>',
          `#include <fog_vertex>
          int part = int(getIndirectIndex(gl_DrawID) + .5);
          vBody = texelFetch(uParts, ivec2(part, 0), 0); vExtent = texelFetch(uParts, ivec2(part, 1), 0);
          vPlace = (modelMatrix * batchingMatrix * vec4(transformed, 1.)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${BODY_SHADE}`)
        .replace('#include <opaque_fragment>', 'outgoingLight *= bodyLight();\n#include <opaque_fragment>');
    };
  }

  /** Fixed things brighten and darken over a moment instead of at once. */
  private fadeObjects(seen: Map<string, boolean>, seconds: number) {
    const data = this.brightness.image.data as Uint8Array;
    const step = 1 - Math.exp(-seconds * 9);
    for (const [id, slot] of this.slots) {
      const level = this.levels[slot]! + ((seen.get(id) ? 1 : 0) - this.levels[slot]!) * step;
      this.levels[slot] = level;
      data[slot] = Math.round(level * 255);
    }
    this.brightness.needsUpdate = true;
  }

  /** `floor` is the height of the floor of the storey that is shown. */
  update(renderer: WebGLRenderer, sight: Frame['sight'], floor: number, seconds: number) {
    this.uniforms.uFloor.value = floor;
    this.uniforms.uShowAll.value = sight ? 0 : 1;
    if (!sight) return;
    this.fadeObjects(sight.seenSolids, seconds);
    const { eye, blockers, range } = sight;
    this.uniforms.uRange.value = range;
    const data = this.blockers.image.data as Float32Array;
    const count = Math.min(MOST_BLOCKERS, blockers.length);
    for (let i = 0; i < count; i++) {
      const b = blockers[i]!;
      data.set([b.x, b.y, b.ux, b.uy], i * 4);
      data.set([b.hx + b.r, b.hy + b.r, b.top, (b.stand ? 1 : 0) + (b.loose ? 2 : 0)], (MOST_BLOCKERS + i) * 4);
    }
    this.blockers.needsUpdate = true;
    this.sightPass.material.uniforms.uEye!.value.set(eye.x, eye.y, eye.z);
    this.sightPass.material.uniforms.uCount!.value = count;
    this.uniforms.uEye.value.set(eye.x, eye.y);

    const [raw, half, blurred] = this.targets as [WebGLRenderTarget, WebGLRenderTarget, WebGLRenderTarget];
    this.draw(renderer, this.sightPass, raw);
    const blur = this.blurPass.material.uniforms;
    const step = SHADE.softness / REACH / (2 * range);
    blur.uFrom!.value = raw.texture;
    blur.uStep!.value.set(step, 0);
    this.draw(renderer, this.blurPass, half);
    blur.uFrom!.value = half.texture;
    blur.uStep!.value.set(0, step);
    this.draw(renderer, this.blurPass, blurred);
  }

  private draw(renderer: WebGLRenderer, mesh: Mesh, target: WebGLRenderTarget) {
    this.scene.clear();
    this.scene.add(mesh);
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }

  dispose() {
    for (const t of this.targets) t.dispose();
    this.blockers.dispose();
    this.brightness.dispose();
    this.sightPass.material.dispose();
    this.blurPass.material.dispose();
  }
}

/** The same formula as `hiddenBelow` in the rules. Red: the lowest furniture would be seen here. Green: the tallest would. The rest: up to which height nothing is seen. */
const sightShader = (lowest: number, tallest: number) => `
precision highp float; precision highp sampler2D;
in vec2 vAt; out vec4 colour;
uniform vec3 uEye; uniform sampler2D uBlockers; uniform int uCount; uniform float uFloor; uniform float uRange;
void main() {
  vec2 d = vAt * uRange;
  float hidden = -1e9, ground = uFloor;
  for (int i = 0; i < uCount; i++) {
    vec4 a = texelFetch(uBlockers, ivec2(i, 0), 0), b = texelFetch(uBlockers, ivec2(i, 1), 0);
    vec2 e = uEye.xy - a.xy;
    vec2 start = vec2(dot(e, a.zw), -e.x * a.w + e.y * a.z), way = vec2(dot(d, a.zw), -d.x * a.w + d.y * a.z);
    vec2 inverse = 1. / (way + vec2(equal(way, vec2(0.))) * 1e-9);
    vec2 p = (-b.xy - start) * inverse, q = (b.xy - start) * inverse, near = min(p, q), far = max(p, q);
    float from = max(0., max(near.x, near.y)), to = min(1., min(far.x, far.y));
    bool within = to >= 1. && from < 1.;
    bool stands = mod(b.w, 2.) > .5, loose = b.w > 1.5;
    if (within && stands) ground = max(ground, b.z);
    // The floor under a piece of furniture counts as lit, so that no dark edge shows around it.
    if (to <= from + 1e-6 || (within && loose)) continue;
    if (b.z < uEye.z) hidden = max(hidden, uEye.z - (uEye.z - b.z) / to);
    else if (from > 1e-6) hidden = max(hidden, uEye.z + (b.z - uEye.z) / from);
  }
  float height = floor(clamp((hidden - uFloor) / ${HIGHEST.toFixed(1)}, 0., 1.) * 65535. + .5);
  colour = vec4(hidden < ground + ${lowest.toFixed(3)}, hidden < ground + ${tallest.toFixed(3)}, floor(height / 256.) / 255., mod(height, 256.) / 255.);
}`;

/** Samples to each side in one direction. With fewer, the picture is so coarse that stripes show. */
const REACH = 8;
const BLUR = (() => {
  const bell = Array.from({ length: REACH + 1 }, (_, i) => Math.exp(-((i / REACH) ** 2) * 2));
  const sum = bell.reduce((all, w, i) => all + (i === 0 ? w : 2 * w), 0);
  const [middle, ...sides] = bell.map((w) => (w / sum).toFixed(5));
  return `
precision highp float;
in vec2 vAt; out vec4 colour;
uniform sampler2D uFrom; uniform vec2 uStep;
void main() {
  vec2 at = vAt * .5 + .5;
  colour = texture(uFrom, at) * ${middle};
  ${sides.map((w, i) => `colour += (texture(uFrom, at + uStep * ${i + 1}.) + texture(uFrom, at - uStep * ${i + 1}.)) * ${w};`).join('\n  ')}
}`;
})();

const HOUSE_SHADE = `
varying vec3 vPlace; varying vec3 vFacing; flat varying float vLit; flat varying float vSlot;
uniform sampler2D uSight; uniform sampler2D uObjects; uniform vec2 uEye; uniform float uShowAll; uniform float uRange;
vec2 sightAt(vec2 place) {
  float away = distance(place, uEye);
  float rim = 1. - smoothstep(uRange - ${SHADE.rim.toFixed(3)}, uRange, away);
  return smoothstep(.12, .92, texture2D(uSight, (place - uEye) / (uRange * 2.) + .5).rg) * rim;
}
float houseLight() {
  if (uShowAll > .5) return 1.;
  if (vLit > 1.5) return texelFetch(uObjects, ivec2(int(vSlot + .5), 0), 0).r * (1. - smoothstep(uRange - ${SHADE.rim.toFixed(3)}, uRange + 1., distance(vPlace.xz, uEye)));
  if (vLit < .5) return sightAt(vPlace.xz).r;
  // A wall stands in its own shadow, so look a little in front of it; its top takes the light of the brightest side.
  if (vFacing.y < .5) return sightAt(vPlace.xz + vFacing.xz * .3).g;
  float light = 0.;
  for (int i = 0; i < 4; i++) light = max(light, sightAt(vPlace.xz + (i < 2 ? vec2(float(i) * .8 - .4, 0.) : vec2(0., float(i) * .8 - 2.))).g);
  return light * .85;
}`;

/** Places around a point that are asked, as far as the edge of the shade on the floor is soft: x, y, and how much each counts. */
const TAPS = (() => {
  const count = 20;
  const spread = SHADE.softness * 0.48;
  const taps = Array.from({ length: count }, (_, i) => {
    const away = SHADE.softness * Math.sqrt((i + 0.5) / count);
    // Turned by the golden angle each time, they fill the circle evenly.
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    return [Math.cos(angle) * away, Math.sin(angle) * away, Math.exp(-(away ** 2) / (2 * spread ** 2))] as const;
  });
  const sum = taps.reduce((all, [, , weight]) => all + weight, 0);
  return taps.map(([x, y, weight]) => `vec3(${[x, y, weight / sum].map((v) => v.toFixed(5)).join()})`);
})();
/** How a body takes the light. */
export const enum Seen {
  /** Wherever it is. */
  Always = 0,
  /** Judged only by places under its own outline, for beyond that lies its own shadow. */
  Outline = 1,
  /** It throws no shadow itself. */
  Flat = 2,
}

const BODY_SHADE = `
varying vec3 vPlace; flat varying vec4 vBody; flat varying vec4 vExtent;
uniform sampler2D uRaw; uniform vec2 uEye; uniform float uShowAll; uniform float uRange; uniform float uFloor;
const vec3 TAPS[${TAPS.length}] = vec3[${TAPS.length}](${TAPS.join()});
float isSeen(ivec2 at) {
  vec2 height = texelFetch(uRaw, clamp(at, ivec2(0), ivec2(${SIZE - 1})), 0).ba;
  return float(uFloor + (height.x * 256. + height.y) * ${((255 / 65535) * HIGHEST).toFixed(8)} < vExtent.z);
}
/** Between the points of the coarse picture it goes over evenly, or steps would show. */
float seenAt(vec2 place) {
  vec2 at = ((place - uEye) / (uRange * 2.) + .5) * ${SIZE.toFixed(1)} - .5;
  ivec2 low = ivec2(floor(at));
  vec2 part = fract(at);
  return mix(mix(isSeen(low), isSeen(low + ivec2(1, 0)), part.x), mix(isSeen(low + ivec2(0, 1)), isSeen(low + ivec2(1, 1)), part.x), part.y);
}
vec2 withinOutline(vec2 place) {
  vec2 d = place - vBody.xy, side = vec2(-vBody.w, vBody.z);
  return vBody.xy + vBody.zw * clamp(dot(d, vBody.zw), -vExtent.x, vExtent.x) + side * clamp(dot(d, side), -vExtent.y, vExtent.y);
}
float bodyLight() {
  if (uShowAll > .5 || vExtent.w < .5) return 1.;
  bool isBound = vExtent.w < 1.5;
  float seen = seenAt(isBound ? withinOutline(vPlace.xz) : vPlace.xz);
  // Mostly everything around is in sight, or nothing.
  bool isMixed = seen > 0. && seen < 1.;
  for (int i = 0; i < 4; i++) {
    vec2 place = vPlace.xz + ${SHADE.softness.toFixed(3)} * (i < 2 ? vec2(float(i) * 2. - 1., 0.) : vec2(0., float(i) * 2. - 5.));
    isMixed = isMixed || seenAt(isBound ? withinOutline(place) : place) != seen;
  }
  if (isMixed) {
    seen = 0.;
    for (int i = 0; i < ${TAPS.length}; i++) {
      vec2 place = vPlace.xz + TAPS[i].xy;
      seen += TAPS[i].z * seenAt(isBound ? withinOutline(place) : place);
    }
  }
  return smoothstep(.12, .92, seen) * (1. - smoothstep(uRange - ${SHADE.rim.toFixed(3)}, uRange, distance(vPlace.xz, uEye)));
}`;
