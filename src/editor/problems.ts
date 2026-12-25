/** What the check of a house says, for people who draw one. */
const SENTENCES: [RegExp, (...found: string[]) => string][] = [
  [/^the file is not valid JSON$/, () => '這不是房子檔案。'],
  [/^the file is larger than (\d+) KiB$/, (most) => `檔案太大，最多 ${most} KB。`],
  [/^(\w+)\.(\w+): this id is already used$/, (_, id) => `「${id}」這個代號用了兩次。`],
  [/^\w+\.(\w+): reaches outside the house$/, (id) => `「${id}」超出房子外面。`],
  [/^zones\.(\w+): overlaps "([\w.]+)"$/, (id, other) => `擺放區「${id}」壓到了「${other}」。`],
  [/^zones\.(\w+): must lie on surface "([\w.]+)"$/, (id, on) => `擺放區「${id}」要完整放在「${on}」上面。`],
  [/^stairs\.(\w+): each step is (\d+) cm high, at most (\d+) is allowed$/, (id, is, most) => `樓梯「${id}」每階 ${is} 公分，最多 ${most} 公分，請增加階數。`],
  [/^stairs\.(\w+): the top step does not meet "([\w.]+)"$/, (id, to) => `樓梯「${id}」的最高一階沒有接到「${to}」。`],
  [/^stairs\.(\w+): must lie on "([\w.]+)"$/, (id, on) => `樓梯「${id}」要完整放在「${on}」上面。`],
  [/^stairs\.(\w+): unknown surface$/, (id) => `樓梯「${id}」連到不存在的地方。`],
  [/^stairs\.(\w+): "to" must be higher than "from"$/, (id) => `樓梯「${id}」的終點要比起點高。`],
  [/^walls\.(\w+)\.(\w+): outside the wall or overlapping another opening$/, (id) => `牆「${id}」的開口超出牆，或跟別的開口重疊。`],
  [/^walls\.(\w+): part \d+ is neither horizontal nor vertical$/, (id) => `牆「${id}」要是水平或垂直的。`],
  [/^objects\.(\w+): "(\w+)" cannot have this size$/, (id) => `「${id}」不能是這個大小。`],
  [/^"\w+" has no room for (\d+) players$/, (players) => `擺不下 ${players} 個玩家的傢俱，請加大擺放區。`],
  [/^"\w+" is too complicated$/, () => '牆和樓梯太多了，伺服器檢查不完，請減少一些。'],
  [/^(?:surfaces|walls|stairs)\.(\w+): unknown look "\w+"$/, (id) => `「${id}」的樣子遊戲裡沒有。`],
  [/^(?:surfaces|walls|objects|stairs|zones)\.(\w+)\.[\w.]+: (?:Too|Invalid)/, (id) => `「${id}」有數字太大、太小或不對。`],
  [/^size\.\d: /, () => '房子的寬或深太大或太小。'],
  [/^zones: /, () => '至少要有一個擺放區，傢俱才有地方放。'],
  [/^surfaces: /, () => '至少要有一塊地板。'],
  [/^and (\d+) more$/, (n) => `還有 ${n} 個問題。`],
];
export function inChinese(issue: string): string {
  for (const [pattern, say] of SENTENCES) {
    const found = pattern.exec(issue);
    // Parts of a thing are named after it: "wall_1.0.2" is "wall_1" to whoever draws.
    if (found) return say(...found.slice(1).map((name) => (name.endsWith('.top') ? `${name.slice(0, -4)} 上面` : name.split('.')[0]!)));
  }
  return issue;
}
