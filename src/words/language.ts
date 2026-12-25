/** The languages of the pages, as they are called in `lang` of a document. */
export type Language = 'zh-TW' | 'en';
const USUAL: Language = 'zh-TW';

/**
 * The language that an address asks for with `lang`. Only the first part of a language tag counts, in capitals or not: every
 * kind of Chinese is Traditional Chinese here, and every kind of English is English. Anything else is Chinese, too.
 */
export function languageFrom(search: string): Language {
  const asked = new URLSearchParams(search).get('lang') ?? '';
  try {
    return new Intl.Locale(asked.trim().replaceAll('_', '-')).language === 'en' ? 'en' : USUAL;
  } catch {
    // Not a language tag at all.
    return USUAL;
  }
}
export const language = languageFrom(globalThis.location?.search ?? '');

/** The address of another page of the game, which is to come up in the same language. */
export function inSameLanguage(address: string, spoken = language) {
  if (spoken === USUAL) return address;
  const [page, ...end] = address.split('#');
  return [`${page}${page!.includes('?') ? '&' : '?'}lang=${spoken}`, ...end].join('#');
}

/** Content with its words in the language of the page: the English ones stand beside the Chinese ones. */
export const local = <T extends { en: object }>(thing: T, spoken = language): T => (spoken === 'en' ? { ...thing, ...thing.en } : thing);
