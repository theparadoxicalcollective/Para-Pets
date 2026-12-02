import type { ParkDecorEffect } from "@shared/petParkDecorEffects";

/** Rest interactions use saved park-world coordinates, not the device viewport. */
export interface ParkSleepArea {
  id?: string;
  kind: "decor" | "sleep_spot" | "effect" | "terrain" | "mini_pet";
  effectType?: string | null;
  xPct: number;
  yPct: number;
  size: number;
  flipped?: boolean;
  imageUrl?: string | null;
  decorEffects?: readonly ParkDecorEffect[];
  attachedDecorId?: string;
}

/** Return the authored spot footprint rather than inventing a second pet-size setting.
 * When spots overlap the closest spot wins; render size never exceeds the normal pet.
 */
export function parkSleepSpotAtPosition(
  position: { x: number; y: number },
  items: readonly ParkSleepArea[],
  world: { width: number; height: number },
): ParkSleepArea | null {
  if (!(world.width > 0 && world.height > 0) ||
      !Number.isFinite(world.width) || !Number.isFinite(world.height)) return null;
  let closest: ParkSleepArea | null = null;
  let distance = Infinity;
  const consider = (area: ParkSleepArea) => {
    if (!Number.isFinite(area.size) || area.size <= 0) return;
    const dx = (position.x - area.xPct) * world.width;
    const dy = (position.y - area.yPct) * world.height;
    const half = area.size / 2;
    if (Math.abs(dx) > half || Math.abs(dy) > half) return;
    const nextDistance = dx * dx + dy * dy;
    if (nextDistance < distance) {
      closest = area;
      distance = nextDistance;
    }
  };
  for (const item of items) {
    if (item.kind === "sleep_spot" || (item.kind === "effect" && item.effectType === "sleep")) {
      consider(item);
    } else if (item.kind === "decor" && item.imageUrl !== null && Number.isFinite(item.size) && item.size > 0) {
      // PetParkDecorEffects places its square inside the decoration's square
      // artwork wrapper, which mirrors horizontally with the parent. Keep the
      // true center even near the world edge; clipping does not move the zone.
      for (const effect of item.decorEffects ?? []) {
        if (effect.type !== "sleep") continue;
        consider({
          kind: "sleep_spot",
          attachedDecorId: item.id,
          xPct: item.xPct + (item.flipped ? 0.5 - effect.x : effect.x - 0.5) * item.size / world.width,
          yPct: item.yPct + (effect.y - 0.5) * item.size / world.height,
          size: effect.size / 100 * item.size,
        });
      }
    }
  }
  return closest;
}

export function parkPetSizeOnSleepSpot(
  position: { x: number; y: number },
  items: readonly ParkSleepArea[],
  world: { width: number; height: number },
  normalSize = 200,
): number {
  const spot = parkSleepSpotAtPosition(position, items, world);
  return spot ? Math.min(normalSize, spot.size) : normalSize;
}

export function isParkSleepPosition(
  position: { x: number; y: number },
  items: readonly ParkSleepArea[],
  world: { width: number; height: number },
): boolean {
  return parkSleepSpotAtPosition(position, items, world) !== null;
}

/** Modest indoor-only presentation shrink (less than the 20% outdoor reduction).
 * Apply AFTER sleep-spot sizing to scale resting and ordinary room pets alike.
 * The same function must be used by scene rendering and drag collision bounds.
 */
export const PARK_INDOOR_SCENE_PET_RATIO = 0.9;
export function parkIndoorScenePetSize(size: number): number {
  return size * PARK_INDOOR_SCENE_PET_RATIO;
}

/** Interior sleep squares are authored as a percentage of the room height.
 * Use the visible artwork's dimensions, not the phone viewport, for both
 * interaction and pet size. All other indoor pets retain the 225-unit base.
 */
/** Use the same room-image footprint for the sleep pose and size reduction. */
export function parkIndoorSleepSpotAtPosition(
  position: { x: number; y: number },
  effects: readonly { type: string; x: number; y: number; size: number }[],
  artwork: { width: number; height: number },
): number | null {
  if (!(artwork.width > 0 && artwork.height > 0)) return null;
  let nearest = Infinity;
  let spotSize: number | null = null;
  for (const effect of effects) {
    if (effect.type !== "sleep" || !Number.isFinite(effect.size) || effect.size <= 0) continue;
    const area = artwork.height * effect.size / 100;
    const dx = (position.x - effect.x) * artwork.width;
    const dy = (position.y - effect.y) * artwork.height;
    if (Math.abs(dx) > area / 2 || Math.abs(dy) > area / 2) continue;
    const distance = dx * dx + dy * dy;
    if (distance < nearest) {
      nearest = distance;
      spotSize = area;
    }
  }
  return spotSize;
}

export function isParkIndoorSleepPosition(
  position: { x: number; y: number },
  effects: readonly { type: string; x: number; y: number; size: number }[],
  artwork: { width: number; height: number },
): boolean {
  return parkIndoorSleepSpotAtPosition(position, effects, artwork) !== null;
}

export function parkIndoorPetSizeOnSleepSpot(
  position: { x: number; y: number },
  effects: readonly { type: string; x: number; y: number; size: number }[],
  artwork: { width: number; height: number },
  normalSize = 225,
): number {
  const spotSize = parkIndoorSleepSpotAtPosition(position, effects, artwork);
  return spotSize === null ? normalSize : Math.min(normalSize, spotSize);
}
