import { dialsOf } from 'furnicrazy-core/content';
import { ownerName } from './change.ts';

/** A number by its full name, for people. */
export function numberName(owner: string, key: string) {
  const dial = dialsOf(owner).find((d) => d.key === key);
  return dial ? `${ownerName(owner)}的「${dial.group}：${dial.name}」` : `「${owner}.${key}」`;
}

const FILE: [RegExp, (...found: string[]) => string][] = [
  [/^the file is not valid JSON$/, () => '這不是數值檔案。'],
  [/^the file is larger than (\d+) KiB$/, (most) => `檔案太大，最多 ${most} KB。`],
  [/^too many files at once$/, () => '傳得太快了，等幾秒再試。'],
  [/^refused$/, () => '伺服器沒有接受。只有房主在等待室裡可以換。'],
];
/** What the check of a tuning says, for people. */
export function inWords(issue: string): string {
  for (const [pattern, say] of FILE) {
    const found = pattern.exec(issue);
    if (found) return say(...found.slice(1));
  }
  const [, owner, key, problem] = /^(\w+)\.([\w.]+): (.+)$/.exec(issue) ?? [];
  if (!owner || !key || !problem) return '這不是數值檔案，或是別的版本做的。';
  const range = /^must be from ([\d.]+) to ([\d.]+)$/.exec(problem);
  if (range) return `${numberName(owner, key)}要在 ${range[1]} 到 ${range[2]} 之間。`;
  if (problem === 'unknown number') return `不認識${numberName(owner, key)}這個數值。`;
  if (problem.startsWith('faster than')) return `${numberName(owner, key)}衝得太快，請縮短距離或加長時間。`;
  return `${numberName(owner, key)}不對：${problem}`;
}
