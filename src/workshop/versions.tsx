import { effect, signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { fingerprint, fullName, known, type Numbers } from 'furnicrazy-core/content';
import { markOnServer } from '../net/connection.ts';
import { differences, ownerName, type Difference } from '../tuning/change.ts';
import {
  carry,
  changedBy,
  changes,
  clashes,
  draft,
  DRAFT_NAME,
  draftFile,
  dropVersion,
  mistakes,
  open,
  putAllBack,
  putBack,
  saveVersion,
  useNumbers,
  versions,
} from '../tuning/draft.ts';
import { catchUp, EDIT_ADDRESS, editionOf, HISTORY_ADDRESS, lostOf, MOST_LISTED, readFiles, type Release } from '../tuning/history.ts';
import { linkEnd } from '../tuning/link.ts';
import { inWords, numberName } from '../tuning/problems.ts';
import { published, publishedProblem, publishedUnknown } from '../tuning/published.ts';
import { goTo } from './panel.tsx';
import { offered, owner, show } from './state.ts';
import { withUnit } from './typing.ts';

const when = (iso: string) => new Date(iso).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const percent = ({ from, to }: Difference) => {
  const p = from === 0 ? 0 : Math.round((to / from - 1) * 100);
  return p === 0 ? '' : `${p > 0 ? '+' : '−'}${Math.abs(p)}%`;
};

/** What differs, line by line. */
function Differences({ list, revert = false }: { list: Difference[]; revert?: boolean }) {
  return (
    <ul class="differences">
      {list.map((d) => (
        <li key={`${d.owner}.${d.dial.key}`}>
          <span class="what">
            <b>{ownerName(d.owner)}</b> {fullName(d.dial)}
          </span>
          <span class="values">
            {d.from === d.to ? (
              `維持 ${withUnit(d.to, d.dial.unit)}，${d.follows ? '改成跟著共用' : '不再跟著共用'}`
            ) : (
              <>
                <del>{withUnit(d.from, d.dial.unit)}</del> → <ins>{withUnit(d.to, d.dial.unit)}</ins> <small>{percent(d)}</small>
                {d.follows && !d.followed && <small>（改成跟著共用）</small>}
              </>
            )}
          </span>
          {revert && (
            <span class="row">
              <button type="button" class="quiet" onClick={() => goTo(d.owner, d.dial.key)}>
                去調
              </button>
              <button type="button" class="quiet" onClick={() => putBack(d.owner, d.dial.key)}>
                還原
              </button>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** What was changed, in one line. */
export function summary(list: Difference[]): string {
  const lines = list.map((d) => `${ownerName(d.owner)}${fullName(d.dial).replace(/^[^・：]*[・：]/, '')} ${withUnit(d.from, '')}→${withUnit(d.to, '')}`);
  const short = lines.slice(0, 3).join('、');
  return lines.length > 3 ? `${short} 等 ${lines.length} 項` : short;
}

/** Why something was not copied, to be shown on the button. */
class NotNow extends Error {}
/** Puts text on the clipboard that may still have to be fetched. Some browsers allow that only if it is promised right at the click. */
async function copy(text: () => string | Promise<string>): Promise<string> {
  const coming = Promise.resolve(text());
  if (typeof ClipboardItem === 'function' && navigator.clipboard?.write) {
    const item = new ClipboardItem({ 'text/plain': coming.then((t) => new Blob([t], { type: 'text/plain' })) });
    const written = navigator.clipboard.write([item]).then(
      () => true,
      () => false,
    );
    const ready = await coming;
    if (await written) return ready;
  }
  const ready = await coming;
  await navigator.clipboard.writeText(ready);
  return ready;
}
interface CopyProps {
  name: string;
  /** What to copy; may refuse with a reason. */
  text(): string | Promise<string>;
  main?: boolean;
  onCopied?(text: string): void;
}
function CopyButton({ name, text, main = false, onCopied }: CopyProps) {
  const [says, setSays] = useState<string | null>(null);
  return (
    <button
      type="button"
      class={main ? 'main' : ''}
      onClick={async () => {
        try {
          const done = await copy(text);
          onCopied?.(done);
          setSays('已複製');
        } catch (e) {
          setSays(e instanceof NotNow ? e.message : '複製不了，請改用存成檔案');
        }
        setTimeout(() => setSays(null), 2500);
      }}
    >
      {says ?? name}
    </button>
  );
}
function download(name: string, text: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

const history = signal<Release[] | null>(null);
/** Whether the newest published numbers are known. Without them, publishing could take back what somebody else has published. */
const newest = signal<'reading' | 'known' | 'unknown'>('reading');
let lookedAt = -Infinity;
async function readHistory() {
  lookedAt = performance.now();
  try {
    history.value = await catchUp();
    newest.value = 'known';
  } catch {
    newest.value = 'unknown';
    return;
  }
  try {
    await readFiles(history.value);
  } catch {
    // What is missing says so in the list; it is tried again the next time.
  }
}

const same = (a: Numbers, b: Numbers) => differences(a, b).length === 0;
/** The whole file replaces the published one, so right before copying it has to be certain that it takes nothing back. */
async function fileToPublish(): Promise<string> {
  const before = published.peek();
  await readHistory();
  if (newest.peek() !== 'known') throw new NotNow('現在問不到 GitHub，先不要發布');
  if (!same(before, published.peek())) throw new NotNow('正式的數值剛剛變了，看過再按一次');
  return draftFile('正式的數值');
}

/** The file that was copied to be published, and until when the page looks whether it has arrived. */
const copied = signal<string | null>(null);
const lookingUntil = signal(0);
const PATIENCE_MS = 5 * 60_000;
const LOOK_AGAIN_MS = 20_000;
/** The newest file has a mistake, so what counts as published is one before it. */
const isBroken = () => (publishedProblem.value?.length ?? 0) > 0;
const hasArrived = () => copied.value !== null && !isBroken() && same((JSON.parse(copied.value) as { numbers: Numbers }).numbers, published.value);

/** Whether the game server has taken over what is published. */
const onServer = signal<'asking' | 'same' | 'other' | 'silent'>('asking');
/** It reads them once a minute, from a copy that is up to five minutes old. */
const SERVER_LATE_MS = 10 * 60_000;
const arrivedAt = signal<number | null>(null);
async function askServer() {
  try {
    const mark = await markOnServer();
    onServer.value = mark === undefined ? 'silent' : mark === fingerprint(published.peek()) ? 'same' : 'other';
  } catch {
    onServer.value = 'silent';
  }
}
effect(() => {
  if (!hasArrived()) return void (arrivedAt.value = null);
  if (arrivedAt.peek() !== null) return;
  arrivedAt.value = performance.now();
  onServer.value = 'asking';
  void askServer();
});

/** Looks again when the tab comes back to the front, and for a while after somebody went to publish. */
function useLooking() {
  useEffect(() => {
    void readHistory();
    // GitHub answers only so many times an hour.
    const look = () => {
      if (document.visibilityState === 'visible' && performance.now() - lookedAt > LOOK_AGAIN_MS / 2) void readHistory();
    };
    document.addEventListener('visibilitychange', look);
    const timer = setInterval(() => {
      const now = performance.now();
      if (now < lookingUntil.value && !hasArrived()) look();
      const { value: since } = arrivedAt;
      if (since !== null && onServer.value !== 'same' && now - since < SERVER_LATE_MS * 1.5) void askServer();
    }, LOOK_AGAIN_MS);
    return () => {
      document.removeEventListener('visibilitychange', look);
      clearInterval(timer);
    };
  }, []);
}

function Arrived() {
  const isLate = arrivedAt.value !== null && performance.now() - arrivedAt.value > SERVER_LATE_MS;
  const server = {
    asking: '正在問遊戲伺服器換好了沒有。它如果睡著了，要等一分鐘左右。',
    same: '遊戲伺服器也換好了，現在開始的對戰就會用到。',
    other: isLate ? '遊戲伺服器一直沒有讀到新的數值，可能是它的設定有問題。' : '遊戲伺服器還在用上一份，最多再等 5 分鐘。',
    silent: '問不到遊戲伺服器。它下次醒來時，會自己讀新的數值。',
  };
  return (
    <div role="status">
      <p class="good">發布好了。{server[onServer.value]}</p>
      <p class="note">正在打的那場不會變。</p>
    </div>
  );
}

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
function Publish() {
  const list = changes.value;
  const check = (
    <button type="button" onClick={() => void readHistory()}>
      現在檢查
    </button>
  );
  if (list.length === 0 && !isBroken()) return hasArrived() ? null : <p class="note">草稿跟正式的數值一樣，沒有東西要發布。</p>;
  if (mistakes.value.length > 0) {
    return (
      <div class="problem" role="alert">
        <p>還不能發布：</p>
        <ul>
          {mistakes.value.map((i) => (
            <li key={i}>{inWords(i)}</li>
          ))}
        </ul>
      </div>
    );
  }
  if (newest.value !== 'known') {
    return (
      <div class="problem">
        <p>
          {newest.value === 'reading'
            ? '正在看正式的數值有沒有變…'
            : '現在問不到 GitHub，不知道正式的數值有沒有變。先不要發布，不然可能蓋掉別的改動。過幾分鐘再試。'}
        </p>
        {newest.value === 'unknown' && check}
      </div>
    );
  }
  return (
    <>
      {isBroken() && <p class="problem">GitHub 上的數值檔有錯，多半是貼上的時候沒有全選。照下面的步驟重新發布一次就會好。</p>}
      <p>發布之後，所有人新開始的對戰都會用這些數值，不用更新遊戲。只有遊戲主人的 GitHub 帳號存得進去。</p>
      <p class="note">想先跟朋友試，不用發布：開房間後按「用我調的數值」。</p>
      {publishedUnknown.value.length > 0 && <p class="problem">正式的檔案裡有這一頁不認識的數值，發布後會不見。如果遊戲剛更新過，先重新整理這一頁。</p>}
      <ol class="steps">
        <li>
          <CopyButton main name="複製新的數值" text={fileToPublish} onCopied={(text) => (copied.value = text)} />
        </li>
        <li>
          <a href={EDIT_ADDRESS} target="_blank" rel="noreferrer" onClick={() => (lookingUntil.value = performance.now() + PATIENCE_MS)}>
            打開 GitHub 上的數值檔
          </a>
          。在字的中間點一下，按 {isMac ? '⌘A' : 'Ctrl+A'} 全選，再按 {isMac ? '⌘V' : 'Ctrl+V'} 貼上。
          <p class="note">如果 GitHub 說要 fork，代表現在登入的不是遊戲主人的帳號。</p>
        </li>
        <li>
          按右上角綠色的 <b>Commit changes...</b>，跳出來的視窗裡再按一次 <b>Commit changes</b>。
        </li>
        <li>
          回到這一頁，會自己檢查有沒有成功。 {check}
          {copied.value !== null && performance.now() < lookingUntil.value && !hasArrived() && <p class="note">還沒看到新的數值，等一下會再看一次。</p>}
        </li>
      </ol>
      <p class="note only-phone">手機上也能做，但用電腦貼比較順手。左邊的「複製草稿的連結」可以把草稿帶到電腦上。</p>
    </>
  );
}

/** Numbers from another time, compared with the draft, to be taken over whole. */
function Earlier({ numbers }: { numbers: Numbers }) {
  const list = differences(draft.value, numbers);
  if (list.length === 0) return <p class="note">跟現在的草稿一樣。</p>;
  return (
    <div class="earlier">
      <p>放進草稿的話，會變成這樣：</p>
      <Differences list={list} />
      <button
        type="button"
        onClick={() => {
          useNumbers(numbers);
          show(owner.value);
        }}
      >
        放進草稿
      </button>
    </div>
  );
}

const Lost = ({ count }: { count: number }) => (count > 0 ? <p class="note">裡面有 {count} 個數值，現在的遊戲已經沒有了，所以不列出來。</p> : null);

/** A version with a name, and what the draft would become with it. */
function Kept({ title, at, numbers, extra }: { title: string; at: string; numbers: Numbers; extra: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <div class="row">
        <b>{title}</b>
        <time dateTime={at}>{when(at)}</time>
        <button type="button" class="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? '收起來' : '看差在哪'}
        </button>
        {extra}
      </div>
      {open && <Lost count={lostOf(numbers)} />}
      {open && <Earlier numbers={known(numbers)} />}
    </li>
  );
}

/** One time the published numbers were changed: what was changed then, and what going back to it would do now. */
function Published({ release, before, isUsed }: { release: Release; before: Release | undefined; isUsed: boolean }) {
  const [open, setOpen] = useState(false);
  const mine = editionOf(release);
  // A version with a mistake was never played with, so what came after it is compared with what was there before.
  const earlier = before ? editionOf(before) : { numbers: {}, isGood: true, lost: 0 };
  const list = mine?.numbers && earlier?.numbers ? differences(earlier.numbers, mine.numbers) : null;
  const isFirst = !before && list?.length === 0;
  return (
    <li>
      <div class="row">
        <time dateTime={release.at}>{when(release.at)}</time>
        {isUsed && <em>現在用的</em>}
        {release.note && !isFirst && <span class="note">{release.note}</span>}
        {mine?.numbers && !isUsed && (
          <button type="button" class="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? '收起來' : '回到這一版'}
          </button>
        )}
      </div>
      {!mine && <p class="note">還沒讀到這一版。</p>}
      {mine && !mine.isGood && <p class="problem">這一版有不能用的數值，遊戲沒有用它。</p>}
      {list?.length === 0 && <p class="note">{isFirst ? '最初的數值。' : '沒有改到數值。'}</p>}
      {list && list.length > 0 && <Differences list={list} />}
      {open && <Lost count={mine!.lost} />}
      {open && <Earlier numbers={mine!.numbers!} />}
    </li>
  );
}
const FIRST_SHOWN = 5;
function History() {
  const [all, setAll] = useState(false);
  const list = history.value;
  if (newest.value === 'unknown' && !list) return <p class="note">現在讀不到 GitHub 上的紀錄。</p>;
  if (!list) return <p class="note">正在讀…</p>;
  if (list.length === 0) return <p class="note">還沒有紀錄。發布過之後，每一次改了什麼都會列在這裡，隨時可以回到那一版。</p>;
  const used = list.find((r) => editionOf(r)?.isGood);
  const usable = (from: number) => list.slice(from).find((r) => editionOf(r)?.isGood !== false);
  return (
    <>
      <ul class="versions">
        {list.slice(0, all ? MOST_LISTED : FIRST_SHOWN).map((r, i) => (
          <Published key={r.id} release={r} before={usable(i + 1)} isUsed={r === used} />
        ))}
      </ul>
      {!all && list.length > FIRST_SHOWN && (
        <button type="button" class="quiet" onClick={() => setAll(true)}>
          更早的 {Math.min(list.length, MOST_LISTED) - FIRST_SHOWN} 次
        </button>
      )}
    </>
  );
}

function Saved() {
  const [name, setName] = useState('');
  const [kept, setKept] = useState(true);
  return (
    <>
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          setKept(saveVersion(name.trim() || summary(changes.value) || '跟正式的一樣', new Date()));
          setName('');
        }}
      >
        <input value={name} maxLength={40} aria-label="版本的名字" placeholder="取個名字，例如「沙發慢一點」" onInput={(e) => setName(e.currentTarget.value)} />
        <button type="submit">把現在的存一版</button>
      </form>
      {!kept && <p class="problem">這個瀏覽器存不下，請改用「存成檔案」。</p>}
      <ul class="versions">
        {versions.value.map((v) => (
          <Kept
            key={v.id}
            title={v.name}
            at={v.at}
            numbers={v.numbers}
            extra={
              <button type="button" class="quiet" onClick={() => dropVersion(v.id)}>
                刪掉
              </button>
            }
          />
        ))}
      </ul>
      {versions.value.length === 0 && <p class="note">還沒存過。試出一組喜歡的，存一版就能隨時回來。</p>}
    </>
  );
}

function Files() {
  const field = useRef<HTMLInputElement>(null);
  const [issues, setIssues] = useState<string[]>([]);
  return (
    <>
      <div class="row">
        <button type="button" onClick={() => download('furnicrazy-tuning.json', draftFile(DRAFT_NAME))}>
          存成檔案
        </button>
        <button type="button" onClick={() => field.current?.click()}>
          開檔案
        </button>
        <input
          ref={field}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (file) setIssues(open(await file.text()));
            input.value = '';
          }}
        />
      </div>
      {issues.length > 0 && (
        <div class="problem" role="alert">
          <p>這個檔案不能用，草稿沒有變：</p>
          <ul>
            {[...new Set(issues.map(inWords))].slice(0, 8).map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** A draft that came with the address: from another device of the same person, or from somebody else. */
function Offered() {
  if (!offered.value) return null;
  const list = changedBy(offered.value);
  return (
    <section class="card offered">
      <h2>連結帶來的草稿</h2>
      {list.length === 0 ? <p class="note">跟現在的草稿一樣。</p> : <Differences list={list} />}
      <div class="row">
        {list.length > 0 && (
          <button
            type="button"
            class="main"
            onClick={() => {
              carry(offered.value!);
              offered.value = null;
            }}
          >
            放進草稿
          </button>
        )}
        <button type="button" onClick={() => (offered.value = null)}>
          {list.length > 0 ? '不用' : '知道了'}
        </button>
      </div>
    </section>
  );
}

export function Versions() {
  useLooking();
  const list = changes.value;
  return (
    <div class="wide">
      <Offered />
      <section class="card">
        <h2>草稿改了什麼</h2>
        {clashes.value.length > 0 && (
          <p class="problem">正式的數值後來也改過：{clashes.value.map((c) => numberName(c.owner, c.key)).join('、')}。草稿裡先留著你的，要用正式的就按還原。</p>
        )}
        {list.length === 0 ? <p class="note">跟正式的數值一樣。</p> : <Differences list={list} revert />}
        {list.length > 0 && (
          <div class="row">
            {list.length > 1 && (
              <button type="button" onClick={() => putAllBack()}>
                全部還原成正式的
              </button>
            )}
            <CopyButton name="複製草稿的連結" text={() => location.href.split('#')[0] + linkEnd(list)} />
          </div>
        )}
        {list.length > 0 && <p class="note">在別的裝置打開這個連結，就能接著調；朋友打開也看得到你改了什麼。</p>}
      </section>
      <section class="card">
        <h2>發布給所有人</h2>
        {hasArrived() && <Arrived />}
        <Publish />
      </section>
      <section class="card">
        <h2>我存的版本</h2>
        <p class="note">草稿和版本只存在這個瀏覽器裡。很久沒開，瀏覽器可能會自己清掉，重要的請存成檔案或發布。</p>
        <Saved />
        <h3>檔案</h3>
        <Files />
      </section>
      <section class="card">
        <h2>正式數值的紀錄</h2>
        <History />
        <p>
          <a href={HISTORY_ADDRESS} target="_blank" rel="noreferrer">
            在 GitHub 上看
          </a>
        </p>
      </section>
    </div>
  );
}
