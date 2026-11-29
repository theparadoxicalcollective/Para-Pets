import type { WorldScenePlacement } from "@shared/worlds/worldSceneContent";

/** Two completed, nearby, stationary taps are required. Drag, pinch, action
 * taps and lifecycle cancellation clear the pending first tap in the caller. */
export type WorldInputPoint = { x: number; y: number };
export type WorldEmptyTap = WorldInputPoint & { at: number; startedAt?: number; receivedAt?: number; pointerType: string };
export const WORLD_TAP_MAX_DURATION = 550;
export const WORLD_TAP_SLOP = 6;
export const WORLD_DOUBLE_TAP_INTERVAL = 650;
export const WORLD_DOUBLE_TAP_RADIUS = 56;

/** Touch jitter is larger than mouse movement, especially on a busy phone. */
export function worldTapSlop(pointerType: string) {
  return pointerType === "mouse" ? WORLD_TAP_SLOP : 16;
}
export function worldShortTap(startedAt: number, endedAt: number, deliveredDuration?: number) {
  const inputDuration = endedAt - startedAt;
  // An ordered pointerdown/up can have a reversed native clock as well.
  // Keep real long presses excluded; only use receipt time for clock skew.
  const duration = inputDuration >= 0 ? inputDuration : deliveredDuration;
  return duration !== undefined && duration >= 0 && duration <= WORLD_TAP_MAX_DURATION;
}

export function worldDoubleTap(previous: WorldEmptyTap | null, current: WorldEmptyTap) {
  if (!previous || current.pointerType !== previous.pointerType ||
      Math.hypot(current.x - previous.x, current.y - previous.y) > WORLD_DOUBLE_TAP_RADIUS) return false;
  // Prefer the native input clock: a busy main thread may dispatch the second
  // release late even though the player began the tap in time.
  const secondStart = current.startedAt ?? current.at;
  const inputGap = secondStart - previous.at;
  if (current.at >= previous.at && inputGap >= -50 && inputGap <= WORLD_DOUBLE_TAP_INTERVAL) return true;
  // Native mobile pointer timestamps can even run backwards on consecutive,
  // already-completed gestures. The viewport has rejected all overlapping
  // fingers, drags and pinches, so use monotonic delivery time ONLY for this
  // inconsistent-clock case (never extend a normally timestamped late tap).
  if ((inputGap < 0 || current.at < previous.at) && current.startedAt !== undefined &&
      current.receivedAt !== undefined && previous.receivedAt !== undefined) {
    const deliveryGap = current.receivedAt - previous.receivedAt;
    return deliveryGap >= 0 && deliveryGap <= WORLD_DOUBLE_TAP_INTERVAL;
  }
  return false;
}

export function worldJoystickCenter(point: WorldInputPoint, viewport: { width: number; height: number }, inset: number): WorldInputPoint {
  const clamp = (value: number, span: number) => span < inset * 2 ? span / 2 : Math.max(inset, Math.min(span - inset, value));
  return { x: clamp(point.x, viewport.width), y: clamp(point.y, viewport.height) };
}

/** Only the visible circular joystick accepts walking input. Its decoration
 * stays pointer-transparent; the viewport owns the full captured gesture. */
export function worldJoystickHit(point: WorldInputPoint, center: WorldInputPoint | null, radius: number) {
  return center !== null && Math.hypot(point.x - center.x, point.y - center.y) <= radius;
}

// Canvas terrain uses authored coordinates, so input never scans every
// painted water tile or measures DOM on a pointer event.
type WorldSize = { width: number; height: number };
const HIT_CELL = 240;
export function worldPlacementLocal(placement: WorldScenePlacement, point: WorldInputPoint, world: WorldSize) {
  const dx = (point.x - placement.xPct) * world.width;
  const dy = (point.y - placement.yPct) * world.height;
  const angle = (placement.rotation ?? 0) * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const u = .5 + (dx * c + dy * s) / placement.size;
  return { x: placement.flipped ? 1 - u : u, y: .5 + (-dx * s + dy * c) / placement.size };
}
export function worldTerrainHitIndex(placements: readonly WorldScenePlacement[], world: WorldSize) {
  const cells = new Map<string, Array<{ placement: WorldScenePlacement; x: number; y: number; cos: number; sin: number }>>();
  for (const placement of placements) {
    if (placement.kind !== "terrain" || (placement.effectType !== "garden_plot" && placement.effectType !== "water_path")) continue;
    const x = placement.xPct * world.width, y = placement.yPct * world.height;
    const angle = (placement.rotation ?? 0) * Math.PI / 180;
    const entry = { placement, x, y, cos: Math.cos(angle), sin: Math.sin(angle) };
    const radius = placement.size / 2;
    for (let cx = Math.floor((x - radius) / HIT_CELL); cx <= Math.floor((x + radius) / HIT_CELL); cx++)
      for (let cy = Math.floor((y - radius) / HIT_CELL); cy <= Math.floor((y + radius) / HIT_CELL); cy++) {
        const key = cx + ":" + cy;
        const bucket = cells.get(key);
        if (bucket) bucket.push(entry); else cells.set(key, [entry]);
      }
  }
  return (point: WorldInputPoint) => {
    const x = point.x * world.width, y = point.y * world.height;
    let water: WorldScenePlacement | undefined;
    for (const entry of cells.get(Math.floor(x / HIT_CELL) + ":" + Math.floor(y / HIT_CELL)) ?? []) {
      const dx = x - entry.x, dy = y - entry.y;
      if (Math.abs(dx * entry.cos + dy * entry.sin) / (entry.placement.size / 2) +
          Math.abs(-dx * entry.sin + dy * entry.cos) / (entry.placement.size / 4) > 1) continue;
      if (entry.placement.effectType === "garden_plot") return entry.placement;
      water ??= entry.placement;
    }
    return water;
  };
}
