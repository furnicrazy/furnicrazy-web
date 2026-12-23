import { compileScene, sceneSchema } from 'furnicrazy-core';
import { demoHouse, objectRules } from 'furnicrazy-core/content';

/** Twenty by twenty metres with nothing on it. */
export const empty = compileScene(
  sceneSchema.parse({
    ...demoHouse,
    size: [2000, 2000],
    surfaces: [{ id: 'floor', storey: 'ground', area: [0, 0, 2000, 2000], look: 'plank' }],
    walls: [],
    objects: [],
    stairs: [],
    zones: [{ id: 'zone', surface: 'floor', area: [10, 10, 100, 100], max: 1 }],
    entrances: [],
  }),
  objectRules,
);
