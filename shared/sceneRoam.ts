import { birdDisplayParts, hasBirdFlightArtwork, hasInsectSideArtwork, insectLayerView, insectVariant, type AnimatedScenery, type BirdView, type InsectView } from "./animatedInsects";
import { plantId } from "./animatedPlants";
export const ROAM_MIN_AREA_FRACTION=.005;
export const ROAM_AREA_LIMIT=12;
export const ROAM_CREATURE_LIMIT=36;
export type RoamKind="bird"|"insect";
export type RoamScope="tranquil"|"world"|"park"|"home-bundle"|"decor-world"|"decor-park"|"decor-home"|"decor-tranquil";
export type RoamPoint={x:number;y:number};
/** Perch coordinates are local to the flight area. Older bird records are
 * still valid and default to its center. Perch-only stays at that point. */
export type RoamCreature={id:string;kind:RoamKind;assetId:string;size:number;speed:number;perch?:RoamPoint;perchOnly?:boolean};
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
export const birdPerch=(creature: Pick<RoamCreature,"perch">):RoamPoint=>creature.perch??{x:.5,y:.5};
const clamp01=(value:number)=>Math.max(0,Math.min(1,value));
/** Convert a scene-relative tap into the selected area's coordinates. */
export function birdPerchInArea(area:Pick<RoamArea,"x"|"y"|"width"|"height">,point:RoamPoint):RoamPoint{
  return {x:clamp01((point.x-area.x)/area.width),y:clamp01((point.y-area.y)/area.height)};
}
export function birdPerchOnScene(area:Pick<RoamArea,"x"|"y"|"width"|"height">,creature:Pick<RoamCreature,"perch">):RoamPoint{
  const perch=birdPerch(creature);
  return {x:area.x+area.width*perch.x,y:area.y+area.height*perch.y};
}
/** A bird can be placed directly without making a rectangle first. Give
 * it a small nearby flight area, with extra room above the tapped perch. */
export function defaultBirdRoamBounds(point:RoamPoint,decor:boolean):Pick<RoamArea,"x"|"y"|"width"|"height">{
  const width=decor ? .65 : .24, height=decor ? .65 : .28;
  return {x:Math.max(0,Math.min(1-width,point.x-width/2)),
    y:Math.max(0,Math.min(1-height,point.y-height*.72)),width,height};
}

/** Resizing a flight area should not move a bird off its physical perch.
 * Reject bounds that leave any of its saved resting points outside. */
export function resizeRoamAreaPreservingPerches(area:RoamArea,bounds:Pick<RoamArea,"x"|"y"|"width"|"height">):RoamArea|null{
  const perches=area.creatures.map(creature=>creature.kind==="bird"?birdPerchOnScene(area,creature):null);
  if(perches.some(p=>p&&(p.x<bounds.x-1e-8||p.x>bounds.x+bounds.width+1e-8||p.y<bounds.y-1e-8||p.y>bounds.y+bounds.height+1e-8)))return null;
  return {...area,...bounds,creatures:area.creatures.map((creature,i)=>perches[i]?{...creature,perch:birdPerchInArea(bounds,perches[i]!)}:creature)};
}

export function roamBirdViews(asset:Pick<AnimatedScenery,"layers">):{
  perched:BirdView;outbound:BirdView;returning:BirdView;frontLayered:boolean;
}{
  const front=birdDisplayParts(asset.layers,"front");
  const frontLayered=front.some(l=>l.part==="head")&&front.some(l=>l.part==="body");
  const frontFlight=frontLayered&&front.some(l=>l.part?.includes("Wing"));
  const sideFlight=hasBirdFlightArtwork(asset.layers);
  const outbound=sideFlight?"side":"front";
  return {perched:"front",outbound,returning:sideFlight&&!frontFlight?"side":"front",frontLayered};
}

/** No negative start phase: every bird first arrives quietly at its perch.
 * Vary the length, route and wing beats independently by creature ID. */
export function roamBirdMotion(id:string,speed:number){
  let seed=2166136261;
  for(const char of id)seed=Math.imul(seed^char.charCodeAt(0),16777619)>>>0;
  const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const way=next()<.5?1:-1;
  const a=.13+next()*.15,b=.72+next()*.15;
  return {
    duration:(32+next()*10)/speed,
    delay:next()*2,
    outboundX:way>0?b:a,
    turnX:way>0?a:b,
    outboundY:.12+next()*.18,
    turnY:.28+next()*.21,
    returnX:.35+next()*.3,
    returnY:.38+next()*.20,
    wingDuration:.55+next()*.19,
    tailDuration:4.1+next()*1.4,
    bank:way*(3+next()*5),
  };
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
      if(c.perch!==undefined&&(c.kind!=="bird"||!c.perch||typeof c.perch!=="object"||!finite(c.perch.x,0,1)||!finite(c.perch.y,0,1)))return null;
      if(c.perchOnly!==undefined&&(c.kind!=="bird"||typeof c.perchOnly!=="boolean"))return null;
      creatureIds.add(c.id);total++;if(total>ROAM_CREATURE_LIMIT)return null;
      creatures.push({id:c.id,kind:c.kind,assetId:c.assetId,size:c.size,speed:c.speed,
        ...(c.perch!==undefined?{perch:{x:c.perch.x,y:c.perch.y}}:{}),
        ...(c.perchOnly!==undefined?{perchOnly:c.perchOnly}:{})});
    }
    ids.add(a.id);result.push({id:a.id,x:a.x,y:a.y,width:a.width,height:a.height,creatures});
  }
  return result;
}
