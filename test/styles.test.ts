import { describe, expect, it } from 'vitest';
import editor from '../src/editor/editor.css?raw';
import game from '../src/ui/style.css?raw';
import workshop from '../src/workshop/workshop.css?raw';

describe('what scrolls', () => {
  // Centred content that is too tall sticks out at the top as well, and nobody can scroll up there.
  it.each(Object.entries({ game, workshop, editor }))('can be scrolled to its beginning: %s', (_, css) => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const scrolling = rules.filter(([, , body]) => /overflow(-y)?: auto/.test(body!));
    expect(scrolling.length).toBeGreaterThan(0);
    const cutOff = scrolling.filter(([, , body]) => /(place|align)-content: center/.test(body!));
    expect(cutOff.map(([, selector]) => selector!.trim())).toEqual([]);
  });
});
