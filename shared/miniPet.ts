import { z } from "zod";

export const MINI_PET_PART_TYPES = [
  "body", "tail", "left_wing", "right_wing", "head", "left_ear", "right_ear", "eyes", "closed_eyes", "closed_mouth", "open_mouth", "head_accessory",
  "left_accessory_front", "right_accessory_front", "left_accessory_back", "right_accessory_back",
] as const;
export type MiniPetPartType = typeof MINI_PET_PART_TYPES[number];

/** Back-to-front paint order shared by the authoring canvas and every Mini Pet
 * display. Only move the legacy tail/head-accessory relationships when a new
 * layer requires it; existing pets keep their established appearance. */
export function miniPetLayerOrder(partTypes: readonly MiniPetPartType[]): readonly MiniPetPartType[] {
  const hasBack = partTypes.includes("left_accessory_back") || partTypes.includes("right_accessory_back");
  const hasFront = partTypes.includes("left_accessory_front") || partTypes.includes("right_accessory_front");
  return [
    ...(hasBack
      ? ["left_wing", "right_wing", "left_accessory_back", "right_accessory_back", "tail"] as const
      : ["tail", "left_wing", "right_wing", "left_accessory_back", "right_accessory_back"] as const),
    "body", "left_ear", "right_ear", "head",
    ...(hasFront
      ? ["head_accessory", "left_accessory_front", "right_accessory_front", "eyes", "closed_eyes", "closed_mouth", "open_mouth"] as const
      : ["left_accessory_front", "right_accessory_front", "eyes", "closed_eyes", "closed_mouth", "open_mouth", "head_accessory"] as const),
  ];
}

export const MINI_PET_ANIMATIONS = ["breath", "float"] as const;
export type MiniPetAnimation = typeof MINI_PET_ANIMATIONS[number];

/** A scenery-only reference to existing catalog artwork, never player inventory. */
export type SceneMiniPet = {
  shopItemId: string;
  name: string;
  imageUrl: string | null;
  animationStyle: MiniPetAnimation;
  parts: Array<{ id: string; partType: MiniPetPartType; imageUrl: string }>;
};
export function isMiniPetAnimation(value: unknown): value is MiniPetAnimation {
  return value === "breath" || value === "float";
}
export function sceneIdleAnimation(value: unknown, fallback: MiniPetAnimation = "breath"): MiniPetAnimation {
  return isMiniPetAnimation(value) ? value : fallback;
}

export const miniPetCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  imageData: z.string().min(1),
  price: z.coerce.number().int().min(0).max(100000000),
  rarity: z.coerce.number().int().min(1).max(5),
  atkBoost: z.coerce.number().int().min(0).max(100000).default(0),
  healthBoost: z.coerce.number().int().min(0).max(100000).default(0),
  defBoost: z.coerce.number().int().min(0).max(100000).default(0),
  animationStyle: z.enum(MINI_PET_ANIMATIONS),
});

export const miniPetUpdateSchema = miniPetCreateSchema.extend({
  imageData: z.string().min(1).optional(),
});

export const miniPetPartSchema = z.object({
  partType: z.enum(MINI_PET_PART_TYPES),
  imageData: z.string().min(1),
});
