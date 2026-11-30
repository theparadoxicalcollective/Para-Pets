import { ANIMATED_PLANT_ROOT, parsePlantPlacement, parsePlantLayers, plantId, type AnimatedPlant, type PlantLayer, type PlantPlacement } from "./animatedPlants";

export const ANIMATED_INSECT_ROOT = "/api/admin/animated-insects";
export const ANIMATED_BIRD_ROOT = "/api/admin/animated-birds";
export const INSECT_PARTS = ["leftWing", "rightWing", "body", "head", "leftAntenna", "rightAntenna"] as const;
export type InsectPart = typeof INSECT_PARTS[number];
export const INSECT_PART_LABELS: Record<InsectPart,string> = {
  head:"Head", body:"Body", leftAntenna:"Left Antenna", rightAntenna:"Right Antenna", leftWing:"Left Wing", rightWing:"Right Wing",
};
export type InsectAttachment = {part:InsectPart;pivotX:number;pivotY:number};
export type InsectLayer = PlantLayer & InsectAttachment;
/** Each bird retains its original still image and two independently authored
 * pose sets. Legacy front uploads remain readable as-is. */
export const BIRD_FRONT_PARTS = ["tail","body","leftWingUp","rightWingUp","leftWingDown","rightWingDown","head","openEyes","closedEyes"] as const;
export const BIRD_SIDE_PARTS = ["tail","backWingUp","backWingDown","body","frontWingUp","frontWingDown","head"] as const;
export const BIRD_LEGACY_PARTS = ["leftWing","rightWing","eye"] as const;
export const BIRD_PARTS = [...BIRD_FRONT_PARTS,...BIRD_SIDE_PARTS,...BIRD_LEGACY_PARTS] as const;
export type BirdView = "front" | "side";
export type BirdPart = typeof BIRD_PARTS[number];
export const BIRD_PART_LABELS: Record<BirdPart,string> = {
  tail:"Tail",body:"Body",head:"Head",leftWingUp:"Left Wing Up",rightWingUp:"Right Wing Up",
  leftWingDown:"Left Wing Down",rightWingDown:"Right Wing Down",openEyes:"Open Eyes",closedEyes:"Closed Eyes",
  backWingUp:"Back Wing Up",backWingDown:"Back Wing Down",frontWingUp:"Front Wing Up",frontWingDown:"Front Wing Down",
  leftWing:"Left Wing (Legacy)",rightWing:"Right Wing (Legacy)",eye:"Eyes (Legacy)",
};
export const isBirdPart=(value:unknown):value is BirdPart=>BIRD_PARTS.some(p=>p===value);
export const birdPartView=(part:BirdPart):BirdView=>(
  part==="backWingUp"||part==="backWingDown"||part==="frontWingUp"||part==="frontWingDown" ? "side":"front"
);
export const birdLayerView=(layer:{part?:string;view?:BirdView}):BirdView=>layer.view??(
  layer.part==="backWingUp"||layer.part==="backWingDown"||layer.part==="frontWingUp"||layer.part==="frontWingDown"?"side":"front"
);
export const birdPartOptions=(view:BirdView)=>view==="front"?BIRD_FRONT_PARTS:BIRD_SIDE_PARTS;
export const birdDisplayParts=(layers:readonly {part?:string;view?:BirdView}[],view:BirdView)=>layers.filter(layer=>birdLayerView(layer)===view);
export const hasBirdFlightArtwork=(layers:readonly {part?:string;view?:BirdView}[])=>{
  const side=birdDisplayParts(layers,"side");
  return side.some(layer=>layer.part==="head")&&side.some(layer=>layer.part==="body")&&
    side.some(layer=>layer.part==="backWingUp"||layer.part==="backWingDown"||layer.part==="frontWingUp"||layer.part==="frontWingDown");
};
export type SceneryLayer = PlantLayer & {part?:InsectPart|BirdPart;view?:BirdView;pivotX?:number;pivotY?:number};
export type AnimatedScenery = Omit<AnimatedPlant,"layers"> & {layers:SceneryLayer[]};
export type SceneryKind = "plant" | "insect" | "bird";
export const sceneryRoot=(kind:SceneryKind)=>kind==="bird"?ANIMATED_BIRD_ROOT:kind==="insect"?ANIMATED_INSECT_ROOT:ANIMATED_PLANT_ROOT;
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
  if(kind==="bird")return parseBirdLayers(value);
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

export function parseBirdPlacement(value:unknown): (PlantPlacement & {part:BirdPart;view:BirdView;pivotX:number;pivotY:number})|null {
  const placement=parsePlantPlacement(value);
  if(!placement||!value||typeof value!=="object")return null;
  const {part,pivotX,pivotY,view}=value as Record<string,unknown>;
  if(!isBirdPart(part)||!fraction(pivotX)||!fraction(pivotY))return null;
  const resolvedView=view??birdPartView(part);
  if(resolvedView!=="front"&&resolvedView!=="side")return null;
  if(resolvedView==="side"&&!BIRD_SIDE_PARTS.some(p=>p===part))return null;
  if(resolvedView==="front"&&!BIRD_FRONT_PARTS.some(p=>p===part)&&!BIRD_LEGACY_PARTS.some(p=>p===part))return null;
  return {...placement,part,view:resolvedView};
}
export function parseBirdLayers(value:unknown):SceneryLayer[]|null {
  if(!Array.isArray(value)||value.length>BIRD_FRONT_PARTS.length+BIRD_SIDE_PARTS.length+BIRD_LEGACY_PARTS.length)return null;
  const result:SceneryLayer[]=[],ids=new Set<string>(),parts=new Set<string>();
  for(const layer of value){
    const placement=parseBirdPlacement(layer);
    if(!placement||!plantId(layer.id)||ids.has(layer.id)||parts.has(placement.view+":"+placement.part))return null;
    // Preserve legacy layer shapes; newly created layers have an explicit view.
    result.push(layer.view===undefined ? {id:layer.id,...placement,view:undefined} : {id:layer.id,...placement});
    ids.add(layer.id);parts.add(placement.view+":"+placement.part);
  }
  return result;
}
export function initialBirdAttachment(part:BirdPart,placement:PlantPlacement,view:BirdView=birdPartView(part)){
  const full=placement.width>=.99&&placement.height>=.99;
  const left=part==="leftWing"||part==="leftWingUp"||part==="leftWingDown";
  const right=part==="rightWing"||part==="rightWingUp"||part==="rightWingDown";
  return {part,view,pivotX:full?.5:left?1:right?0:.5,pivotY:part==="tail"?(full?.75:0):.5};
}
