import { z } from "zod";
import { mouthFrameVisible } from "./faceFrames";

/** Existing enemy-parts coordinates are on a 400 × 400 authoring canvas,
 * independent of viewport, zoom, and the eventual placement size. */
export const ENEMY_ARTWORK_SIZE = 400;
export const ENEMY_PART_LIMIT = 24;
export const ENEMY_PART_TYPES = [
  "body", "head", "eyes", "closed_mouth", "open_mouth", "left_ear", "right_ear", "tail",
  "left_wing", "right_wing", "left_arm", "right_arm", "left_leg", "right_leg",
  "head_accessory", "left_accessory_front", "right_accessory_front",
  "left_accessory_back", "right_accessory_back", "other",
] as const;

/** Catalog-level artwork orientation; historical enemies default to right.
 * Keep this separate from combat styles so a visual edit never changes stats. */
export const enemyFacingSchema=z.enum(["left","right"]);
export type EnemyFacing=z.infer<typeof enemyFacingSchema>;
export const ENEMY_FACING_PREFIX="enemy-artwork-facing:";
export const enemyFacingKey=(id:string)=>ENEMY_FACING_PREFIX+id;
export const DEFAULT_ENEMY_FACING:EnemyFacing="right";
export function readEnemyFacing(raw:unknown):EnemyFacing|undefined {
  const parsed=enemyFacingSchema.safeParse(raw);return parsed.success?parsed.data:undefined;
}
export function enemyFacingScale(naturalFacing:EnemyFacing,travelFacing:EnemyFacing){return naturalFacing===travelFacing?1:-1;}

export type EnemyArtworkPart = {
  id: string; partType: string; imageUrl: string;
  posX: number; posY: number; width: number; height: number; zIndex: number;
};

const geometry = {
  posX: z.number().int().min(-400).max(400),
  posY: z.number().int().min(-400).max(400),
  width: z.number().int().min(1).max(800),
  height: z.number().int().min(1).max(800),
  zIndex: z.number().int().min(-100).max(100),
};
const partFields = z.object({
  partType: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_ -]+$/),
  imageData: z.string().regex(/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/).max(16_000_000),
  ...geometry,
});
export const enemyPartCreateSchema = partFields.partial({posX:true,posY:true,width:true,height:true,zIndex:true}).strict()
  .refine(part => part.partType.toLowerCase().replace(/[ -]+/g, "_") !== "closed_eyes",
    { path: ["partType"], message: "Closed eyes belong on the head artwork." });
export const enemyPartUpdateSchema = partFields.partial().strict().refine(value => Object.keys(value).length > 0);

export function orderedEnemyArtworkParts<T extends EnemyArtworkPart>(parts: readonly T[]): T[] {
  return parts.filter(part => !!part.imageUrl && Object.entries(geometry).every(([key, schema]) =>
    schema.safeParse(part[key as keyof T]).success))
    .sort((a,b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id)).slice(0, ENEMY_PART_LIMIT);
}

export function enemyArtworkUrl(enemyId: string) { return `/api/enemy-artwork/${encodeURIComponent(enemyId)}`; }
export function enemyPartArtworkUrl(enemyId: string, partId: string) { return `${enemyArtworkUrl(enemyId)}/parts/${encodeURIComponent(partId)}`; }

export function enemyPartRect(part: EnemyArtworkPart) {
  const size=ENEMY_ARTWORK_SIZE;
  return { left: `${part.posX/size*100}%`, top: `${part.posY/size*100}%`,
    width: `${part.width/size*100}%`, height: `${part.height/size*100}%` };
}

/** Legacy closed eyes and optional open mouths are alternate frames, not
 * part of the neutral composite artwork. */
export function enemyPartIsAlternate(part: EnemyArtworkPart, parts: readonly EnemyArtworkPart[]) {
  return (part.partType === "closed_eyes" && parts.some(p=>p.partType==="eyes")) ||
    !mouthFrameVisible(part.partType, new Set(parts.map(p => p.partType)));
}

/** Image elements use object-contain inside authored part rectangles. Map the
 * visible hip or shoulder to that letterboxed rectangle, preserving full-frame and
 * cropped uploads. No layout reads or image scans during a walking frame. */
export function enemyLimbPivot(part: EnemyArtworkPart, bounds?: {left:number;top:number;width:number;height:number}|null, imageAspect?:number) {
  const arm = part.partType.endsWith("_arm");
  const xAnchor = arm ? part.partType.startsWith("left_") ? .75 : .25 : .5;
  const yAnchor = arm ? .12 : 0;
  if(!bounds || !imageAspect || !Number.isFinite(imageAspect) || imageAspect<=0)return `${xAnchor*100}% ${yAnchor*100}%`;
  const rectAspect=part.width/part.height;
  const w=Math.min(1,imageAspect/rectAspect), h=Math.min(1,rectAspect/imageAspect);
  const x=(1-w)/2+(bounds.left+bounds.width*xAnchor)*w;
  const y=(1-h)/2+(bounds.top+bounds.height*yAnchor)*h;
  return `${x*100}% ${y*100}%`;
}
