import { birdDisplayParts, hasBirdFlightArtwork, hasInsectSideArtwork, insectLayerView, insectVariant, type AnimatedScenery, type InsectView } from "./animatedInsects";
import { plantId } from "./animatedPlants";
export const ROAM_MIN_AREA_FRACTION=.005;
export const ROAM_AREA_LIMIT=12;
export const ROAM_CREATURE_LIMIT=36;
export type RoamKind="bird"|"insect";
export type RoamScope="tranquil"|"world"|"park"|"home-bundle"|"decor-world"|"decor-park"|"decor-home"|"decor-tranquil";
export type RoamCreature={id:string;kind:RoamKind;assetId:string;size:number;speed:number};
export type RoamArea={id:string;x:number;y:number;width:number;height:number;creatures:RoamCreature[]};
export type RoamScene={revision:number;areas:RoamArea[]};
export type RoamPayload=RoamScene & {catalog:Record<string,AnimatedScenery>};

/** Prefer a usable side view in motion. If only side layers have been
 * uploaded, use those while the catalog artwork is still being built. */
export function roamArtworkView(kind: RoamKind, asset: Pick<AnimatedScenery, "layers" | "variant">): "front" | "side" {
  const { layers } = asset;
  if (kind === "bird") {
    return hasBirdFlightArtwork(layers) || (layers.length > 0 && !birdDisplayParts(layers, "front").length) ? "side" : "front";
  }
  return hasInsectSideArtwork(layers, insectVariant(asset)) ||
    (layers.length > 0 && !layers.some(layer => insectLayerView(layer) === "front")) ? "side" : "front";
}
/** Fly with the complete front pose when available. Rest with the side
 * and front poses in turn without exposing partially uploaded artwork. */
export function roamInsectFlightViews(asset: Pick<AnimatedScenery, "layers" | "variant">): {
  airborne: InsectView; firstLanding: InsectView; secondLanding: InsectView;
} {
  const front = asset.layers.filter(layer => insectLayerView(layer) === "front");
  const frontReady = ["head", "body", "leftWing", "rightWing"].every(part => front.some(layer => layer.part === part));
  const sideReady = hasInsectSideArtwork(asset.layers, "flying");
  const airborne = frontReady ? "front" : roamArtworkView("insect", asset);
  const firstLanding = sideReady || airborne === "side" ? "side" : "front";
  const secondLanding = frontReady || airborne === "front" ? "front" : firstLanding;
  return { airborne, firstLanding, secondLanding };
}
export const EMPTY_ROAM_SCENE:RoamScene={revision:0,areas:[]};
const finite=(n:unknown,min:number,max:number):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
export const roamScope=(s:unknown):s is RoamScope=>s==="tranquil"||s==="world"||s==="park"||s==="home-bundle"||s==="decor-world"||s==="decor-park"||s==="decor-home"||s==="decor-tranquil";
export const roamScopeId=(id:unknown):id is string=>typeof id==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(id);
export const roamKey=(scope:RoamScope,id:string)=>"scene-roam:"+scope+":"+id;
export function parseRoamAreas(value:unknown):RoamArea[]|null{
  if(!Array.isArray(value)||value.length>ROAM_AREA_LIMIT)return null;
  const ids=new Set<string>(),creatureIds=new Set<string>();let total=0;
  const result:RoamArea[]=[];
  for(const a of value){
    if(!a||typeof a!=="object"||!plantId(a.id)||ids.has(a.id)||!finite(a.x,0,1)||!finite(a.y,0,1)||!finite(a.width,ROAM_MIN_AREA_FRACTION,1)||!finite(a.height,ROAM_MIN_AREA_FRACTION,1)||a.x+a.width>1.000001||a.y+a.height>1.000001||!Array.isArray(a.creatures))return null;
    const creatures:RoamCreature[]=[];
    for(const c of a.creatures){
      if(!c||typeof c!=="object"||!plantId(c.id)||creatureIds.has(c.id)||(c.kind!=="bird"&&c.kind!=="insect")||!plantId(c.assetId)||!finite(c.size,5,40)||!finite(c.speed,.3,3))return null;
      creatureIds.add(c.id);total++;if(total>ROAM_CREATURE_LIMIT)return null;
      creatures.push({id:c.id,kind:c.kind,assetId:c.assetId,size:c.size,speed:c.speed});
    }
    ids.add(a.id);result.push({id:a.id,x:a.x,y:a.y,width:a.width,height:a.height,creatures});
  }
  return result;
}
