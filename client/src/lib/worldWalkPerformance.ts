import type { PetWalkPos } from "@/hooks/usePetWalkController";

export type WorldWalkFrameSample = {
  frameMs: number;
  collisionMs: number;
  callbackMs: number;
  position: PetWalkPos;
};

/** Visit-local, opt-in diagnostics. Records only frames with held movement
 * input. No reporting, timers or React state updates in the movement loop. */
export class WorldWalkPerformance {
  frames = 0;
  over50 = 0;
  longest = 0;
  longestAt: PetWalkPos | null = null;
  collisionMax = 0;
  callbackMax = 0;
  record = ({ frameMs, collisionMs, callbackMs, position }: WorldWalkFrameSample) => {
    if (frameMs <= 0) return;
    this.frames++;
    if (frameMs > 50) this.over50++;
    if (frameMs > this.longest) {
      this.longest = frameMs;
      this.longestAt = { ...position };
    }
    this.collisionMax = Math.max(this.collisionMax, collisionMs);
    this.callbackMax = Math.max(this.callbackMax, callbackMs);
  };
  summary() {
    const at = this.longestAt ? ` at ${(this.longestAt.x * 100).toFixed(1)}%, ${(this.longestAt.y * 100).toFixed(1)}%` : "";
    return `Walk: ${this.frames} frames · ${this.over50} over 50 ms · worst ${this.longest.toFixed(1)} ms${at}\nMax collision ${this.collisionMax.toFixed(1)} ms · movement callback ${this.callbackMax.toFixed(1)} ms`;
  }
}
