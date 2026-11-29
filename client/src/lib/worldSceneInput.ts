/** Two completed, nearby, stationary taps are required. Drag, pinch, action
 * taps and lifecycle cancellation clear the pending first tap in the caller. */
export type WorldInputPoint = { x: number; y: number };
export type WorldEmptyTap = WorldInputPoint & { at: number; pointerType: string };
export const WORLD_TAP_MAX_DURATION = 300;
export const WORLD_TAP_SLOP = 6;
export const WORLD_DOUBLE_TAP_INTERVAL = 350;
export const WORLD_DOUBLE_TAP_RADIUS = 28;

export function worldShortTap(startedAt: number, endedAt: number) {
  return endedAt >= startedAt && endedAt - startedAt <= WORLD_TAP_MAX_DURATION;
}

export function worldDoubleTap(previous: WorldEmptyTap | null, current: WorldEmptyTap) {
  return !!previous && current.pointerType === previous.pointerType &&
    current.at >= previous.at && current.at - previous.at <= WORLD_DOUBLE_TAP_INTERVAL &&
    Math.hypot(current.x - previous.x, current.y - previous.y) <= WORLD_DOUBLE_TAP_RADIUS;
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
