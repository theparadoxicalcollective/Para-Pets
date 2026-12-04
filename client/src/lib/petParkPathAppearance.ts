import type { ParkDirtPathType, ParkStonePathType } from "@shared/petParkTerrainDetails";

/** World-space grain palettes: no extra images or ongoing animation for paths. */
export const PARK_DIRT_APPEARANCE: Record<ParkDirtPathType, { base: string; light: string; dark: string; spacing: number }> = {
  dirt_path: { base: "#624832", light: "rgba(171,132,88,.18)", dark: "rgba(37,27,21,.20)", spacing: 29 },
  dirt_path_sand: { base: "#ad895e", light: "rgba(245,213,154,.33)", dark: "rgba(94,60,34,.25)", spacing: 21 },
  dirt_path_clay: { base: "#91583d", light: "rgba(220,151,100,.26)", dark: "rgba(67,32,28,.28)", spacing: 27 },
  dirt_path_dark: { base: "#43362d", light: "rgba(157,125,84,.26)", dark: "rgba(20,16,16,.35)", spacing: 29 },
};
export const PARK_STONE_APPEARANCE: Record<ParkStonePathType, { base: string; light: string; dark: string; grout: string; spacing: number; rounded?: boolean }> = {
  stone_path: { base: "#747671", light: "rgba(204,203,186,.20)", dark: "rgba(36,47,50,.21)", grout: "rgba(40,50,48,.24)", spacing: 34 },
  stone_path_cobble: { base: "#777565", light: "rgba(231,221,187,.48)", dark: "rgba(44,47,40,.39)", grout: "rgba(48,43,35,.48)", spacing: 23, rounded: true },
  stone_path_sandstone: { base: "#a18a65", light: "rgba(249,222,166,.36)", dark: "rgba(90,65,40,.34)", grout: "rgba(90,65,40,.42)", spacing: 40 },
  stone_path_slate: { base: "#4c575d", light: "rgba(166,194,205,.31)", dark: "rgba(24,36,47,.45)", grout: "rgba(20,30,41,.51)", spacing: 34 },
};
