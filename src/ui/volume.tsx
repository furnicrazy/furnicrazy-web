import { useState } from 'preact/hooks';
import { speaker } from '../audio/speaker.ts';
import { words } from '../words/index.ts';

export function Volume() {
  const [volume, setVolume] = useState(speaker.volume);
  return (
    <label class="setting">
      {words.volume}
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={volume}
        onInput={(e) => {
          setVolume(e.currentTarget.valueAsNumber);
          speaker.setVolume(e.currentTarget.valueAsNumber);
        }}
        onChange={() => speaker.play('wake')}
      />
      <output>{Math.round(volume * 100)}</output>
    </label>
  );
}
