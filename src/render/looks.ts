import {
  allFurniture,
  allNpcs,
  eyes,
  marks,
  shards,
  sharedClips,
  sharedMotions,
  things,
  type Character,
  type Clip,
  type Furniture,
  type Model,
  type MotionRef,
} from 'furnicrazy-core/content';

/** A model together with everything it can do. */
export interface Look {
  model: Model;
  motions: Record<string, MotionRef>;
  /** Metres; zero for things without a body of their own. */
  size: { width: number; depth: number; height: number };
  /** How large the shadow of such a thing is, metres. */
  shadow?: number;
}

export const clips: Record<string, Clip> = { ...sharedClips };
export const looks: Record<string, Look> = {};
const NO_SIZE = { width: 0, depth: 0, height: 0 };

export const characters: Record<string, Character | Furniture> = {};
for (const character of [...allFurniture, ...allNpcs]) {
  characters[character.id] = character;
  const motions: Record<string, MotionRef> = { hide: { clip: 'drowsy' } };
  // A character's own clips are kept apart from others of the same name.
  for (const [name, clip] of Object.entries(character.clips ?? {})) clips[`${character.id}/${name}`] = clip;
  for (const [name, motion] of Object.entries(character.model.motions ?? {})) {
    motions[name] = character.clips?.[motion.clip] ? { ...motion, clip: `${character.id}/${motion.clip}` } : motion;
  }
  // How high it goes is up to the rules.
  if ('ready' in character) motions.jump = { clip: 'jump' };
  looks[character.id] = { model: character.model, motions, size: character.size };
}
looks.eyes = { model: eyes, motions: {}, size: NO_SIZE };
looks.shards = { model: shards, motions: {}, size: NO_SIZE, shadow: 0.8 };
for (const [name, model] of Object.entries(things)) looks[name] = { model, motions: {}, size: NO_SIZE, shadow: 0.34 };

/** A mark is drawn like anything else that moves, with one motion that goes on and on. */
export const markLook = (name: string) => `mark:${name}`;
for (const [name, { model, clip }] of Object.entries(marks)) {
  clips[markLook(name)] = clip;
  looks[markLook(name)] = { model, motions: { show: { clip: markLook(name) } }, size: NO_SIZE };
}

export const motionOf = (look: string, name: string | undefined): MotionRef | undefined =>
  name === undefined ? undefined : (looks[look]?.motions[name] ?? sharedMotions[name]);

/** The colour a piece of furniture is remembered by. */
export const mainColour = (id: string) => Object.values(looks[id]!.model.colours)[0]!;
