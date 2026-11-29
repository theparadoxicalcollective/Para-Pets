import { isHouseInteriorEffectType, type HouseInteriorEffect } from "@shared/housing";
import type { WorldSceneInteriorItem } from "@shared/worlds/worldSceneContent";

/** World artwork uses a width-based size; Pet Park's room light mask uses
 * percentages of room height. Convert once for both authoring and playback. */
export function worldInteriorLights(items: WorldSceneInteriorItem[], width: number, height: number): HouseInteriorEffect[] {
  return items.filter(item => item.kind === "effect" &&
    (isHouseInteriorEffectType(item.effectType) || item.effectType === "colored_light"))
    .map(item => ({
      id: item.id,
      type: (item.effectType === "colored_light" ? "lamp_light" : item.effectType) as HouseInteriorEffect["type"],
      x: item.xPct, y: item.yPct, size: item.size * width / Math.max(1, height) / 8.5,
    }));
}

/** Interior lamps reveal the original room artwork, not a colored wash.
 * A wider, fully clear center surrounds the orb, with a soft edge that
 * scales with the saved diameter. This profile is only for authored worlds:
 * existing Pet Home, Pet Park and outdoor lighting keeps its own falloff. */
export const WORLD_INTERIOR_LAMP_FALLOFF = [
  [0, 1], [18, 1], [32, .95], [52, .70],
  [72, .35], [88, .10], [100, 0],
] as const;

export function worldInteriorLampRadius(effect: HouseInteriorEffect, sceneHeight: number): number {
  return Math.max(12, effect.size / 100 * sceneHeight * 3.5);
}
