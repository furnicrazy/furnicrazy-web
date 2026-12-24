/** Every sound is put together from simple parts, so there are no files to load. */
export type Layer =
  /** A note that slides from one pitch to another, in hertz. */
  | { kind: 'tone'; wave: OscillatorType; from: number; to: number; seconds: number; gain: number; after?: number }
  /** Hiss, darker the lower the cut-off. */
  | { kind: 'noise'; from: number; to: number; seconds: number; gain: number; after?: number };

export const SOUNDS = {
  wake: [
    { kind: 'tone', wave: 'sine', from: 300, to: 880, seconds: 0.12, gain: 0.35 },
    { kind: 'tone', wave: 'sine', from: 420, to: 1180, seconds: 0.1, gain: 0.25, after: 0.09 },
  ],
  hide: [{ kind: 'tone', wave: 'sine', from: 620, to: 240, seconds: 0.22, gain: 0.25 }],
  attack: [
    { kind: 'noise', from: 500, to: 2600, seconds: 0.3, gain: 0.2, after: 0.25 },
    { kind: 'tone', wave: 'triangle', from: 150, to: 330, seconds: 0.45, gain: 0.2 },
  ],
  skill: [
    { kind: 'tone', wave: 'triangle', from: 180, to: 760, seconds: 0.5, gain: 0.25 },
    { kind: 'noise', from: 900, to: 4200, seconds: 0.35, gain: 0.22, after: 0.42 },
  ],
  jump: [{ kind: 'tone', wave: 'sine', from: 240, to: 520, seconds: 0.14, gain: 0.28 }],
  hit: [
    { kind: 'noise', from: 2200, to: 260, seconds: 0.16, gain: 0.5 },
    { kind: 'tone', wave: 'square', from: 190, to: 70, seconds: 0.14, gain: 0.2 },
  ],
  hurt: [
    { kind: 'noise', from: 1600, to: 180, seconds: 0.22, gain: 0.55 },
    { kind: 'tone', wave: 'square', from: 260, to: 90, seconds: 0.24, gain: 0.26 },
  ],
  dizzy: [
    { kind: 'noise', from: 700, to: 120, seconds: 0.2, gain: 0.6 },
    { kind: 'tone', wave: 'sine', from: 900, to: 620, seconds: 0.3, gain: 0.18, after: 0.2 },
    { kind: 'tone', wave: 'sine', from: 820, to: 560, seconds: 0.3, gain: 0.16, after: 0.5 },
    { kind: 'tone', wave: 'sine', from: 740, to: 500, seconds: 0.36, gain: 0.14, after: 0.8 },
  ],
  break: [
    { kind: 'noise', from: 5200, to: 300, seconds: 0.5, gain: 0.6 },
    { kind: 'tone', wave: 'triangle', from: 320, to: 60, seconds: 0.3, gain: 0.35 },
    { kind: 'noise', from: 3800, to: 900, seconds: 0.18, gain: 0.3, after: 0.34 },
  ],
  door: [{ kind: 'noise', from: 420, to: 760, seconds: 0.7, gain: 0.22 }],
  rush: [
    { kind: 'noise', from: 300, to: 160, seconds: 0.3, gain: 0.7 },
    { kind: 'tone', wave: 'sawtooth', from: 260, to: 390, seconds: 0.22, gain: 0.16, after: 0.22 },
    { kind: 'tone', wave: 'sawtooth', from: 390, to: 300, seconds: 0.3, gain: 0.16, after: 0.46 },
  ],
  babble: [
    { kind: 'tone', wave: 'sine', from: 720, to: 980, seconds: 0.14, gain: 0.16 },
    { kind: 'tone', wave: 'sine', from: 900, to: 640, seconds: 0.18, gain: 0.16, after: 0.18 },
  ],
  cry: [
    { kind: 'tone', wave: 'triangle', from: 560, to: 840, seconds: 0.2, gain: 0.2 },
    { kind: 'tone', wave: 'triangle', from: 840, to: 500, seconds: 0.6, gain: 0.2, after: 0.18 },
  ],
  hum: [
    { kind: 'tone', wave: 'sine', from: 392, to: 440, seconds: 0.4, gain: 0.12 },
    { kind: 'tone', wave: 'sine', from: 440, to: 330, seconds: 0.6, gain: 0.12, after: 0.4 },
  ],
  bark: [
    { kind: 'tone', wave: 'sawtooth', from: 420, to: 190, seconds: 0.1, gain: 0.22 },
    { kind: 'noise', from: 1500, to: 500, seconds: 0.09, gain: 0.3 },
    { kind: 'tone', wave: 'sawtooth', from: 440, to: 180, seconds: 0.12, gain: 0.22, after: 0.2 },
    { kind: 'noise', from: 1500, to: 450, seconds: 0.1, gain: 0.3, after: 0.2 },
  ],
  yap: [
    { kind: 'tone', wave: 'triangle', from: 520, to: 860, seconds: 0.09, gain: 0.22 },
    { kind: 'tone', wave: 'triangle', from: 560, to: 920, seconds: 0.1, gain: 0.22, after: 0.18 },
  ],
  whine: [{ kind: 'tone', wave: 'sine', from: 760, to: 520, seconds: 0.45, gain: 0.12 }],
  throw: [{ kind: 'noise', from: 700, to: 2300, seconds: 0.16, gain: 0.26 }],
  begin: [
    { kind: 'tone', wave: 'triangle', from: 392, to: 392, seconds: 0.16, gain: 0.25 },
    { kind: 'tone', wave: 'triangle', from: 523, to: 523, seconds: 0.16, gain: 0.25, after: 0.15 },
    { kind: 'tone', wave: 'triangle', from: 659, to: 659, seconds: 0.3, gain: 0.25, after: 0.3 },
  ],
  win: [
    { kind: 'tone', wave: 'triangle', from: 523, to: 523, seconds: 0.18, gain: 0.28 },
    { kind: 'tone', wave: 'triangle', from: 659, to: 659, seconds: 0.18, gain: 0.28, after: 0.16 },
    { kind: 'tone', wave: 'triangle', from: 784, to: 784, seconds: 0.18, gain: 0.28, after: 0.32 },
    { kind: 'tone', wave: 'triangle', from: 1047, to: 1047, seconds: 0.5, gain: 0.3, after: 0.48 },
  ],
  over: [
    { kind: 'tone', wave: 'triangle', from: 440, to: 415, seconds: 0.25, gain: 0.24 },
    { kind: 'tone', wave: 'triangle', from: 330, to: 294, seconds: 0.45, gain: 0.24, after: 0.24 },
  ],
} satisfies Record<string, Layer[]>;
export type SoundName = keyof typeof SOUNDS;
