import type { PlayerCharacterPart } from "@shared/playerCharacter";
import type { AlphaBounds } from "./alphaBounds";

/** Full canvas uploads have a centered transform irrespective of the real
 * hip joint. Derive that joint from the visible leg top, with a safe fallback
 * for unusual/unreadable artwork. Legacy cropped parts retain authored pivots. */
export function worldGaitHip(part: PlayerCharacterPart | undefined, bounds?: AlphaBounds | null) {
  if (!part) return 60;
  if (part.widthPct !== 100 || part.xPct !== 50 || part.yPct !== 50 ||
      part.pivotXPct !== 50 || part.pivotYPct !== 50 || part.rotationDeg !== 0) return part.yPct;
  const visibleTop = bounds ? bounds.top * 100 : 0;
  return visibleTop >= 40 && visibleTop <= 80 ? Math.min(80, visibleTop + 2) : 60;
}

// Distance, not wall-clock time, drives the front-facing rig. A full cycle
// contains two steps; at full world speed this is about 3 footfalls/second.
export const WORLD_GAIT_CYCLE = 168;
export const REST_WORLD_GAIT = {
  phase: 0, leftScale: 1, rightScale: 1, armSwing: 0, squash: .84,
};
export type WorldWalkGait = typeof REST_WORLD_GAIT;

export function advanceWorldWalkGait(previous: WorldWalkGait, dx: number, dy: number): WorldWalkGait {
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance > 32) return REST_WORLD_GAIT; // spawn/recovery, not a step
  if (distance < .0001) return previous;
  const phase = (previous.phase + distance / WORLD_GAIT_CYCLE) % 1;
  const angle = phase * 2 * Math.PI;
  const swing = Math.sin(angle);
  // Keep both hips and the horizontal position of every limb fixed. The
  // receding leg shortens from the hip while the opposite foot stays planted.
  // Both the leg and its foot/shoe share the same character-space transform.
  return {
    phase,
    leftScale: 1 - .24 * Math.max(0, swing),
    rightScale: 1 - .24 * Math.max(0, -swing),
    armSwing: .55 * swing,
    squash: .84 - .007 * swing * swing,
  };
}
