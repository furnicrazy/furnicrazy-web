import { describe, expect, it } from 'vitest';
import { problemsWith } from 'furnicrazy-core/content';
import { houseProblem } from '../src/editor/problems.ts';
import { en } from '../src/words/en.tsx';
import { inSameLanguage, languageFrom } from '../src/words/language.ts';

describe('the language of a page', () => {
  it.each([
    ['', 'zh-TW'],
    ['?lang=', 'zh-TW'],
    ['?lang=zh-tw', 'zh-TW'],
    ['?lang=ZH', 'zh-TW'],
    ['?lang=zh-CN', 'zh-TW'],
    ['?lang=zh-Hans-CN', 'zh-TW'],
    ['?lang=zh_TW', 'zh-TW'],
    ['?lang=fr', 'zh-TW'],
    ['?lang=english', 'zh-TW'],
    ['?lang=%3Cx%3E', 'zh-TW'],
    ['?lang=en', 'en'],
    ['?lang=EN-us', 'en'],
    ['?lang=en-GB', 'en'],
    ['?lang=en_US', 'en'],
    ['?openExternalBrowser=1&lang=en', 'en'],
  ])('of "%s" is %s', (search, language) => expect(languageFrom(search)).toBe(language));

  it('goes along to the other pages', () => {
    expect(inSameLanguage('editor.html', 'zh-TW')).toBe('editor.html');
    expect(inSameLanguage('./', 'en')).toBe('./?lang=en');
    expect(inSameLanguage('workshop.html#sofa', 'en')).toBe('workshop.html?lang=en#sofa');
    expect(inSameLanguage('/x/?openExternalBrowser=1#/r/ABCDE', 'en')).toBe('/x/?openExternalBrowser=1&lang=en#/r/ABCDE');
  });
});

describe('English', () => {
  it('counts one and many', () => {
    expect([en.points(0), en.points(1), en.points(3)]).toEqual(['0 points', '1 point', '3 points']);
    expect(en.news.out('Ann', false, 1, 2)).toBe('You broke Ann: +1 point, 2 left');
    expect(en.news.out('Ann', true, null, null)).toBe('You were broken');
  });

  it('tells what is wrong with a house', () => {
    expect(problemsWith('x').map((p) => houseProblem(p, en))).toEqual(['This is not a house file.']);
    expect(houseProblem('stairs.up: must lie on "loft_1.top"', en)).toBe('The stairs “up” have to lie completely on “top of loft_1”.');
  });
});
