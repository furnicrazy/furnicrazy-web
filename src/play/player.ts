import type { Intent } from 'furnicrazy-core';
import { speaker } from '../audio/speaker.ts';
import { Stage } from '../render/stage.ts';
import type { MatchClient } from './match_client.ts';

/** Runs a match on a canvas: a steady tick for the rules, a picture whenever the screen wants one. */
export class Player {
  private readonly stage: Stage;
  private readonly client: MatchClient;
  private readonly intent: () => Intent;
  private readonly beforeTick: () => void;
  private readonly afterTick: () => void;
  private last = performance.now();
  private waiting = 0;
  private request = 0;
  private readonly audible: boolean;

  constructor(canvas: HTMLCanvasElement, client: MatchClient, on: { intent(): Intent; beforeTick(): void; afterTick(): void }, audible = true) {
    this.client = client;
    this.audible = audible;
    this.intent = on.intent;
    this.beforeTick = on.beforeTick;
    this.afterTick = on.afterTick;
    this.stage = new Stage(canvas, client.scene, client.rules.mode.sightRadius);
    this.request = requestAnimationFrame(this.paint);
  }

  private paint = (now: number) => {
    const seconds = Math.min(0.25, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.waiting += seconds;
    let tick = this.client.tickSeconds;
    while (this.waiting >= tick) {
      this.waiting -= tick;
      this.beforeTick();
      this.client.tick(this.intent());
      this.afterTick();
      tick = this.client.tickSeconds;
    }
    if (this.client.ready) {
      const frame = this.client.frame(seconds, Math.min(1, this.waiting / tick), this.stage.bodyLight);
      this.stage.draw(frame);
      this.listen(frame.feet);
    }
    this.request = requestAnimationFrame(this.paint);
  };

  /** Further away is quieter; left and right are where they are on screen. */
  private listen({ x, y }: { x: number; y: number }) {
    for (const noise of this.client.ears.take()) {
      if (!this.audible) continue;
      const away = Math.hypot(noise.x - x, noise.y - y);
      speaker.play(noise.name, (noise.x - x) / 6, 1 / (1 + (away / 4) ** 2));
    }
  }

  dispose() {
    cancelAnimationFrame(this.request);
    this.stage.dispose();
  }
}
