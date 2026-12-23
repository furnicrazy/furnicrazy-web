import { computed } from '@preact/signals';
import { useRef, useState } from 'preact/hooks';
import { OWN_HOUSE, roomSettings, type RoomSetting, type SettingValue } from 'furnicrazy-core/content';
import { drawnHouse } from '../editor/drawn_house.ts';
import { problemsOf } from '../editor/house_file.ts';
import { inChinese } from '../editor/problems.ts';
import { ownHouse, room, tell } from './store.ts';

/** Name of the house drawn in this browser, if it can be played. */
const playable = computed(() => (drawnHouse.value && problemsOf(drawnHouse.value).length === 0 ? drawnHouse.value.name : null));

type Choice = Extract<RoomSetting, { kind: 'choice' }>;
type Amount = Extract<RoomSetting, { kind: 'number' }>;

function ChoiceField({ setting, value, locked }: { setting: Choice; value: SettingValue | undefined; locked: boolean }) {
  const options = [...setting.options];
  if (setting.id === 'house') {
    // In a room the server has it; for practice the one drawn here will do, once it can be played.
    const own = room.value ? ownHouse.value : playable.value;
    if (own) options.push({ value: OWN_HOUSE, name: own });
  }
  const about = options.find((o) => o.value === value)?.about;
  return (
    <fieldset class="choice" disabled={locked}>
      <legend>{setting.name}</legend>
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

const AmountField = ({ setting, value, locked }: { setting: Amount; value: SettingValue | undefined; locked: boolean }) => (
  <label class="setting">
    {setting.name}
    <input
      type="range"
      min={setting.least}
      max={setting.most}
      step={setting.step}
      value={value}
      disabled={locked}
      onChange={(e) => tell.setting(setting.id, e.currentTarget.valueAsNumber)}
    />
    <output>{value}</output>
  </label>
);

/** Made from the list of settings, so a new one appears by itself. */
export function SettingsForm({ values, locked = false }: { values: Record<string, SettingValue>; locked?: boolean }) {
  return (
    <div class="settings">
      {roomSettings.map((s) =>
        s.kind === 'choice' ? (
          <ChoiceField key={s.id} setting={s} value={values[s.id]} locked={locked} />
        ) : (
          <AmountField key={s.id} setting={s} value={values[s.id]} locked={locked} />
        ),
      )}
    </div>
  );
}

/** Lets the host bring a house from a file. */
export function OwnHouse() {
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const drawn = drawnHouse.value;
  const bring = async (house: Blob | undefined) => {
    if (!house) return;
    setBusy(true);
    try {
      setIssues((await tell.house(await house.text())).map(inChinese));
    } catch {
      setIssues(['傳不上去，請再試一次。']);
    }
    setBusy(false);
    if (field.current) field.current.value = '';
  };
  return (
    <div class="own-house">
      {drawn && (
        <button type="button" disabled={busy} onClick={() => void bring(new Blob([JSON.stringify(drawn)]))}>
          用我畫的「{drawn.name}」
        </button>
      )}
      <button type="button" disabled={busy} onClick={() => field.current?.click()}>
        {busy ? '檢查中…' : '用自己的房子檔案'}
      </button>
      <a href="editor.html" target="_blank" rel="noreferrer">
        畫一間自己的房子
      </a>
      <input ref={field} type="file" accept=".json,application/json" hidden onChange={(e) => void bring(e.currentTarget.files?.[0])} />
      {issues.length > 0 && (
        <div class="problem" role="alert">
          <p>這個檔案不能用：</p>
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
