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
/** A side pose may intentionally have just one visible wing. Never switch
 * to a partially uploaded head/body view when a usable pose exists. */
export function roamInsectFlightViews(asset: Pick<AnimatedScenery, "layers" | "variant">): {
  airborne: InsectView; returnAirborne: InsectView; firstLanding: InsectView; secondLanding: InsectView;
} {
  const parts = (view: InsectView) => new Set(asset.layers.filter(layer => insectLayerView(layer) === view).map(layer => layer.part));
  const front = parts("front"), side = parts("side");
  const frontBody = front.has("head") && front.has("body");
  const sideBody = side.has("head") && side.has("body");
  const frontFlight = frontBody && (front.has("leftWing") || front.has("rightWing"));
  const sideFlight = sideBody && (side.has("backWing") || side.has("frontWing"));
  const airborne = sideFlight ? "side" : frontFlight ? "front" : frontBody ? "front" : sideBody ? "side" : roamArtworkView("insect", asset);
  return {
    airborne,
    returnAirborne: frontFlight && sideFlight ? "front" : airborne,
    firstLanding: sideBody ? "side" : airborne,
    secondLanding: frontBody ? "front" : airborne,
  };
}

/** Stable per-creature variation. Renders, camera movement and scene saves
 * must not reset or synchronize the flight. No simulation timer is needed. */
export function roamInsectFlightMotion(id: string, speed: number) {
  let seed = 2166136261;
  for (const char of id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const axis = () => (next() < .5 ? -1 : 1) * (.72 + next() * .28);
  const x = axis(), y = axis();
  const duration = (20 + next() * 4) / speed;
  return {
    x, y, duration, phase: next() * duration,
    bank: (next() < .5 ? -1 : 1) * (9 + next() * 7),
    wingDuration: .42 + next() * .10,
    bend: -.38 + next() * .50, returnBend: -.16 + next() * .56,
  };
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
