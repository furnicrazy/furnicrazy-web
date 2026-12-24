import type { Blocker, Eye } from 'furnicrazy-core';
import type { Alive } from './pose.ts';

/** One thing to draw. */
export interface Drawn {
  /** Stays the same as long as it is the same thing on screen. */
  key: string;
  look: string;
  x: number;
  y: number;
  z: number;
  ux: number;
  uy: number;
  alive?: Alive;
  /** Seconds since it was struck. */
  struck?: number;
  /** 0 is black, 1 as bright as the place where it is. For what comes and goes. */
  light: number;
  /** The player's own: it is never in the dark. */
  own?: true;
  /** Shows through whatever is above it. */
  through?: boolean;
  /** Replaces white in the model. */
  tint?: string;
}
export interface Frame {
  /** The camera is a fixed height above these feet. */
  feet: { x: number; y: number; z: number };
  /** The storey that is shown; the others are left out. */
  storey: number;
  /** Whose sight darkens the picture, and how far it reaches; null to show everything. */
  sight: { eye: Eye; range: number; blockers: (Blocker & { stand: boolean; loose: boolean })[]; seenSolids: Map<string, boolean> } | null;
  bodies: Drawn[];
  /** How far each sliding thing is open. */
  movers: Map<string, number>;
}
