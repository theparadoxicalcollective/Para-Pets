import { parseArtworkJoint, validJointGraph, type ArtworkJoint } from "./artworkJoints";
import { ANIMATED_PLANT_ROOT, parsePlantPlacement, parsePlantLayers, plantId, type AnimatedPlant, type PlantLayer, type PlantPlacement } from "./animatedPlants";

export const ANIMATED_INSECT_ROOT = "/api/admin/animated-insects";
export const ANIMATED_BIRD_ROOT = "/api/admin/animated-birds";
/** Ordinary insects are wingless. Historical insects remain flying even if
 * only some of their original six parts have been uploaded. */
export const INSECT_PARTS = ["leftWing","rightWing","body","head","leftAntenna","rightAntenna"] as const;
export const GROUND_INSECT_FRONT_PARTS = ["body","head","leftAntenna","rightAntenna"] as const;
export const GROUND_INSECT_SIDE_PARTS = ["body","head","backAntenna","frontAntenna"] as const;
export const FLYING_INSECT_FRONT_PARTS = ["leftAntenna","rightAntenna","head","body","leftWing","rightWing"] as const;
export const FLYING_INSECT_SIDE_PARTS = ["backAntenna","backWing","head","frontAntenna","body","frontWing"] as const;
export const ALL_INSECT_PARTS = [...FLYING_INSECT_FRONT_PARTS,...FLYING_INSECT_SIDE_PARTS] as const;
export type InsectPart = typeof ALL_INSECT_PARTS[number];
export type InsectVariant = "ground" | "flying";
export type InsectView = "front" | "side";
export const INSECT_PART_LABELS: Record<InsectPart,string> = {
  head:"Head",body:"Body",leftAntenna:"Left Antenna",rightAntenna:"Right Antenna",
  leftWing:"Left Wing",rightWing:"Right Wing",backAntenna:"Back Antenna",
  frontAntenna:"Front Antenna",backWing:"Back Wing",frontWing:"Front Wing",
};
export const isInsectPart=(value:unknown):value is InsectPart=>ALL_INSECT_PARTS.some(part=>part===value);
export const insectPartView=(part:InsectPart):InsectView=>
  part==="backAntenna"||part==="backWing"||part==="frontAntenna"||part==="frontWing"?"side":"front";
export const insectLayerView=(layer:{part?:string;view?:InsectView}):InsectView=>layer.view??(
  layer.part==="backAntenna"||layer.part==="backWing"||layer.part==="frontAntenna"||layer.part==="frontWing"?"side":"front"
);
export const insectVariant=(insect:{variant?:InsectVariant;layers:readonly {part?:string}[]}):InsectVariant=>
  insect.variant??"flying"; // Before variants existed, every insect could upload wings.
export const insectPartOptions=(variant:InsectVariant,view:InsectView)=>
  variant==="flying"?(view==="front"?FLYING_INSECT_FRONT_PARTS:FLYING_INSECT_SIDE_PARTS):
    (view==="front"?GROUND_INSECT_FRONT_PARTS:GROUND_INSECT_SIDE_PARTS);
export const hasInsectSideArtwork=(layers:readonly {part?:string;view?:InsectView}[],variant:InsectVariant="ground")=>{
  const side=layers.filter(layer=>insectLayerView(layer)==="side");
  const has=(part:string)=>side.some(layer=>layer.part===part);
  return has("head")&&has("body")&&(
    variant==="flying" ? has("backWing")&&has("frontWing") : has("backAntenna")&&has("frontAntenna")
  );
};
export type InsectAttachment=ArtworkJoint & {part:InsectPart;view?:InsectView;pivotX:number;pivotY:number};
export type InsectLayer=PlantLayer & InsectAttachment;
/** Each bird retains its original still image and two independently authored
 * pose sets. Legacy front uploads remain readable as-is. */
export const BIRD_FRONT_PARTS = ["tail","leftWingUp","rightWingUp","body","leftWingDown","rightWingDown","head","openEyes"] as const;
export const BIRD_SIDE_PARTS = ["tail","backWingUp","backWingDown","body","frontWingUp","frontWingDown","head","openEyes"] as const;
export const BIRD_LEGACY_PARTS = ["leftWing","rightWing","eye","closedEyes"] as const;
export const BIRD_PARTS = [...BIRD_FRONT_PARTS,...BIRD_SIDE_PARTS,...BIRD_LEGACY_PARTS] as const;
export type BirdView = "front" | "side";
export type BirdPart = typeof BIRD_PARTS[number];
export const BIRD_PART_LABELS: Record<BirdPart,string> = {
  tail:"Tail",body:"Body",head:"Head",leftWingUp:"Left Wing Open (Flight)",rightWingUp:"Right Wing Open (Flight)",
  leftWingDown:"Left Wing Down (Perched)",rightWingDown:"Right Wing Down (Perched)",openEyes:"Open Eyes",closedEyes:"Closed Eyes (Legacy)",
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
/** The existing front Up IDs are open flight artwork behind the chest;
 * Down IDs are folded perch artwork in front. Keep stored IDs unchanged. */
export function birdLayerDepth(view:BirdView,part:string):number {
  if(part.startsWith("backWing"))return 0;
  if(part==="tail")return 1;
  if(view==="front"&&(part==="leftWingUp"||part==="rightWingUp"))return 2;
  if(part==="body")return 3;
  if(part.includes("Wing"))return 4;
  if(part==="head")return 5;
  return 6;
}
/** Front flight is a continuous flap of open artwork, never an alternation
 * with the folded perch frame. Side flight retains its own two-frame stroke.
 * Single/legacy wings remain usable while artwork is being uploaded. */
export function birdWingMotion(view:BirdView,part:string,has:(part:string)=>boolean):string {
  const pose=part.match(/^(.*Wing)(Up|Down)$/);
  if(!pose)return part==="leftWing"||part==="rightWing"?"bird-legacy-wing":"";
  const paired=has(pose[1]+(pose[2]==="Up"?"Down":"Up"));
  if(view==="front")return (pose[2]==="Up"?"bird-front-open":"bird-front-folded")+(paired?"":"-only");
  return paired?(pose[2]==="Up"?"bird-pose-up":"bird-pose-down"):"bird-legacy-wing";
}
/** A folded front wing alone is not flight artwork. Old undivided wings
 * can still flap until a dedicated open frame is uploaded. */
export const hasBirdFrontFlightArtwork=(layers:readonly {part?:string;view?:BirdView}[])=>{
  const front=birdDisplayParts(layers,"front");
  return front.some(layer=>layer.part==="head")&&front.some(layer=>layer.part==="body")&&
    front.some(layer=>["leftWingUp","rightWingUp","leftWing","rightWing"].includes(layer.part??""));
};
/** Modern birds blink by revealing the closed eyes painted into the head.
 * Legacy paired layers continue to blink exactly as originally authored. */
export const birdHasBlinkFrame = (part: string, has: (part: string) => boolean) =>
  (part === "openEyes" || part === "eye") ? has("head") || has("closedEyes") :
    part === "closedEyes" && (has("openEyes") || has("eye"));
export const birdDisplayParts=<T extends {part?:string;view?:BirdView}>(layers:readonly T[],view:BirdView):T[]=>layers.filter(layer=>birdLayerView(layer)===view);
/** Retired eye overlays remain readable for saved legacy birds, but never
 * appear as editable/uploadable parts in the modern bird editor. */
export const birdEditorLayers=<T extends {part?:string;view?:BirdView}>(layers:readonly T[],view:BirdView):T[]=>
  layers.filter(layer=>birdLayerView(layer)===view && layer.part!=="closedEyes");
export function mergeBirdEditorLayers<T extends {part?:string;view?:BirdView}>(existing:readonly T[],view:BirdView,edited:readonly T[]):T[] {
  let next=0;
  const merged=existing.flatMap(layer=>birdLayerView(layer)===view&&layer.part!=="closedEyes"
    ? (next<edited.length?[edited[next++]]:[]) : [layer]);
  return [...merged,...edited.slice(next)];
}

export const hasBirdFlightArtwork=(layers:readonly {part?:string;view?:BirdView}[])=>{
  const side=birdDisplayParts(layers,"side");
  return side.some(layer=>layer.part==="head")&&side.some(layer=>layer.part==="body")&&
    side.some(layer=>layer.part==="backWingUp"||layer.part==="backWingDown"||layer.part==="frontWingUp"||layer.part==="frontWingDown");
};
export type SceneryLayer = PlantLayer & ArtworkJoint & {part?:InsectPart|BirdPart;view?:BirdView;pivotX?:number;pivotY?:number};
export type AnimatedScenery = Omit<AnimatedPlant,"layers"> & {layers:SceneryLayer[];variant?:InsectVariant};
export type SceneryKind = "plant" | "insect" | "bird";
export const sceneryRoot=(kind:SceneryKind)=>kind==="bird"?ANIMATED_BIRD_ROOT:kind==="insect"?ANIMATED_INSECT_ROOT:ANIMATED_PLANT_ROOT;
export const sceneryArtworkUrl=(kind:SceneryKind,id:string,layer="still")=>`${sceneryRoot(kind)}/${id}/artwork/${layer}`;
const fraction=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=1;
export function parseInsectPlacement(value:unknown): (PlantPlacement & ArtworkJoint & {part:InsectPart;view?:InsectView;pivotX:number;pivotY:number})|null {
  const placement=parsePlantPlacement(value);
  if(!placement||!value||typeof value!=="object")return null;
  const {part,pivotX,pivotY,view}=value as Record<string,unknown>;
  const joint=parseArtworkJoint(value as Record<string,unknown>);if(!joint)return null;
  if(!isInsectPart(part)||!fraction(pivotX)||!fraction(pivotY))return null;
  if(view!==undefined&&view!=="front"&&view!=="side")return null;
  if(view!==undefined&&insectPartView(part)!==view&&part!=="head"&&part!=="body")return null;
  if(view==="side"&&!FLYING_INSECT_SIDE_PARTS.some(p=>p===part)&&!GROUND_INSECT_SIDE_PARTS.some(p=>p===part))return null;
  if(view==="front"&&!FLYING_INSECT_FRONT_PARTS.some(p=>p===part))return null;
  return {...placement,...joint,part,pivotX,pivotY,...(view===undefined?{}:{view})};
}
export function parseInsectLayers(value:unknown,variant?:InsectVariant):InsectLayer[]|null {
  if(!Array.isArray(value)||value.length>FLYING_INSECT_FRONT_PARTS.length+FLYING_INSECT_SIDE_PARTS.length)return null;
  const result:InsectLayer[]=[],ids=new Set<string>(),parts=new Set<string>();
  const resolvedVariant=variant??insectVariant({layers:value});
  for(const layer of value){
    const placement=parseInsectPlacement(layer);
    if(!placement||!plantId(layer.id)||ids.has(layer.id))return null;
    const view=insectLayerView(placement);
    const permitted=insectPartOptions(resolvedVariant,view);
    if(!permitted.some(p=>p===placement.part)||parts.has(view+":"+placement.part))return null;
    result.push({id:layer.id,...placement});ids.add(layer.id);parts.add(view+":"+placement.part);
  }
  return validJointGraph(result)&&result.every(layer=>!layer.jointParentId||!result.some(p=>p.id===layer.jointParentId&&insectLayerView(p)!==insectLayerView(layer)))?result:null;
}
export function parseSceneryLayers(kind:SceneryKind,value:unknown,insectKind?:InsectVariant):SceneryLayer[]|null {
  if(kind==="plant")return parsePlantLayers(value);
  if(kind==="bird")return parseBirdLayers(value);
  return parseInsectLayers(value,insectKind);
}
/** Defaults for cropped artwork. Full-frame artwork uses central joints.
 * The author can adjust these normalized local pivots in the still guide. */
export function initialInsectAttachment(part:InsectPart,placement:PlantPlacement,view:InsectView=insectPartView(part)):InsectAttachment {
  const full=placement.width>=.99&&placement.height>=.99;
  return {part,...(view==="side"?{view}:{}),pivotX:full?.5:part==="leftWing"?1:part==="rightWing"?0:.5,
    pivotY:part.endsWith("Antenna")?(full?.25:1):.5};
}

export function parseBirdPlacement(value:unknown): (PlantPlacement & ArtworkJoint & {part:BirdPart;view:BirdView;pivotX:number;pivotY:number})|null {
  const placement=parsePlantPlacement(value);
  if(!placement||!value||typeof value!=="object")return null;
  const {part,pivotX,pivotY,view}=value as Record<string,unknown>;
  const joint=parseArtworkJoint(value as Record<string,unknown>);if(!joint)return null;
  if(!isBirdPart(part)||!fraction(pivotX)||!fraction(pivotY))return null;
  const resolvedView=view??birdPartView(part);
  if(resolvedView!=="front"&&resolvedView!=="side")return null;
  if(resolvedView==="side"&&!BIRD_SIDE_PARTS.some(p=>p===part))return null;
  if(resolvedView==="front"&&!BIRD_FRONT_PARTS.some(p=>p===part)&&!BIRD_LEGACY_PARTS.some(p=>p===part))return null;
  return {...placement,...joint,part,view:resolvedView,pivotX,pivotY};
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
  return validJointGraph(result)&&result.every(layer=>!layer.jointParentId||!result.some(p=>p.id===layer.jointParentId&&birdLayerView(p)!==birdLayerView(layer)))?result:null;
}
export function initialBirdAttachment(part:BirdPart,placement:PlantPlacement,view:BirdView=birdPartView(part)){
  const full=placement.width>=.99&&placement.height>=.99;
  const left=part==="leftWing"||part==="leftWingUp"||part==="leftWingDown";
  const right=part==="rightWing"||part==="rightWingUp"||part==="rightWingDown";
  return {part,view,pivotX:full?.5:left?1:right?0:.5,pivotY:part==="tail"?(full?.75:0):.5};
}
