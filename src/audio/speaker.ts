import { SOUNDS, type Layer, type SoundName } from './sounds.ts';

const STORE = 'furnicrazy.volume';
/** The same sound is not started again within this many seconds. */
const APART = 0.06;

/** Plays sounds, once the browser allows it after a first tap or key. */
class Speaker {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private hiss: AudioBuffer | null = null;
  private readonly last = new Map<SoundName, number>();
  volume = 0.7;

  constructor() {
    try {
      const saved = Number.parseFloat(localStorage.getItem(STORE) ?? '');
      if (saved >= 0 && saved <= 1) this.volume = saved;
    } catch {
      // Without storage the usual volume does.
    }
    if (typeof addEventListener !== 'function') return;
    const wake = () => {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') void this.context.resume();
    };
    for (const event of ['pointerdown', 'keydown']) addEventListener(event, wake, { capture: true, passive: true });
  }

  setVolume(volume: number) {
    this.volume = volume;
    if (this.master) this.master.gain.value = volume ** 2;
    try {
      localStorage.setItem(STORE, String(volume));
    } catch {
      // Not kept for next time.
    }
  }

  /** `side` from -1, left, to 1, right; `loud` from 0 to 1. */
  play(name: SoundName, side = 0, loud = 1) {
    const { context } = this;
    if (!context || context.state !== 'running' || this.volume === 0 || loud <= 0.02) return;
    const now = context.currentTime;
    if (now - (this.last.get(name) ?? -1) < APART) return;
    this.last.set(name, now);
    if (!this.master) {
      this.master = context.createGain();
      this.master.gain.value = this.volume ** 2;
      this.master.connect(context.destination);
    }
    const pan = new StereoPannerNode(context, { pan: Math.max(-1, Math.min(1, side)) });
    pan.connect(this.master);
    // A little different every time, or it would sound like a machine.
    const pitch = 0.94 + Math.random() * 0.12;
    for (const layer of SOUNDS[name] as Layer[]) this.layer(context, layer, pan, now, pitch, loud);
  }

  private layer(context: AudioContext, layer: Layer, to: AudioNode, now: number, pitch: number, loud: number) {
    const start = now + (layer.after ?? 0);
    const end = start + layer.seconds;
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(layer.gain * loud, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, end);
    gain.connect(to);
    if (layer.kind === 'tone') {
      const tone = new OscillatorNode(context, { type: layer.wave });
      tone.frequency.setValueAtTime(layer.from * pitch, start);
      tone.frequency.exponentialRampToValueAtTime(layer.to * pitch, end);
      tone.connect(gain);
      tone.start(start);
      tone.stop(end);
      return;
    }
    const filter = new BiquadFilterNode(context, { type: 'lowpass' });
    filter.frequency.setValueAtTime(layer.from * pitch, start);
    filter.frequency.exponentialRampToValueAtTime(layer.to * pitch, end);
    const noise = new AudioBufferSourceNode(context, { buffer: this.noise(context), loop: true });
    noise.connect(filter).connect(gain);
    noise.start(start, Math.random());
    noise.stop(end);
  }

  private noise(context: AudioContext) {
    if (this.hiss) return this.hiss;
    this.hiss = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return this.hiss;
  }
}
export const speaker = new Speaker();
