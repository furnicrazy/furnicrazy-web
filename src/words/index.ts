import { en } from './en.tsx';
import { language, type Language } from './language.ts';
import { zh, type Words } from './zh.tsx';

export * from './language.ts';
export type { Words };

const ALL: Record<Language, Words> = { 'zh-TW': zh, en };
/** Everything the pages say, apart from the back office, which is in Chinese only. */
export const words = ALL[language];

/** What somebody is called. Computers have only a number. */
export const nameOfPlayer = ({ name, computer }: { name: string; computer: boolean }) => (computer ? words.computer(name) : name);

/** Makes the document itself fit the language. What Safari reads before the program starts is in `index.html`. */
export function translateDocument(title: string) {
  document.documentElement.lang = language;
  document.title = title;
}
