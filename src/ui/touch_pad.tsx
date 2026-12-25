import { useEffect, useRef, useState } from 'preact/hooks';
import type { Slot } from 'furnicrazy-core';
import { words } from '../words/index.ts';
import { letGo, pushStick, STICK_REACH, touch } from '../play/touch.ts';

interface Origin {
  x: number;
  y: number;
}

/** A stick that appears under the left thumb wherever it lands. */
function Stick() {
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  /** The finger that steers. Others come and go without a say, and whatever they hold stays held. */
  const finger = useRef<number | null>(null);
  const end = (e: PointerEvent) => {
    if (e.pointerId !== finger.current) return;
    finger.current = null;
    setOrigin(null);
    pushStick(0, 0);
  };
  return (
    <div
      class="stick-area"
      onPointerDown={(e) => {
        if (finger.current !== null) return;
        finger.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        setOrigin({ x: e.clientX, y: e.clientY });
        setKnob({ x: 0, y: 0 });
      }}
      onPointerMove={(e) => {
        if (!origin || e.pointerId !== finger.current) return;
        const dx = e.clientX - origin.x;
        const dy = e.clientY - origin.y;
        pushStick(dx, dy);
        const far = Math.max(1, Math.hypot(dx, dy) / STICK_REACH);
        setKnob({ x: dx / far, y: dy / far });
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      {origin && (
        <span class="stick" style={{ left: `${origin.x}px`, top: `${origin.y}px` }}>
          <i style={{ translate: `${knob.x}px ${knob.y}px` }} />
        </span>
      )}
    </div>
  );
}

/** Slides the door for as long as the thumb is on it. */
function Door({ name }: { name: string }) {
  const end = () => void (touch.use = false);
  useEffect(() => end, []);
  return (
    <button
      type="button"
      class="thumb use"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        touch.use = true;
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      {name}
    </button>
  );
}

interface Buttons {
  attack: number;
  skill: number | null;
  door: string | null;
}

/** Everything a phone needs in a match. `waiting` tells how much of each pause is left, from 1 to 0. */
export function TouchPad({ attack, skill, door }: Buttons) {
  useEffect(() => letGo, []);
  const button = (slot: Slot, name: string, waiting = 0) => (
    <button
      type="button"
      class={`thumb ${slot}`}
      style={{ '--wait': `${Math.min(1, waiting) * 100}%` }}
      onPointerDown={(e) => {
        e.preventDefault();
        touch.press = slot;
      }}
    >
      {name}
    </button>
  );
  return (
    <>
      <Stick />
      <div class="thumbs">
        {door && <Door name={door} />}
        {skill !== null && button('skill', words.match.shortSkill, skill)}
        {button('hide', words.match.hide)}
        {button('jump', words.match.jump)}
        {button('attack', words.match.shortAttack, attack)}
      </div>
    </>
  );
}
