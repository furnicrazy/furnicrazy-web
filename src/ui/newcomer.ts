import { keepText, recallText } from '../kept.ts';

const STORE = 'furnicrazy.played';

/** Whoever has played before finds the explanation folded up. */
export const hasPlayed = () => keepText(STORE, '1');
export const isNew = () => recallText(STORE) === null;
