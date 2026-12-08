import { isHeadGroupPart, basePetPartType } from "./petLayer";
import { z } from "zod";

export const HEAD_TYPES = ["head", "h2_head", "h3_head"] as const;
export type HeadType = typeof HEAD_TYPES[number];
type Part = { id: string; partType: string; posY: number };

/** Prefixes are authored ownership, not image overlap (1000px PNGs often overlap completely).
 * Keep the neck attached to the body; move all head artwork, including hidden face frames.
 * Legacy duplicate head slots are ambiguous and must be repaired individually. */
export function getHeadAlignmentParts<T extends Part>(parts: readonly T[], head: HeadType): T[] {
  if (parts.filter(p => p.partType === head).length !== 1) return [];
  const prefix = head.slice(0, -4);
  return parts.filter(p => {
    const base = basePetPartType(p.partType);
    return p.partType === prefix + base && (isHeadGroupPart(p.partType) ||
      ["back_hair", "head_wing_left", "head_wing_right"].includes(base));
  });
}

export const headAlignmentSchema = z.object({
  form: z.enum(["base", "evolution"]),
  view: z.enum(["front", "back"]),
  head: z.enum(HEAD_TYPES),
  offsetY: z.number().int().min(-500).max(500).refine(n => n !== 0),
  expected: z.array(z.object({ id: z.string(), posY: z.number().int() })).min(1).max(100),
});

export function matchesHeadAlignmentSnapshot(parts: readonly Part[], expected: readonly { id: string; posY: number }[]) {
  const byId = new Map(expected.map(p => [p.id, p.posY]));
  return parts.length === expected.length && byId.size === expected.length &&
    parts.every(p => byId.get(p.id) === p.posY);
}
