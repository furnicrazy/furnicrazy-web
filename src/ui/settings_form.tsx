import { computed, signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { BASIC, OFF, ON, OWN, roomSettings, type RoomSetting, type SettingValue } from 'furnicrazy-core/content';
import { isOpen } from '../account/account.ts';
import { drawnHouse } from '../editor/drawn_house.ts';
import { problemsOf } from '../editor/house_file.ts';
import { houseProblem } from '../editor/problems.ts';
import { changes, DRAFT_NAME, draftFile } from '../tuning/draft.ts';
import { inWords } from '../tuning/problems.ts';
import { inSameLanguage, local, words } from '../words/index.ts';
import { HousePicker } from './house_picker.tsx';
import { brought, room, tell } from './store.ts';

const w = words.settings;
/** Name of the house drawn in this browser, if it can be played. */
const playable = computed(() => (drawnHouse.value && problemsOf(drawnHouse.value).length === 0 ? drawnHouse.value.name : null));

function ChoiceField({ setting, value, locked }: { setting: RoomSetting; value: SettingValue | undefined; locked: boolean }) {
  const options: { value: string; name: string; about?: string }[] = setting.options.map((o) => local(o));
  // In a room the server has it; for practice what was made in this browser will do.
  if (setting.id === 'house') return <HousePicker value={value} locked={locked} own={room.value ? brought.value.house : playable.value} />;
  if (setting.id === 'numbers') {
    const own = room.value ? brought.value.numbers : isOpen.value && changes.value.length > 0 ? DRAFT_NAME : null;
    if (own) options.push({ value: OWN, name: own === DRAFT_NAME ? w.myNumbers : own, about: w.ownNumbersAbout });
    // Without a choice there is nothing to show.
    else return null;
  }
  const about = options.find((o) => o.value === value)?.about;
  return (
    <fieldset class="choice" disabled={locked}>
      <legend>{local(setting).name}</legend>
      <div class="row">
        {options.map((o) => (
          <button type="button" key={o.value} aria-pressed={o.value === value} onClick={() => tell.setting(setting.id, o.value)}>
            {o.name}
          </button>
        ))}
      </div>
      {about && <p class="note">{about}</p>}
    </fieldset>
  );
}

const extras = roomSettings.filter((s) => s.isExtra);
/** What is played on top of the basic rules. Any number of these can be on. */
function Extras({ values, locked }: { values: Record<string, SettingValue>; locked: boolean }) {
  const on = extras.filter((s) => values[s.id] === ON);
  return (
    <fieldset class="choice" disabled={locked}>
      <legend>{w.extras}</legend>
      <div class="row">
        {extras.map((s) => (
          <button type="button" key={s.id} aria-pressed={on.includes(s)} onClick={() => tell.setting(s.id, on.includes(s) ? OFF : ON)}>
            {local(s).name}
          </button>
        ))}
      </div>
      {on.length === 0 && <p class="note">{w.basic(local(BASIC).name, local(BASIC).about)}</p>}
      {on.map((s) => (
        <p class="note" key={s.id}>
          {w.extra(local(s).name, local(s.options.find((o) => o.value === ON)!).about!)}
        </p>
      ))}
    </fieldset>
  );
}

/** Made from the list of settings, so a new one appears by itself. */
export function SettingsForm({ values, locked = false }: { values: Record<string, SettingValue>; locked?: boolean }) {
  return (
    <div class="settings">
      <Extras values={values} locked={locked} />
      {roomSettings
        .filter((s) => !s.isExtra)
        .map((s) => (
          <ChoiceField key={s.id} setting={s} value={values[s.id]} locked={locked} />
        ))}
    </div>
  );
}

/** Lets the host bring something from a file, or what was made in this browser. */
function Bring({ what, own, explain, onBrought, children }: BringProps) {
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const bring = async (file: Blob | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const wrong = await tell.bring(what, text);
      setIssues(wrong.map((issue) => explain(issue)));
      if (wrong.length === 0) onBrought?.(text);
    } catch {
      setIssues([w.failed]);
    }
    setBusy(false);
    if (field.current) field.current.value = '';
  };
  return (
    <div class="own-file">
      {own && (
        <button type="button" disabled={busy} onClick={() => void bring(new Blob([own.text()]))}>
          {own.label}
        </button>
      )}
      <button type="button" disabled={busy} onClick={() => field.current?.click()}>
        {busy ? w.checking : what === 'house' ? w.houseFile : w.numbersFile}
      </button>
      {children}
      <input ref={field} type="file" accept=".json,application/json" hidden onChange={(e) => void bring(e.currentTarget.files?.[0])} />
      {issues.length > 0 && (
        <div class="problem" role="alert">
          <p>{w.refused}</p>
          <ul>
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
interface BringProps {
  what: 'house' | 'numbers';
  /** What was made in this browser, if there is something. */
  own: { label: string; text(): string } | null;
  explain(issue: string): string;
  /** Called with a file once the server has taken it. */
  onBrought?(text: string): void;
  children: ComponentChildren;
}

export function OwnHouse() {
  const drawn = drawnHouse.value;
  return (
    <Bring what="house" explain={houseProblem} own={drawn && { label: w.useDrawn(drawn.name), text: () => JSON.stringify(drawn) }}>
      <a href={inSameLanguage('editor.html')} target="_blank" rel="noreferrer">
        {w.draw}
      </a>
    </Bring>
  );
}
/** The draft as it was when it was last brought from this page. */
const sent = signal<string | null>(null);
export function OwnNumbers() {
  const count = changes.value.length;
  const file = draftFile(DRAFT_NAME);
  const isIn = sent.value !== null && brought.value.numbers === DRAFT_NAME;
  const own = {
    label: isIn ? w.bringAgain : w.useNumbers(count),
    text: () => file,
  };
  return (
    <Bring what="numbers" explain={inWords} onBrought={(text) => (sent.value = text)} own={count > 0 && !(isIn && sent.value === file) ? own : null}>
      <a href={inSameLanguage('workshop.html')} target="_blank" rel="noreferrer">
        {w.tune}
      </a>
    </Bring>
  );
}
