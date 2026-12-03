import type { PlayerCharacterPart } from "@shared/playerCharacter";
import { WORLD_WALK_SPEED } from "./worldSceneWalk";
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

export type WorldAttackArm = "left_arm" | "right_arm";

/** The padded body editor uses a centered image pivot, not the shoulder.
 * Use the visible arm's inner top edge. Legacy cropped art has its own
 * authored joint. The fallback still keeps every attached layer together. */
export function worldArmJoint(part: PlayerCharacterPart | undefined, side: WorldAttackArm, bounds?: AlphaBounds | null, aspect = 1) {
  const fallback = { x: side === "left_arm" ? 36 : 64, y: 45 };
  if (!part) return fallback;
  if (part.widthPct !== 100 || part.xPct !== 50 || part.yPct !== 50 ||
      part.pivotXPct !== 50 || part.pivotYPct !== 50 || part.rotationDeg !== 0)
    return { x: part.xPct, y: part.yPct };
  if (!bounds || (bounds.width === 1 && bounds.height === 1) || !Number.isFinite(aspect)) return fallback;
  const center = bounds.left + bounds.width / 2;
  const x = (bounds.left + bounds.width * (center < .5 ? .7 : .3)) * 100;
  const y = 50 + (bounds.top + Math.min(.025, bounds.height * .12) - .5) * 100 * aspect;
  return { x: Math.max(0, Math.min(100,x)), y: Math.max(0, Math.min(100,y)) };
}

/** Convert an authored position on the held-out canvas back into the
 * shoulder-relative layer that carries the item. Only its center moves;
 * the item's artwork is rendered rigidly in the renderer. */
export function worldArmLocalPoint(point: {xPct:number;yPct:number},
  shoulder: {x:number;y:number}, angleDeg: number) {
  const r = -angleDeg * Math.PI / 180;
  const dx = point.xPct - shoulder.x, dy = point.yPct - shoulder.y;
  return {xPct: shoulder.x + dx * Math.cos(r) - dy * Math.sin(r),
    yPct: shoulder.y + dx * Math.sin(r) + dy * Math.cos(r)};
}

// Distance, not wall-clock time, drives the front-facing rig. A full cycle
// contains two steps; at full world speed this is about 2.4 lively footfalls/second.
export const WORLD_GAIT_CYCLE = 128 * WORLD_WALK_SPEED / 156; // preserve the original animation cadence at the faster travel speed
export const REST_WORLD_GAIT = {
  phase: 0, leftScale: 1, rightScale: 1, squash: .84, leftInward: 0, rightInward: 0, headLean: 0,
};
export type WorldWalkGait = typeof REST_WORLD_GAIT;

/** Use resolved, scene-space motion, with a small diagonal dead band so
 * tiny joystick corrections don't flash between front and rear art. */
export function worldRearFacing(dx: number, dy: number, previous = false): boolean {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx,dy) < .0001) return previous;
  return dy < 0 && -dy >= Math.abs(dx) * (previous ? .8 : 1);
}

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
  // A slightly stronger inward reach makes the upward step readable without
  // moving the hip, planted foot or the attachment seam.
  const inward = worldRearFacing(dx,dy) ? 5 : 1.8;
  return {
    phase,
    leftScale: 1 - .08 * left,
    rightScale: 1 - .08 * right,
    leftInward: inward * left,
    rightInward: right ? -inward * right : 0,
    // Rise on BOTH passing steps and return to the same resting height at
    // every footfall. The feet anchor stays fixed, so this reads as a
    // springy weight shift rather than a single stretch/compress per cycle.
    squash: REST_WORLD_GAIT.squash + .08 * (left + right),
    // Direction influences the entire head, never the eyes or mouth alone.
    // A sub-degree lean with distance damping cannot slide facial features
    // across the head when rapidly correcting direction at a wall.
    headLean: previous.headLean + (.65 * dx / distance - previous.headLean) * (1 - Math.exp(-distance / 24)),
  };
}


/** Head compensation must pivot around the actual visible neck, not the
 * center of a padded 1000px image. Apply the authored transform to the
 * bottom-center of the head artwork in character coordinates. */
export function worldHeadJoint(part: PlayerCharacterPart | undefined, bounds?: AlphaBounds | null, aspect = 1) {
  if (!part) return {x: 50, y: 45};
  const usable = bounds && !(bounds.left === 0 && bounds.top === 0 && bounds.width === 1 && bounds.height === 1);
  const x = usable ? bounds.left + bounds.width / 2 : .5;
  const y = usable ? bounds.top + bounds.height : part.widthPct === 100 ? .45 : 1;
  const dx = (x - part.pivotXPct / 100) * part.widthPct;
  const dy = (y - part.pivotYPct / 100) * part.widthPct * aspect;
  const r = part.rotationDeg * Math.PI / 180;
  return {
    x: Math.max(0, Math.min(100, part.xPct + dx * Math.cos(r) - dy * Math.sin(r))),
    y: Math.max(0, Math.min(100, part.yPct + dx * Math.sin(r) + dy * Math.cos(r))),
  };
}


type PartGeometry = { bounds: AlphaBounds; aspect: number };
/** The collision and draw-depth point is the actual bottom of the feet,
 * not 94% of an arbitrary padded art canvas. Wait for both authored feet to
 * have geometry; unusual or missing full-canvas art keeps the old fallback. */
export function worldFeetAnchor(parts: readonly PlayerCharacterPart[],
  geometryFor: (part: PlayerCharacterPart) => PartGeometry | undefined) {
  const feet = parts.filter(p => p.partType === "left_foot" || p.partType === "right_foot");
  const contact = feet.length ? feet : parts.filter(p => p.partType === "left_leg" || p.partType === "right_leg");
  if (!contact.length) return 94;
  let bottom = -Infinity;
  for (const part of contact) {
    const geometry=geometryFor(part);
    if (!geometry) return 94;
    const {bounds,aspect}=geometry;
    if (part.widthPct === 100 && bounds.left === 0 && bounds.top === 0 && bounds.width === 1 && bounds.height === 1) return 94;
    const r=part.rotationDeg*Math.PI/180;
    for(const x of [bounds.left,bounds.left+bounds.width]) for(const y of [bounds.top,bounds.top+bounds.height]){
      const dy=(y-part.pivotYPct/100)*part.widthPct*aspect;
      const dx=(x-part.pivotXPct/100)*part.widthPct;
      bottom=Math.max(bottom,part.yPct+dx*Math.sin(r)+dy*Math.cos(r));
    }
  }
  // Bad/unfinished uploads cannot move the actor's anchor off the canvas.
  return bottom>=50&&bottom<=110?bottom:94;
}
