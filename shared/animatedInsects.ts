import { ANIMATED_PLANT_ROOT, parsePlantPlacement, parsePlantLayers, plantId, type AnimatedPlant, type PlantLayer, type PlantPlacement } from "./animatedPlants";

export const ANIMATED_INSECT_ROOT = "/api/admin/animated-insects";
export const INSECT_PARTS = ["leftWing", "rightWing", "body", "head", "leftAntenna", "rightAntenna"] as const;
export type InsectPart = typeof INSECT_PARTS[number];
export const INSECT_PART_LABELS: Record<InsectPart,string> = {
  head:"Head", body:"Body", leftAntenna:"Left Antenna", rightAntenna:"Right Antenna", leftWing:"Left Wing", rightWing:"Right Wing",
};
export type InsectAttachment = {part:InsectPart;pivotX:number;pivotY:number};
export type InsectLayer = PlantLayer & InsectAttachment;
export type SceneryLayer = PlantLayer & Partial<InsectAttachment>;
export type AnimatedScenery = Omit<AnimatedPlant,"layers"> & {layers:SceneryLayer[]};
export type SceneryKind = "plant" | "insect";
export const sceneryRoot=(kind:SceneryKind)=>kind==="insect"?ANIMATED_INSECT_ROOT:ANIMATED_PLANT_ROOT;
export const sceneryArtworkUrl=(kind:SceneryKind,id:string,layer="still")=>`${sceneryRoot(kind)}/${id}/artwork/${layer}`;
export const isInsectPart=(value:unknown):value is InsectPart=>INSECT_PARTS.some(p=>p===value);
const fraction=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=1;
export function parseInsectPlacement(value:unknown): (PlantPlacement & InsectAttachment)|null {
  const placement=parsePlantPlacement(value);
  if(!placement||!value||typeof value!=="object")return null;
  const {part,pivotX,pivotY}=value as Record<string,unknown>;
  if(!isInsectPart(part)||!fraction(pivotX)||!fraction(pivotY))return null;
  return {...placement,part,pivotX,pivotY};
}
export function parseSceneryLayers(kind:SceneryKind,value:unknown):SceneryLayer[]|null {
  if(kind==="plant")return parsePlantLayers(value);
  if(!Array.isArray(value)||value.length>INSECT_PARTS.length)return null;
  const result:InsectLayer[]=[],ids=new Set<string>(),parts=new Set<InsectPart>();
  for(const layer of value){
    const placement=parseInsectPlacement(layer);
    if(!placement||!plantId(layer.id)||ids.has(layer.id)||parts.has(placement.part))return null;
    result.push({id:layer.id,...placement});ids.add(layer.id);parts.add(placement.part);
  }
  return result;
}
/** Defaults for cropped artwork. Full-frame artwork uses central joints.
 * The author can adjust these normalized local pivots in the still guide. */
export function initialInsectAttachment(part:InsectPart,placement:PlantPlacement):InsectAttachment {
  const full=placement.width>=.99&&placement.height>=.99;
  return {part,pivotX:full?.5:part==="leftWing"?1:part==="rightWing"?0:.5,
    pivotY:part.endsWith("Antenna")?(full?.25:1):.5};
}
