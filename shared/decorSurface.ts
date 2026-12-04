/**
 * A decoration type's traversal and rendering role, shared across linked copies.
 *
 * Existing unclassified decor is a barrier. Water source remains the existing
 * independent persisted boolean to preserve garden-refill behavior and data.
 * Only one role is presented in the editor at a time.
 */
export const DECOR_SURFACES = ["barrier", "grass", "ground"] as const;
export type DecorSurface = typeof DECOR_SURFACES[number];
export type DecorRole = DecorSurface | "water";
// Outdoor scenery adds footprint-based roles to the shared decor options.
export type WorldDecorSurface = DecorSurface | "fence" | "archway";
export type WorldDecorRole = WorldDecorSurface | "water";
type DecorRoleInput<S extends WorldDecorSurface = WorldDecorSurface> = {
  isWaterSource?: boolean | null; decorSurface?: S | null;
};

export function isDecorSurface(value: unknown): value is DecorSurface {
  return value === "barrier" || value === "grass" || value === "ground";
}
export function isWorldDecorSurface(value: unknown): value is WorldDecorSurface {
  return value === "fence" || value === "archway" || isDecorSurface(value);
}
export function decorRole(item: DecorRoleInput<DecorSurface>): DecorRole;
export function decorRole(item: DecorRoleInput): WorldDecorRole;
export function decorRole(item: DecorRoleInput): WorldDecorRole {
  return item.isWaterSource ? "water" : (isWorldDecorSurface(item.decorSurface) ? item.decorSurface : "barrier");
}
export function decorRoleUpdate(role: DecorRole): { isWaterSource: boolean; decorSurface: DecorSurface };
export function decorRoleUpdate(role: WorldDecorRole): { isWaterSource: boolean; decorSurface: WorldDecorSurface };
export function decorRoleUpdate(role: WorldDecorRole): { isWaterSource: boolean; decorSurface: WorldDecorSurface } {
  return { isWaterSource: role === "water", decorSurface: role === "water" ? "barrier" : role };
}
export function decorAllowsWalking(item: DecorRoleInput): boolean {
  const role = decorRole(item);
  return role === "grass" || role === "ground";
}

/** All decor roles except Ground use their existing depth behavior. */
export function decorDrawDepth(item: DecorRoleInput,
  originalDepth: number, groundDepth: number): number {
  return decorRole(item) === "ground" ? groundDepth : originalDepth;
}

/**
 * Collision is ONLY for visible barrier pixels: use the already-cached alpha
 * sampler for both regular and flipped artwork. Water remains non-traversable.
 * This image-space predicate is independent of the viewport/camera transforms
 * and can be used by the actor controller when a scene supports walking.
 */
export function decorBlocksImagePoint(
  item: DecorRoleInput,
  alphaHit: boolean,
): boolean {
  return !decorAllowsWalking(item) && alphaHit;
}

/**
 * Convert an actor's world-relative feet point into the decoration's square
 * artwork coordinates. Only a callback's opaque pixel can obstruct movement;
 * transparent padding and internal transparent holes remain traversable.
 * The callback can reuse parkImageHitAt's low-resolution cached alpha mask.
 */
export function decorBlocksWorldPoint(
  item: { xPct: number; yPct: number; size: number; isWaterSource?: boolean | null; decorSurface?: DecorSurface | null },
  point: { xPct: number; yPct: number },
  world: { width: number; height: number; scale: number },
  isOpaqueAt: (x: number, y: number) => boolean,
): boolean {
  if (decorAllowsWalking(item) || !Number.isFinite(item.size) || item.size <= 0 ||
      !Number.isFinite(world.width) || !Number.isFinite(world.height) || !Number.isFinite(world.scale) ||
      world.width <= 0 || world.height <= 0 || world.scale <= 0) return false;
  const drawnSize = item.size * world.scale;
  const x = 0.5 + (point.xPct - item.xPct) * world.width / drawnSize;
  const y = 0.5 + (point.yPct - item.yPct) * world.height / drawnSize;
  if (x < 0 || x > 1 || y < 0 || y > 1) return false;
  return decorBlocksImagePoint(item, isOpaqueAt(x, y));
}
