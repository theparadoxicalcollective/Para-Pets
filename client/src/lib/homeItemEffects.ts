import type { HomeDecorHabitat, HomeDecorLamp } from "@shared/homeDecorHabitat";
import { WORLD_INTERIOR_LAMP_FALLOFF, worldInteriorLampRadius } from "./worldInteriorLighting";
import {
  getHouseInteriorPointDarkness,
  type HomeCatalogEffect,
  type HomeSceneItemType,
  type HouseInteriorEffect,
} from "@shared/housing";

export interface HomeEffectPlacement {
  id: string;
  xPct: number;
  yPct: number;
  size: number;
  flipped?: boolean;
  effectEnabled?: boolean;
  item: {
    type: HomeSceneItemType;
    homeEffect?: HomeCatalogEffect | null;
    imageUrl?: string | null;
    homeTapImageUrl?: string | null;
    homeEffectX?: number;
    homeEffectY?: number;
    homeEffectSize?: number;
    homeHabitat?: HomeDecorHabitat;
  };
}

export function isTapEffectHomeItem(item: HomeEffectPlacement): boolean {
  return item.item.homeEffect === "lamp_light"
    || (item.item.type === "object" && item.item.homeEffect === "tap");
}

export function isLampLightHomeItem(item: HomeEffectPlacement): boolean {
  return item.item.homeEffect === "lamp_light";
}

export function getHomeItemDisplayImage(item: HomeEffectPlacement, enabled = item.effectEnabled === true): string | null {
  if (
    item.item.type === "object"
    && item.item.homeEffect === "tap"
    && enabled
    && item.item.homeTapImageUrl
  ) {
    return item.item.homeTapImageUrl;
  }
  return item.item.imageUrl ?? null;
}

export function isSleepEffectHomeItem(item: HomeEffectPlacement): boolean {
  return item.item.type === "decor" && item.item.homeEffect === "sleep";
}

function buildAttachedEffect(
  item: HomeEffectPlacement,
  type: "lamp_light" | "sleep",
  sceneHeight: number,
  imageWidth: number,
  idPrefix: string,
  lamp?: HomeDecorLamp,
  lampIndex?: number,
): HouseInteriorEffect {
  const safeHeight = Math.max(1, sceneHeight);
  const safeWidth = Math.max(1, imageWidth);
  const localX = lamp?.x ?? (Number.isFinite(item.item.homeEffectX) ? Number(item.item.homeEffectX) : 0.5);
  const localY = lamp?.y ?? (Number.isFinite(item.item.homeEffectY) ? Number(item.item.homeEffectY) : 0.5);
  const localSize = lamp?.size ?? (Number.isFinite(item.item.homeEffectSize) ? Number(item.item.homeEffectSize) : 40);
  const horizontalDirection = (item as HomeEffectPlacement & { flipped?: boolean }).flipped ? -1 : 1;
  const xOffsetPx = (localX - 0.5) * item.size * horizontalDirection;
  const yOffsetPx = (localY - 0.5) * item.size;
  const effectSizePx = item.size * Math.max(0.1, Math.min(2.2, localSize / 100));

  return {
    id: `${idPrefix}:${item.id}${lampIndex === undefined ? "" : ":" + lampIndex}`,
    type,
    x: Math.max(0, Math.min(1, item.xPct + xOffsetPx / safeWidth)),
    y: Math.max(0, Math.min(1, item.yPct + yOffsetPx / safeHeight)),
    size: Math.max(4, Math.min(40, (effectSizePx / safeHeight) * 100)),
  };
}

export function buildHomeLampItemEffects(
  items: readonly HomeEffectPlacement[],
  sceneHeight: number,
  enabledForItem: (item: HomeEffectPlacement) => boolean = item => item.effectEnabled === true,
  imageWidth = sceneHeight,
): HouseInteriorEffect[] {
  return items
    .filter(item => isLampLightHomeItem(item) && enabledForItem(item))
    .flatMap(item => [
      buildAttachedEffect(item, "lamp_light", sceneHeight, imageWidth, "home-item-lamp"),
      ...(item.item.homeHabitat?.extraLamps ?? []).map((lamp, index) =>
        buildAttachedEffect(item, "lamp_light", sceneHeight, imageWidth, "home-item-lamp", lamp, index)),
    ]);
}

export function broadenHomeAttachedLampIllumination(
  effects: readonly HouseInteriorEffect[],
): HouseInteriorEffect[] {
  return effects.map(effect => {
    if (effect.type !== "lamp_light") return effect;

    const visibleSize = Math.max(4, effect.size);
    // Larger Admin-authored Lamp Lights should light a larger surrounding area,
    // not just draw a larger glow. The multiplier grows mildly with the saved
    // visual size, while this runtime-only footprint stays capped for mobile.
    const sizeScale = 1.18 + Math.min(0.20, visibleSize / 140);
    return {
      ...effect,
      size: Math.min(46, visibleSize * sizeScale),
    };
  });
}

export function buildHomeSleepDecorEffects(
  items: readonly HomeEffectPlacement[],
  sceneHeight: number,
  imageWidth = sceneHeight,
): HouseInteriorEffect[] {
  return items
    .filter(isSleepEffectHomeItem)
    .map(item => buildAttachedEffect(item, "sleep", sceneHeight, imageWidth, "home-decor-sleep"));
}


// Attached lamp sources use the same fully revealing, softly feathered
// night mask as world-room lamps. Keep ordinary authored home lights intact.
export function isHomeAttachedLamp(effect: HouseInteriorEffect): boolean {
  return effect.type === "lamp_light" && effect.id.startsWith("home-item-lamp:");
}

export function homePointDarkness(
  darkness: number, effects: readonly HouseInteriorEffect[], offEffectIds: ReadonlySet<string>,
  x: number, y: number, imageAspect: number, sunlightStrength = 1,
): number {
  let remaining = getHouseInteriorPointDarkness(darkness,
    effects.filter(effect => !isHomeAttachedLamp(effect)), offEffectIds, x, y, imageAspect, sunlightStrength);
  if (!Number.isFinite(imageAspect) || imageAspect <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return remaining;
  for (const effect of effects) {
    if (!isHomeAttachedLamp(effect) || offEffectIds.has(effect.id)) continue;
    const radius = worldInteriorLampRadius(effect, 1000) / 1000;
    const percent = 100 * Math.hypot((x - effect.x) * imageAspect, y - effect.y) / radius;
    if (percent >= 100) continue;
    for (let index = 1; index < WORLD_INTERIOR_LAMP_FALLOFF.length; index++) {
      const [end, endReveal] = WORLD_INTERIOR_LAMP_FALLOFF[index];
      if (percent > end) continue;
      const [start, startReveal] = WORLD_INTERIOR_LAMP_FALLOFF[index - 1];
      const reveal = startReveal + (endReveal - startReveal) * (percent - start) / (end - start);
      remaining *= 1 - reveal;
      break;
    }
  }
  return remaining;
}
