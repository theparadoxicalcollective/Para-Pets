import { sceneRootWorldId } from "@shared/worlds/worldAttractions";
import type { ParkWaterPathType } from "@shared/petParkTerrainDetails";
import { WORLD_IDS } from "@shared/worlds/worldRegistry";

/** Keep the approved teal texture unchanged. Themed variants are recolored
 * offline, so live camera movement never runs a filter or per-stamp effect. */
export const PARK_WATER_BASE = "#074653";
export const PARK_WATER_TEXTURE_URL = "/park-water-surface.webp";
export type ParkWaterStyle = "teal" | "haunted" | "volcanic" | "blue" | "emerald" | "violet";
export const PARK_WATER_APPEARANCE: Record<ParkWaterStyle, { base: string; shadow: string; textureUrl: string; nightTextureUrl: string }> = {
  teal: { base: PARK_WATER_BASE, shadow: "rgba(5,33,38,.46)", textureUrl: PARK_WATER_TEXTURE_URL, nightTextureUrl: "/park-water-teal-night.webp" },
  blue: { base: "#164c77", shadow: "rgba(9,34,62,.46)", textureUrl: "/park-water-blue.webp", nightTextureUrl: "/park-water-blue-night.webp" },
  emerald: { base: "#185642", shadow: "rgba(8,39,26,.46)", textureUrl: "/park-water-emerald.webp", nightTextureUrl: "/park-water-emerald-night.webp" },
  violet: { base: "#54376e", shadow: "rgba(40,19,53,.46)", textureUrl: "/park-water-violet.webp", nightTextureUrl: "/park-water-violet-night.webp" },
  haunted: { base: "#292b50", shadow: "rgba(16,19,43,.46)", textureUrl: "/park-water-haunted.webp", nightTextureUrl: "/park-water-haunted-night.webp" },
  volcanic: { base: "#641c1d", shadow: "rgba(44,12,17,.46)", textureUrl: "/park-water-volcanic.webp", nightTextureUrl: "/park-water-volcanic-night.webp" },
};

/** World identity determines water color independently of the selected ground. */
export function worldWaterStyle(worldId: string): ParkWaterStyle {
  const parentWorldId = sceneRootWorldId(worldId);
  if (parentWorldId === WORLD_IDS.hauntedWoods) return "haunted";
  if (parentWorldId === WORLD_IDS.volcanic) return "volcanic";
  return "teal";
}

const textures = new Map<string, HTMLImageElement>();
/** Load once on demand per theme; no extra image request per stamp or raster. */
export function parkWaterImage(style: ParkWaterStyle = "teal", night = false): HTMLImageElement {
  const url = night ? PARK_WATER_APPEARANCE[style].nightTextureUrl : PARK_WATER_APPEARANCE[style].textureUrl;
  let texture = textures.get(url);
  if (!texture) {
    texture = new Image();
    texture.src = url;
    textures.set(url, texture);
  }
  return texture;
}

/** Explicit brush colors override the legacy scene-specific default. */
export function parkWaterStyleForType(type: ParkWaterPathType, sceneStyle: ParkWaterStyle): ParkWaterStyle {
  switch (type) {
    case "water_path_blue": return "blue";
    case "water_path_emerald": return "emerald";
    case "water_path_violet": return "violet";
    default: return sceneStyle;
  }
}
