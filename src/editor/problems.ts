import { words, type Words } from '../words/index.ts';

/** What the check of a house says, and which sentence tells it to people who draw one. */
const SENTENCES: [RegExp, keyof Words['houseProblems']][] = [
  [/^the file is not valid JSON$/, 'notAFile'],
  [/^the file is larger than (\d+) KiB$/, 'tooLarge'],
  [/^\w+\.(\w+): this id is already used$/, 'usedTwice'],
  [/^\w+\.(\w+): reaches outside the house$/, 'outside'],
  [/^zones\.(\w+): overlaps "([\w.]+)"$/, 'zoneOverlaps'],
  [/^zones\.(\w+): must lie on surface "([\w.]+)"$/, 'zoneOff'],
  [/^stairs\.(\w+): each step is (\d+) cm high, at most (\d+) is allowed$/, 'steep'],
  [/^stairs\.(\w+): the top step does not meet "([\w.]+)"$/, 'stairsShort'],
  [/^stairs\.(\w+): must lie on "([\w.]+)"$/, 'stairsOff'],
  [/^stairs\.(\w+): unknown surface$/, 'stairsNowhere'],
  [/^stairs\.(\w+): "to" must be higher than "from"$/, 'stairsDown'],
  [/^walls\.(\w+)\.(\w+): outside the wall or overlapping another opening$/, 'opening'],
  [/^walls\.(\w+): part \d+ is neither horizontal nor vertical$/, 'slanted'],
  [/^objects\.(\w+): "(\w+)" cannot have this size$/, 'size'],
  [/^"\w+" has no room for (\d+) players$/, 'noFloor'],
  [/^"\w+" is too complicated$/, 'complicated'],
  [/^(?:surfaces|walls|stairs)\.(\w+): unknown look "\w+"$/, 'look'],
  [/^(?:surfaces|walls|objects|stairs|zones)\.(\w+)\.[\w.]+: (?:Too|Invalid)/, 'number'],
  [/^size\.\d: /, 'houseSize'],
  [/^zones: /, 'noZone'],
  [/^surfaces: /, 'noSurface'],
  [/^and (\d+) more$/, 'more'],
  [/^too many files at once$/, 'tooMany'],
  [/^refused$/, 'refused'],
];
export function houseProblem(issue: string, { houseProblems, editor }: Words = words): string {
  for (const [pattern, sentence] of SENTENCES) {
    const found = pattern.exec(issue);
    // Parts of a thing are named after it: "wall_1.0.2" is "wall_1" to whoever draws.
    const names = found?.slice(1).map((name) => (name.endsWith('.top') ? editor.onTop(name.slice(0, -4)) : name.split('.')[0]!));
    if (names) return (houseProblems[sentence] as (...found: string[]) => string)(...names);
  }
  return issue;
}
