import type { Intent } from 'furnicrazy-core';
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

  constructor(canvas: HTMLCanvasElement, client: MatchClient, on: { intent(): Intent; beforeTick(): void; afterTick(): void }) {
    this.client = client;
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
    const tick = 1 / this.client.hz;
    while (this.waiting >= tick) {
      this.waiting -= tick;
      this.beforeTick();
      this.client.tick(this.intent());
      this.afterTick();
    }
    if (this.client.ready) this.stage.draw(this.client.frame(seconds, this.waiting / tick, this.stage.bodyLight));
    this.request = requestAnimationFrame(this.paint);
  };

  dispose() {
    cancelAnimationFrame(this.request);
    this.stage.dispose();
  }
}
