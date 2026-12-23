import { useState } from 'preact/hooks';
import { speaker } from '../audio/speaker.ts';

export function Volume() {
  const [volume, setVolume] = useState(speaker.volume);
  return (
    <label class="setting">
      音量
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
