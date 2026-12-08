import type { AlphaBounds } from "./alphaBounds";

/** Suggest a vertical join using visible artwork, never the transparent PNG edges.
 * Preview only: different species can have intentional spacing and neck shapes. */
export function suggestHeadAlignment(
  head: { posY: number; height: number; rotation?: number },
  headBounds: AlphaBounds,
  body: { posY: number; height: number; rotation?: number },
  bodyBounds: AlphaBounds,
): number | null {
  if (head.rotation || body.rotation) return null;
  const bottom = head.posY + head.height * (headBounds.top + headBounds.height);
  const top = body.posY + body.height * bodyBounds.top;
  const gap = top - bottom;
  if (gap < 10) return null;
  return Math.min(500, Math.round(gap + body.height * bodyBounds.height * 0.025));
}
