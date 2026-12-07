import { isParkWaterPath } from "@shared/petParkTerrainDetails";
import type { WorldScenePlacement } from "@shared/worlds/worldSceneContent";

export type WorldInputPoint = { x: number; y: number };
export const WORLD_TAP_MAX_DURATION = 550;
export const WORLD_TAP_SLOP = 6;
export const WORLD_JOYSTICK_HOLD_MS = 135;
export const WORLD_JOYSTICK_DEAD_ZONE = 4;
export const WORLD_TOUCH_WALK_START = 9;

/** A deliberate drag starts walking before the tap/hold timer expires. */
export function worldIntentionalWalk(distance: number, pointerType: string, visible: boolean, moving: boolean) {
  return moving || distance >= (visible ? WORLD_JOYSTICK_DEAD_ZONE : pointerType === "mouse" ? WORLD_TAP_SLOP : WORLD_TOUCH_WALK_START);
}

/** The swept solver covers missed frames without slowing walking with the
 * display FPS. Bound work after a stall, and discard suspended-tab time. */
export function worldWalkFrameSeconds(elapsedMs: number) {
  return Number.isFinite(elapsedMs) && elapsedMs < 1000 ? Math.max(0, Math.min(elapsedMs / 1000, .25)) : 0;
}

/** Touch jitter is larger than mouse movement, especially on a busy phone. */
export function worldTapSlop(pointerType: string) {
  return pointerType === "mouse" ? WORLD_TAP_SLOP : 16;
}
export function worldShortTap(startedAt: number, endedAt: number, deliveredDuration?: number, maxDuration = WORLD_TAP_MAX_DURATION) {
  const inputDuration = endedAt - startedAt;
  // An ordered pointerdown/up can have a reversed native clock as well.
  // Keep real long presses excluded; only use receipt time for clock skew.
  const duration = inputDuration >= 0 ? inputDuration : deliveredDuration;
  return duration !== undefined && duration >= 0 && duration <= maxDuration;
}

/** Before the hold opens, allow ordinary tap jitter. Once moving, always
 * send the pointer back to the controller, including a return to center. */
export function worldWalkDeflected(distance: number, pointerType: string, visible: boolean, moving: boolean) {
  return moving || distance >= (visible ? WORLD_JOYSTICK_DEAD_ZONE : worldTapSlop(pointerType));
}

/** Radial analog input: zero motion at center, then continuously ramp to
 * full speed instead of jumping straight to 20%-25% speed at first deflection. */
export function worldJoystickDirection(x: number, y: number, maxRadius: number) {
  const distance = Math.hypot(x, y);
  if (distance <= WORLD_JOYSTICK_DEAD_ZONE) return { dx: 0, dy: 0 };
  const magnitude = Math.min(1, (distance - WORLD_JOYSTICK_DEAD_ZONE) / (maxRadius - WORLD_JOYSTICK_DEAD_ZONE));
  return { dx: x / distance * magnitude, dy: y / distance * magnitude };
}

export function worldJoystickCenter(point: WorldInputPoint, viewport: { width: number; height: number }, inset: number): WorldInputPoint {
  const clamp = (value: number, span: number) => span < inset * 2 ? span / 2 : Math.max(inset, Math.min(span - inset, value));
  return { x: clamp(point.x, viewport.width), y: clamp(point.y, viewport.height) };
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
    if (placement.kind !== "terrain" || (placement.effectType !== "garden_plot" && !isParkWaterPath(placement.effectType))) continue;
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

/** Own pointer samples at the viewport boundary, not at the changing artwork
 * underneath. Window capture also finishes drags when WebKit cannot grant
 * pointer capture or an element under the finger is removed. Losing capture
 * is not a release: a held pointer can continue delivering samples through
 * window capture. Only pointerup/pointercancel (or page-level blur/visibility
 * cleanup) end the gesture. Unrelated HUD input is untouched. */
export function bindWorldPointerInput(target: HTMLDivElement, handlers: {
  down: (event: PointerEvent, target: HTMLDivElement) => void;
  move: (event: PointerEvent, target: HTMLDivElement) => void;
  end: (event: PointerEvent, target: HTMLDivElement) => void;
}) {
  const down = (event: PointerEvent) => handlers.down(event, target);
  const move = (event: PointerEvent) => handlers.move(event, target);
  const end = (event: PointerEvent) => handlers.end(event, target);
  const options = { capture: true, passive: false };
  const preventZoom = (event: Event) => event.preventDefault();
  // Safari can send native gesture events independently of pointer events.
  // Only the gameplay viewport owns this restriction.
  for (const type of ["gesturestart", "gesturechange", "gestureend", "wheel"])
    target.addEventListener(type, preventZoom, options);
  target.addEventListener("pointerdown", down, options);
  window.addEventListener("pointermove", move, options);
  window.addEventListener("pointerup", end, options);
  window.addEventListener("pointercancel", end, options);
  return () => {
    for (const type of ["gesturestart", "gesturechange", "gestureend", "wheel"])
      target.removeEventListener(type, preventZoom, options);
    target.removeEventListener("pointerdown", down, options);
    window.removeEventListener("pointermove", move, options);
    window.removeEventListener("pointerup", end, options);
    window.removeEventListener("pointercancel", end, options);
  };
}

/** Mobile browser chrome/safe-area height changes are not new gestures.
 * Actual rotations or major geometry changes invalidate pinch coordinates. */
export function worldGestureViewportInvalidated(previous: {width: number; height: number}, next: {width: number; height: number}) {
  return Math.abs(next.width - previous.width) > 2 ||
    Math.abs(next.height - previous.height) > Math.max(80, previous.height * .25);
}
