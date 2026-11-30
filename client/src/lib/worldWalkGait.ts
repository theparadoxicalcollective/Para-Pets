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
// contains two steps; at full world speed this is about 1.8 relaxed footfalls/second.
export const WORLD_GAIT_CYCLE = 196;
export const REST_WORLD_GAIT = {
  phase: 0, leftScale: 1, rightScale: 1, armSwing: 0, squash: .84, leftInward: 0, rightInward: 0,
};
export type WorldWalkGait = typeof REST_WORLD_GAIT;

export function advanceWorldWalkGait(previous: WorldWalkGait, dx: number, dy: number): WorldWalkGait {
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance > 32) return REST_WORLD_GAIT; // spawn/recovery, not a step
  if (distance < .0001) return previous;
  const phase = (previous.phase + distance / WORLD_GAIT_CYCLE) % 1;
  const angle = phase * 2 * Math.PI;
  const rawSwing = Math.sin(angle);
  const swing = Math.abs(rawSwing) < 1e-6 ? 0 : rawSwing;
  // Smooth lift and landing: squared half-waves have zero velocity at
  // contact. The planted foot remains full length. A tiny hip-anchored shear
  // draws the lifted foot toward center without translating either hip.
  const left = Math.max(0,swing) ** 2, right = Math.max(0,-swing) ** 2;
  return {
    phase,
    leftScale: 1 - .13 * left,
    rightScale: 1 - .13 * right,
    leftInward: 3.2 * left,
    rightInward: right ? -3.2 * right : 0,
    armSwing: .95 * swing,
    // Soft contact compression, then an alternating rise. The foot
    // anchor stays fixed and neither arm moves farther from the torso.
    squash: .84 - .034 * Math.cos(angle) ** 4 + .020 * left + .016 * right,
  };
}


/** Inverse scaling retains the face/hair’s original size. Compensate 88% of
 * the head translation as well, leaving just a tiny shared step response.
 * The parent pivot is 94%, and the head wrapper pivot is 45%. */
export function worldWalkHeadShift(squash: number) {
  return 49 * (squash - REST_WORLD_GAIT.squash) / squash * .88;
}
