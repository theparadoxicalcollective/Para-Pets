import type { ParkDirtPathType, ParkStonePathType, ParkGrassPathType, ParkLandPathType } from "@shared/petParkTerrainDetails";

type LandAppearance = { base: string; textureUrl: string };
// Native world units match the original 2:1 ground perspective. Each material
// is a seamless opaque repeat shared by saved terrain and the brush swatch.
export const PARK_LAND_TEXTURE_SIZE = { width: 384, height: 256 } as const;
export const PARK_DIRT_APPEARANCE: Record<ParkDirtPathType, LandAppearance> = {
  dirt_path: { base: "#624832", textureUrl: "/park-path-earth.webp" },
  dirt_path_sand: { base: "#ad895e", textureUrl: "/park-path-sand.webp" },
  dirt_path_clay: { base: "#91583d", textureUrl: "/park-path-clay.webp" },
  dirt_path_dark: { base: "#43362d", textureUrl: "/park-path-dark-earth.webp" },
};
export const PARK_STONE_APPEARANCE: Record<ParkStonePathType, LandAppearance> = {
  stone_path: { base: "#747671", textureUrl: "/park-path-river-stone.webp" },
  stone_path_cobble: { base: "#777565", textureUrl: "/park-path-cobble.webp" },
  stone_path_sandstone: { base: "#a18a65", textureUrl: "/park-path-sandstone.webp" },
  stone_path_slate: { base: "#4c575d", textureUrl: "/park-path-slate.webp" },
};
export const PARK_GRASS_APPEARANCE: Record<ParkGrassPathType, LandAppearance> = {
  grass_path_meadow: { base: "#4d7337", textureUrl: "/park-path-meadow.webp" },
  grass_path_moss: { base: "#375333", textureUrl: "/park-path-moss.webp" },
  grass_path_pebbles: { base: "#496634", textureUrl: "/park-path-grassy-pebbles.webp" },
};
export const PARK_LAND_APPEARANCE: Record<ParkLandPathType, LandAppearance> = {
  ...PARK_DIRT_APPEARANCE, ...PARK_STONE_APPEARANCE, ...PARK_GRASS_APPEARANCE,
};

const images = new Map<ParkLandPathType, HTMLImageElement>();
/** Load only the painted materials, once each per session; no per-tile image
 * request, canvas animation, or expensive procedural shading on camera moves. */
export function parkLandPathImage(type: ParkLandPathType): HTMLImageElement {
  let image = images.get(type);
  if (!image) {
    image = new Image();
    image.src = PARK_LAND_APPEARANCE[type].textureUrl;
    images.set(type, image);
  }
  return image;
}
