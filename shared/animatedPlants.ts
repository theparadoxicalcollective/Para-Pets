/** Admin-authored scenery assets, independent of inventory, combat and pets. */
export const ANIMATED_PLANT_ROOT = "/api/admin/animated-plants";
export const ANIMATED_PLANT_LIMIT = 80;
export const ANIMATED_PLANT_LAYER_LIMIT = 16;
export const plantId = (value:unknown):value is string =>
  typeof value==="string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
export const plantName = (value:unknown):value is string => typeof value==="string" && value.trim().length>0 && value.trim().length<=80;
export type PlantPlacement = {x:number;y:number;width:number;height:number};
export type PlantLayer = PlantPlacement & {id:string};
export type AnimatedPlant = {id:string;name:string;aspect:number;revision:number;layers:PlantLayer[]};
const between=(value:unknown,min:number,max:number):value is number=>typeof value==="number"&&Number.isFinite(value)&&value>=min&&value<=max;
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
export const plantArtworkUrl=(id:string,layer="still")=>`${ANIMATED_PLANT_ROOT}/${id}/artwork/${layer}`;
export function parsePlantPlacement(value:unknown):PlantPlacement|null {
  if(!record(value)||!between(value.x,0,1)||!between(value.y,0,1)||!between(value.width,.01,2)||!between(value.height,.01,2))return null;
  return {x:value.x,y:value.y,width:value.width,height:value.height};
}
export function parsePlantLayers(value:unknown):PlantLayer[]|null {
  if(!Array.isArray(value)||value.length>ANIMATED_PLANT_LAYER_LIMIT)return null;
  const result:PlantLayer[]=[],seen=new Set<string>();
  for(const layer of value){
    const placement=parsePlantPlacement(layer);
    if(!placement||!record(layer)||!plantId(layer.id)||seen.has(layer.id))return null;
    result.push({id:layer.id,...placement});seen.add(layer.id);
  }
  return result;
}
/** A full-frame transparent upload fits exactly; cropped components retain
 * aspect and can then be dragged/scaled against the still image guide. */
export function initialPlantPlacement(plantAspect:number,layerAspect:number):PlantPlacement {
  const relative=layerAspect/plantAspect;
  return {x:.5,y:.5,width:Math.min(1,relative),height:Math.min(1,1/relative)};
}
