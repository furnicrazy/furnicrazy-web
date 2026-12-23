import { fullName, type Dial } from 'furnicrazy-core/content';

/** Finds a number by its name, or by what is said about it. */
export const matches = (dial: Dial, needle: string) => `${fullName(dial)}${dial.about ?? ''}`.includes(needle);
