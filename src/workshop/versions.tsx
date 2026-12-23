import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { fullName, type Numbers } from 'furnicrazy-core/content';
import { differences, ownerName, type Difference } from '../tuning/change.ts';
import {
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
import { catchUp, EDIT_ADDRESS, HISTORY_ADDRESS, numbersOf, type Release } from '../tuning/history.ts';
import { inWords, numberName } from '../tuning/problems.ts';
import { published, publishedUnknown } from '../tuning/published.ts';
import { goTo } from './panel.tsx';
import { owner, show } from './state.ts';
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

/** What was changed in one line, short enough for the note of a release. */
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
          onCopied?.(await copy(text));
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
const hasArrived = () => copied.value !== null && same((JSON.parse(copied.value) as { numbers: Numbers }).numbers, published.value);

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
      if (performance.now() < lookingUntil.value && !hasArrived()) look();
    }, LOOK_AGAIN_MS);
    return () => {
      document.removeEventListener('visibilitychange', look);
      clearInterval(timer);
    };
  }, []);
}

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
function Publish() {
  const list = changes.value;
  const check = (
    <button type="button" onClick={() => void readHistory()}>
      現在檢查
    </button>
  );
  if (hasArrived() && list.length === 0) return <p class="good">發布好了。大約 5 分鐘後，新開始的對戰就會用到；正在打的那場不會變。</p>;
  if (list.length === 0) return <p class="note">草稿跟正式的數值一樣，沒有東西要發布。</p>;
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
          按右上角綠色的 <b>Commit changes...</b>。跳出來的視窗裡，說明可以貼這句：
          <span class="row">
            <code>{summary(list)}</code>
            <CopyButton name="複製說明" text={() => summary(list)} />
          </span>
          再按一次 <b>Commit changes</b>。
        </li>
        <li>
          回到這一頁，會自己檢查有沒有成功。 {check}
          {copied.value !== null && performance.now() < lookingUntil.value && <p class="note">還沒看到新的數值，等一下會再看一次。</p>}
        </li>
      </ol>
      <p class="note only-phone">手機上也能做，但用電腦貼比較順手。草稿要換到電腦上，先存成檔案再打開。</p>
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

function Entry({ title, at, numbers, extra }: { title: string; at: string; numbers: Numbers | (() => Promise<Numbers>); extra?: ComponentChildren }) {
  const [shown, setShown] = useState<Numbers | null>(null);
  const [problem, setProblem] = useState(false);
  const look = async () => {
    if (shown) return setShown(null);
    try {
      setShown(typeof numbers === 'function' ? await numbers() : numbers);
      setProblem(false);
    } catch {
      setProblem(true);
    }
  };
  return (
    <li>
      <div class="row">
        <b>{title}</b>
        <time dateTime={at}>{when(at)}</time>
        <button type="button" class="quiet" aria-expanded={shown !== null} onClick={look}>
          {shown ? '收起來' : '看差在哪'}
        </button>
        {extra}
      </div>
      {problem && <p class="note">讀不到這一版，等一下再試。</p>}
      {shown && <Earlier numbers={shown} />}
    </li>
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
          <Entry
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

export function Versions() {
  useLooking();
  const list = changes.value;
  return (
    <div class="wide">
      <section class="card">
        <h2>草稿改了什麼</h2>
        {clashes.value.length > 0 && (
          <p class="problem">正式的數值後來也改過：{clashes.value.map((c) => numberName(c.owner, c.key)).join('、')}。草稿裡先留著你的，要用正式的就按還原。</p>
        )}
        {list.length === 0 ? <p class="note">跟正式的數值一樣。</p> : <Differences list={list} revert />}
        {list.length > 1 && (
          <button type="button" onClick={() => putAllBack()}>
            全部還原成正式的
          </button>
        )}
      </section>
      <section class="card">
        <h2>發布給所有人</h2>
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
        {newest.value === 'unknown' && <p class="note">現在讀不到 GitHub 上的紀錄。</p>}
        {history.value?.length === 0 && <p class="note">還沒有紀錄。發布過之後，每一版都會列在這裡，隨時可以放回草稿。</p>}
        <ul class="versions">
          {history.value?.map((r, i) => (
            <Entry key={r.id} title={r.note || '沒有說明'} at={r.at} numbers={() => numbersOf(r)} extra={i === 0 && <em>現在用的</em>} />
          ))}
        </ul>
        <p>
          <a href={HISTORY_ADDRESS} target="_blank" rel="noreferrer">
            在 GitHub 上看
          </a>
        </p>
      </section>
    </div>
  );
}
