import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { readTuning, type Numbers } from 'furnicrazy-core/content';
import { differences, ownerName, type Difference } from '../tuning/change.ts';
import { changes, clashes, draft, draftFile, dropVersion, isKept, open, putAllBack, putBack, saveVersion, useNumbers, versions } from '../tuning/draft.ts';
import { catchUp, EDIT_ADDRESS, HISTORY_ADDRESS, numbersOf, type Release } from '../tuning/history.ts';
import { inWords, numberName } from '../tuning/problems.ts';
import { withUnit } from './dial_row.tsx';
import { wanted } from './panel.tsx';
import { show, view } from './state.ts';

const when = (iso: string) => new Date(iso).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const percent = ({ from, to }: Difference) => {
  if (from === 0 || from === to) return '';
  const p = Math.round((to / from - 1) * 100);
  return p === 0 ? '' : `${p > 0 ? '+' : '−'}${Math.abs(p)}%`;
};

/** What differs, line by line. */
function Differences({ list, revert = false }: { list: Difference[]; revert?: boolean }) {
  return (
    <ul class="differences">
      {list.map((d) => (
        <li key={`${d.owner}.${d.dial.key}`}>
          <b>{ownerName(d.owner)}</b>
          <span>
            {d.dial.group}：{d.dial.name}
          </span>
          <span class="values">
            <del>{withUnit(d.from, d.dial.unit)}</del> → <ins>{withUnit(d.to, d.dial.unit)}</ins> <small>{percent(d)}</small>
            {d.follows && !d.followed && <small>改成跟著共用</small>}
          </span>
          {revert && (
            <span class="row">
              <button
                type="button"
                class="quiet"
                onClick={() => {
                  wanted.value = d.dial.key;
                  show(d.owner);
                }}
              >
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

/** One line about the draft, short enough to become the note of a release. */
export function summary(list: Difference[]): string {
  const lines = list.map((d) => `${ownerName(d.owner)}${d.dial.name} ${withUnit(d.from, '')}→${withUnit(d.to, '')}`);
  const short = lines.slice(0, 3).join('、');
  return lines.length > 3 ? `${short} 等 ${lines.length} 項` : short;
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
function CopyButton({ name, text, main = false }: { name: string; text(): string; main?: boolean }) {
  const [state, setState] = useState<'copied' | 'failed' | null>(null);
  return (
    <button
      type="button"
      class={main ? 'main' : ''}
      onClick={async () => {
        setState((await copy(text())) ? 'copied' : 'failed');
        setTimeout(() => setState(null), 2500);
      }}
    >
      {state === 'copied' ? '已複製' : state === 'failed' ? '複製不了，改用存成檔案' : name}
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
const historyProblem = signal(false);
async function readHistory() {
  try {
    history.value = await catchUp();
    historyProblem.value = false;
  } catch {
    historyProblem.value = true;
  }
}

function Publish() {
  const list = changes.value;
  const file = draftFile('正式的數值');
  const { issues } = readTuning(file);
  const [asked, setAsked] = useState(false);
  if (list.length === 0) return <p class="note">草稿跟正式的數值一樣，沒有東西要發布。{asked && '剛剛的發布成功了，5 分鐘內新開始的對戰就會用到。'}</p>;
  if (issues.length > 0) {
    return (
      <div class="problem" role="alert">
        <p>還不能發布：</p>
        <ul>
          {issues.map((i) => (
            <li key={i}>{inWords(i)}</li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <>
      <p>發布之後，所有人新開始的對戰都會用這些數值，不用重新安裝或更新。只有你的 GitHub 帳號改得了。</p>
      <ol class="steps">
        <li>
          <CopyButton main name="複製新的數值" text={() => file} />
        </li>
        <li>
          <a href={EDIT_ADDRESS} target="_blank" rel="noreferrer">
            打開 GitHub 上的數值檔
          </a>
          ，把裡面的內容全選，貼上剛剛複製的。
        </li>
        <li>
          按右上角的 <b>Commit changes…</b>，說明可以貼這句：
          <span class="row">
            <code>{summary(list)}</code>
            <CopyButton name="複製說明" text={() => summary(list)} />
          </span>
          再按一次 <b>Commit changes</b>。
        </li>
        <li>
          <button
            type="button"
            onClick={async () => {
              await readHistory();
              setAsked(true);
            }}
          >
            檢查有沒有成功
          </button>
          {asked && !historyProblem.value && <span class="note">正式的數值還沒變。剛按完 Commit 的話，等幾秒再檢查一次。</span>}
          {asked && historyProblem.value && <span class="note">現在連不上 GitHub，等一下再檢查。</span>}
        </li>
      </ol>
    </>
  );
}

/** Numbers from another time, compared with the draft, to be taken over whole. */
function Earlier({ numbers, onUse }: { numbers: Numbers; onUse(): void }) {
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
          onUse();
        }}
      >
        放進草稿
      </button>
    </div>
  );
}

function Entry({ title, at, numbers, extra }: { title: string; at: string; numbers: Numbers | (() => Promise<Numbers>); extra?: preact.ComponentChildren }) {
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
      {shown && <Earlier numbers={shown} onUse={() => (view.value = 'tune')} />}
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
        <button type="button" onClick={() => download('furnicrazy-tuning.json', draftFile('我調的數值'))}>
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
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (file) setIssues(open(await file.text()));
          }}
        />
      </div>
      {issues.length > 0 && (
        <div class="problem" role="alert">
          <p>這個檔案不能用，草稿沒有變：</p>
          <ul>
            {issues.slice(0, 8).map((i) => (
              <li key={i}>{inWords(i)}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

export function Versions() {
  useEffect(() => void readHistory(), []);
  const list = changes.value;
  return (
    <div class="wide">
      <section class="card">
        <h2>草稿改了什麼</h2>
        {!isKept.value && <p class="problem">這個瀏覽器存不下草稿，關掉就會不見。請先存成檔案。</p>}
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
        <p class="note">存在這個瀏覽器裡。很久沒開，瀏覽器可能會自己清掉，重要的請存成檔案或發布。</p>
        <Saved />
        <h3>檔案</h3>
        <Files />
      </section>
      <section class="card">
        <h2>正式數值的紀錄</h2>
        {historyProblem.value && <p class="note">現在讀不到 GitHub 上的紀錄。</p>}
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
