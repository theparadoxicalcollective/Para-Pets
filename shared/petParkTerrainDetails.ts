/** Editable ground-level materials, stored as the existing terrain item type. */
const DIRT_OPTIONS = [
  { type: "dirt_path", label: "Dirt Path", description: "Warm forest earth", size: 150 },
  { type: "dirt_path_sand", label: "Sandy Path", description: "Pale golden sand", size: 150 },
  { type: "dirt_path_clay", label: "Clay Path", description: "Rust-red packed earth", size: 150 },
  { type: "dirt_path_dark", label: "Dark Earth", description: "Deep woodland soil", size: 150 },
] as const;
const STONE_OPTIONS = [
  { type: "stone_path", label: "Stone Path", description: "Weathered stone slabs", size: 150 },
  { type: "stone_path_cobble", label: "Cobblestone", description: "Small rounded river stones", size: 150 },
  { type: "stone_path_sandstone", label: "Sandstone", description: "Warm sandy flagstones", size: 150 },
  { type: "stone_path_slate", label: "Dark Slate", description: "Cool dark mineral stone", size: 150 },
] as const;
const WATER_OPTIONS = [
  { type: "water_path", label: "Water", description: "Water colored to match the scene", size: 150 },
  { type: "water_path_blue", label: "Crystal Blue Water", description: "Clear sapphire-blue water", size: 150 },
  { type: "water_path_emerald", label: "Emerald Water", description: "Lush green water", size: 150 },
  { type: "water_path_violet", label: "Mystic Violet Water", description: "Magical lavender water", size: 150 },
] as const;
export const PARK_TERRAIN_DETAIL_OPTIONS = [
  ...DIRT_OPTIONS, ...STONE_OPTIONS, ...WATER_OPTIONS,
  { type: "garden_plot", label: "Garden Plot", description: "Snap a garden diamond into the same isometric grid", size: 150 },
] as const;

export type ParkPaintableTerrainType = typeof PARK_TERRAIN_DETAIL_OPTIONS[number]["type"];
export type ParkDirtPathType = typeof DIRT_OPTIONS[number]["type"];
export type ParkStonePathType = typeof STONE_OPTIONS[number]["type"];
export type ParkWaterPathType = typeof WATER_OPTIONS[number]["type"];
export type ParkConnectedPathType = ParkDirtPathType | ParkStonePathType | ParkWaterPathType;
export type ParkTerrainDetailType = ParkPaintableTerrainType | "stone_patch" | "wildflowers" | "wild_grass";
export const PARK_WATER_PATH_TYPES = WATER_OPTIONS.map(option => option.type);
export function isParkDirtPath(type?: string | null): type is ParkDirtPathType {
  return DIRT_OPTIONS.some(option => option.type === type);
}
export function isParkStonePath(type?: string | null): type is ParkStonePathType {
  return STONE_OPTIONS.some(option => option.type === type);
}
export function isParkWaterPath(type?: string | null): type is ParkWaterPathType {
  return WATER_OPTIONS.some(option => option.type === type);
}
/** All connected ground materials share the existing dirt path cell size/grid. */
export function isParkConnectedPath(type?: string | null): type is ParkConnectedPathType {
  return isParkDirtPath(type) || isParkStonePath(type) || isParkWaterPath(type);
}
export function parkTerrainHeightRatio(type?: string | null): number {
  return isParkConnectedPath(type) || type === "garden_plot" ? 0.5 : 0.54;
}
export function isPaintableParkTerrainDetail(value: unknown): value is ParkPaintableTerrainType {
  return typeof value === "string" && PARK_TERRAIN_DETAIL_OPTIONS.some(option => option.type === value);
}
// Legacy decorations remain readable/removable until the admin clears saved terrain.
export function isParkTerrainDetail(value: unknown): value is ParkTerrainDetailType {
  return isPaintableParkTerrainDetail(value) || value === "stone_patch" || value === "wildflowers" || value === "wild_grass";
}
