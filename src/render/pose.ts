import { sharedMotions, type Channel, type Clip, type Ease, type MotionRef, type Track } from 'furnicrazy-core/content';

export type Offsets = Partial<Record<Channel, number>>;
/** Joint name, 'root' or 'tell' -> what is added to its resting place. */
export type Pose = Record<string, Offsets>;
export const REST: Pose = Object.freeze({});

/** Exists only while the furniture is revealed. */
export interface Alive {
  since: number;
  /** Metres walked. */
  stride: number;
  moving: boolean;
  /** `at`: 0-1 is the first phase of the action, 1-2 the second, and so on. */
  action?: {
    motion: string;
    at: number;
    /** How far the motion goes, if not as in the model. */
    amp?: number;
    /** Metres that the attack goes beyond the front, for whatever is drawn as far as that. */
    reach?: number;
  };
}

function ease(kind: Ease | undefined, u: number) {
  switch (kind) {
    case 'in':
      return u * u;
    case 'out':
      return 1 - (1 - u) ** 2;
    case 'inOut':
      return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2;
    case 'back':
      return 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
    case 'hold':
      return 0;
    default:
      return u;
  }
}

function valueAt(track: Track, x: number): number {
  if ('wave' in track) {
    const { amp, per, phase = 0, abs, bias = 0 } = track.wave;
    const s = Math.sin((x / per + phase) * Math.PI * 2);
    return bias + amp * (abs ? Math.abs(s) : s);
  }
  const { keys } = track;
  if (x <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [at, value, kind] = keys[i]!;
    const [from, before] = keys[i - 1]!;
    if (x < at) return before + (value - before) * ease(kind, (x - from) / (at - from));
  }
  return keys.at(-1)![1];
}

/** Furniture that is hidden and was not just struck always gets exactly `REST`, whoever controls it. */
export function poseOf(motions: Record<string, MotionRef>, clips: Record<string, Clip>, alive: Alive | undefined, struck: number | undefined): Pose {
  if (!alive && struck === undefined) return REST;
  const pose: Pose = {};
  const play = (name: string, x: number, amp?: number, reach = 0) => {
    const motion = motions[name] ?? sharedMotions[name];
    const clip = motion && clips[motion.clip];
    if (!clip) return;
    for (const track of clip.tracks) {
      const joint = (pose[track.on] ??= {});
      const share = 'of' in track && track.of === 'reach' ? reach : 1;
      joint[track.ch] = (joint[track.ch] ?? 0) + valueAt(track, x) * share * (amp ?? motion.amp ?? 1);
    }
  };
  if (struck !== undefined) play('hit', struck);
  if (!alive) return pose;
  play('reveal', alive.since);
  if (alive.moving) play('move', alive.stride);
  else if (!alive.action) play('idle', alive.since);
  if (alive.action) play(alive.action.motion, alive.action.at, alive.action.amp, alive.action.reach);
  return pose;
}
