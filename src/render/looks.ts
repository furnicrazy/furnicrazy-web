import {
  allFurniture,
  allNpcs,
  eyes,
  shards,
  sharedClips,
  stars,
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
}

export const clips: Record<string, Clip> = { ...sharedClips };
export const looks: Record<string, Look> = {};
const NO_SIZE = { width: 0, depth: 0, height: 0 };

export const characters: Record<string, Character | Furniture> = {};
for (const character of [...allFurniture, ...allNpcs]) {
  characters[character.id] = character;
  const motions: Record<string, MotionRef> = { dizzy: { clip: 'dizzy' }, hide: { clip: 'drowsy' } };
  // A character's own clips are kept apart from others of the same name.
  for (const [name, clip] of Object.entries(character.clips ?? {})) clips[`${character.id}/${name}`] = clip;
  for (const [name, motion] of Object.entries(character.model.motions ?? {})) {
    motions[name] = character.clips?.[motion.clip] ? { ...motion, clip: `${character.id}/${motion.clip}` } : motion;
  }
  // How high it goes is up to the rules.
  if ((character as Partial<Furniture>).jump) motions.jump = { clip: 'jump' };
  looks[character.id] = { model: character.model, motions, size: character.size };
}
for (const [name, model] of Object.entries({ eyes, stars, shards })) looks[name] = { model, motions: {}, size: NO_SIZE };

/** The colour a piece of furniture is remembered by. */
export const mainColour = (id: string) => Object.values(looks[id]!.model.colours)[0]!;
