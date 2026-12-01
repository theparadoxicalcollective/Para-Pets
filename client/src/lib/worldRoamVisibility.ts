import type { RoamArea, RoamPayload } from "@shared/sceneRoam";

export type WorldRoamWindow = { x: number; y: number; width: number; height: number; sceneWidth: number; sceneHeight: number };

/** Keep authored play areas, perched artwork and banked flight sprites
 * visible even outside their nominal rectangles. The caller supplies the
 * same overscan used by the moving camera, so no per-frame visibility work. */
export function worldRoamAreaNearby(area: RoamArea, catalog: Readonly<Record<string, Pick<RoamPayload["catalog"][string], "aspect"> | undefined>>, window: WorldRoamWindow) {
  const width = area.width * window.sceneWidth, height = area.height * window.sceneHeight;
  let margin = 0;
  for (const creature of area.creatures) {
    const asset = catalog[creature.kind + ":" + creature.assetId];
    if (!asset) continue;
    const aspect = Number.isFinite(asset.aspect) && asset.aspect > 0 ? asset.aspect : 1;
    const spriteWidth = width * creature.size / 100;
    // A full sprite diagonal covers rotations and perches on the boundary.
    // Large birds also have a minimum travel distance even when oversized.
    margin = Math.max(margin, Math.hypot(spriteWidth, spriteWidth / aspect) + .4 * Math.max(width, height));
  }
  const x = area.x * window.sceneWidth, y = area.y * window.sceneHeight;
  return x - margin <= window.x + window.width && x + width + margin >= window.x &&
    y - margin <= window.y + window.height && y + height + margin >= window.y;
}
