import { isHouseInteriorLightEffectType, isHouseInteriorEffectType, type HouseInteriorEffect } from "@shared/housing";
import type { WorldSceneInteriorItem } from "@shared/worlds/worldSceneContent";

/** World artwork uses a width-based size; Pet Park's room light mask uses
 * percentages of room height. Convert once for both authoring and playback. */
export function worldInteriorLights(items: WorldSceneInteriorItem[], width: number, height: number): HouseInteriorEffect[] {
  return items.filter(item => item.kind === "effect" &&
    (item.effectType === "colored_light" ||
      (isHouseInteriorEffectType(item.effectType) && isHouseInteriorLightEffectType(item.effectType))))
    .map(item => ({
      id: item.id,
      type: (item.effectType === "colored_light" ? "lamp_light" : item.effectType) as HouseInteriorEffect["type"],
      x: item.xPct, y: item.yPct, size: item.size * width / Math.max(1, height) / 8.5,
    }));
}

/** World-room lamps and campfires fully clear the nearby darkness, then
 * feather out. The same profile is used for the authored night-art lift;
 * existing Pet Home, Pet Park and outdoor lighting retain their own profiles. */
export const WORLD_INTERIOR_LAMP_FALLOFF = [
  [0, 1], [18, 1], [32, .95], [52, .70],
  [72, .35], [88, .10], [100, 0],
] as const;

export function isWorldInteriorRoomLight(effect: HouseInteriorEffect): boolean {
  return effect.type === "lamp_light" || effect.type === "fire";
}

export function worldInteriorLampRadius(effect: HouseInteriorEffect, sceneHeight: number): number {
  return Math.max(12, effect.size / 100 * sceneHeight * (effect.type === "fire" ? 3.75 : 3.5));
}

/** A single light field for one copy of the loaded night artwork. The
 * gradients use exactly the same room-image coordinates and falloff as the
 * dimming mask. Alpha union caps overlapping lights at one fully lit copy. */
export function worldInteriorNightLightMask(effects: readonly HouseInteriorEffect[], width: number, height: number): string | null {
  if (!(width > 0 && height > 0)) return null;
  const lamps = effects.filter(isWorldInteriorRoomLight);
  if (!lamps.length) return null;
  return lamps.map(effect => {
    const radius = worldInteriorLampRadius(effect, height);
    const stops = WORLD_INTERIOR_LAMP_FALLOFF.map(([offset, reveal]) =>
      `rgba(0,0,0,${reveal}) ${offset}%`).join(", ");
    return `radial-gradient(circle ${radius}px at ${effect.x * 100}% ${effect.y * 100}%, ${stops})`;
  }).join(", ");
}

/** Multiplicative, neutral illumination of the ACTUAL night art, not a
 * white/yellow wash or a daylight-image swap. */
export const WORLD_INTERIOR_NIGHT_BRIGHTNESS = 1.8;
