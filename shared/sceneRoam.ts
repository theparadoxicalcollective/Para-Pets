import { attractionRoamSceneId } from "./worlds/worldAttractions";
import { containsSwimAreaPoint, swimAreaCorners, validSwimCorners, type SwimCorners } from "./worlds/worldSwimAreas";
import { birdDisplayParts, hasBirdFlightArtwork, hasBirdFrontFlightArtwork, hasInsectSideArtwork, insectLayerView, insectVariant, type AnimatedScenery, type BirdView, type InsectView } from "./animatedInsects";
import { plantId } from "./animatedPlants";
export const ROAM_MIN_AREA_FRACTION=.005;
export const ROAM_AREA_LIMIT=12;
export const ROAM_CREATURE_LIMIT=36;
export const ROAM_DECOR_MARGIN=.3;
export const ROAM_MIN_CREATURE_SIZE=5;
export const ROAM_MAX_CREATURE_SIZE=100;
export type RoamKind="bird"|"insect";
export type RoamScope="tranquil"|"world"|"park"|"home-bundle"|"decor-world"|"decor-park"|"decor-home"|"decor-tranquil";
export type RoamPoint={x:number;y:number};
/** Perch coordinates are local to the flight area. Older bird records are
 * still valid and default to its center. Perch-only stays at that point. */
export type RoamCreature={id:string;kind:RoamKind;assetId:string;size:number;speed:number;perch?:RoamPoint;perchOnly?:boolean;start?:RoamPoint};
export type RoamArea={id:string;x:number;y:number;width:number;height:number;corners?:SwimCorners;contained?:boolean;creatures:RoamCreature[]};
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
/** Attached decor has a little airspace beyond its original artwork.
 * Full world/park/room scenes still use their original 0..1 coordinates. */
export const roamSceneExtent=(scope:RoamScope)=>scope.startsWith("decor-")?{min:-ROAM_DECOR_MARGIN,max:1+ROAM_DECOR_MARGIN}:{min:0,max:1};
const clamp01=(value:number)=>Math.max(0,Math.min(1,value));
/** Convert a scene-relative tap into the selected area's coordinates. */
export function birdPerchInArea(area:Pick<RoamArea,"x"|"y"|"width"|"height">,point:RoamPoint):RoamPoint{
  return {x:clamp01((point.x-area.x)/area.width),y:clamp01((point.y-area.y)/area.height)};
}
export function birdPerchOnScene(area:Pick<RoamArea,"x"|"y"|"width"|"height">,creature:Pick<RoamCreature,"perch">):RoamPoint{
  const perch=birdPerch(creature);
  return {x:area.x+area.width*perch.x,y:area.y+area.height*perch.y};
}
/** Convert from the original artwork coordinate system, not the padded
 * editor preview. A saved marker stays on the same physical perch. */
export function roamCreatureAnchor(area:RoamArea,creature:RoamCreature):RoamPoint {
  return birdPerchOnScene(area,{perch:creature.kind==="bird"?creature.perch:creature.start});
}
export function defaultBirdRoamBounds(point:RoamPoint,decor:boolean):Pick<RoamArea,"x"|"y"|"width"|"height">{
  const {min,max}=decor?roamSceneExtent("decor-world"):roamSceneExtent("world");
  const width=decor ? .65 : .24, height=decor ? .65 : .28;
  return {x:Math.max(min,Math.min(max-width,point.x-width/2)),
    y:Math.max(min,Math.min(max-height,point.y-height*.72)),width,height};
}
/** A shaped enclosure is always contained; older rectangular roam areas remain
 * compatible until the administrator enables containment or adjusts a corner. */
export const roamIsContained=(area:RoamArea)=>area.contained===true||area.corners!==undefined;
export const roamCorners=(area:RoamArea)=>swimAreaCorners(area,area);
export const containsRoamPoint=(area:RoamArea,point:RoamPoint)=>{
  const eps=1e-9;
  if(point.x<area.x-eps||point.x>area.x+area.width+eps||point.y<area.y-eps||point.y>area.y+area.height+eps)return false;
  return containsSwimAreaPoint(area,area,{x:Math.max(area.x,Math.min(area.x+area.width,point.x)),y:Math.max(area.y,Math.min(area.y+area.height,point.y))});
};
export function clampRoamPoint(area:RoamArea,point:RoamPoint):RoamPoint {
  if(containsRoamPoint(area,point))return point;
  const corners=roamCorners(area);
  let best=corners[0],distance=Infinity;
  for(let i=0;i<4;i++){
    const a=corners[i],b=corners[(i+1)%4],dx=b.x-a.x,dy=b.y-a.y;
    const t=clamp01(((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy));
    const q={x:a.x+t*dx,y:a.y+t*dy},d=(q.x-point.x)**2+(q.y-point.y)**2;
    if(d<distance){best=q;distance=d;}
  }
  // Nudge edge projections inward to avoid floating-point edge drift
  // when converting the scene point back into local coordinates.
  const center={x:corners.reduce((s,p)=>s+p.x,0)/4,y:corners.reduce((s,p)=>s+p.y,0)/4};
  return {x:best.x+(center.x-best.x)*1e-8,y:best.y+(center.y-best.y)*1e-8};
}
function preserveContainedAnchors(area:RoamArea,next:RoamArea):RoamArea {
  return {...next,creatures:area.creatures.map(c=>{
    if(c.kind==="insect"&&!c.start)return c;
    const anchor=birdPerchInArea(next,clampRoamPoint(next,roamCreatureAnchor(area,c)));
    return c.kind==="bird"?{...c,perch:anchor}:{...c,start:anchor};
  })};
}
export function reshapeRoamArea(area:RoamArea,index:number,point:RoamPoint,scope:RoamScope):RoamArea|null{
  if(!Number.isInteger(index)||index<0||index>3||!Number.isFinite(point.x)||!Number.isFinite(point.y))return null;
  const {min,max}=roamSceneExtent(scope);
  const c=roamCorners(area);
  c[index]={x:Math.max(min,Math.min(max,point.x)),y:Math.max(min,Math.min(max,point.y))};
  const x=Math.min(...c.map(p=>p.x)),y=Math.min(...c.map(p=>p.y));
  const width=Math.max(...c.map(p=>p.x))-x,height=Math.max(...c.map(p=>p.y))-y;
  if(width<ROAM_MIN_AREA_FRACTION||height<ROAM_MIN_AREA_FRACTION)return null;
  const corners=c.map(p=>({x:(p.x-x)/width,y:(p.y-y)/height})) as SwimCorners;
  if(!validSwimCorners(corners))return null;
  return preserveContainedAnchors(area,{...area,x,y,width,height,corners,contained:true});
}
/** Resizing preserves every explicit start/perch and legacy bird perch.
 * Legacy insects without an explicit start retain their usual roaming. */
export function resizeRoamAreaPreservingPerches(area:RoamArea,bounds:Pick<RoamArea,"x"|"y"|"width"|"height">):RoamArea|null{
  if(roamIsContained(area))return preserveContainedAnchors(area,{...area,...bounds});
  const anchors=area.creatures.map(c=>c.kind==="bird"||c.start?roamCreatureAnchor(area,c):null);
  if(anchors.some(p=>p&&(p.x<bounds.x-1e-8||p.x>bounds.x+bounds.width+1e-8||p.y<bounds.y-1e-8||p.y>bounds.y+bounds.height+1e-8)))return null;
  return {...area,...bounds,creatures:area.creatures.map((c,i)=>{
    if(!anchors[i])return c;
    const anchor=birdPerchInArea(bounds,anchors[i]!);
    return c.kind==="bird"?{...c,perch:anchor}:{...c,start:anchor};
  })};
}
/** Moving an anchor outside its current rectangle grows the rectangle just
 * enough to include the point, without displacing other authored anchors. */
export function moveRoamCreatureAnchor(area:RoamArea,id:string,point:RoamPoint,scope:RoamScope):RoamArea {
  const {min,max}=roamSceneExtent(scope);
  const x=Math.max(min,Math.min(max,point.x)),y=Math.max(min,Math.min(max,point.y));
  if(roamIsContained(area)){
    const anchor=birdPerchInArea(area,clampRoamPoint(area,{x,y}));
    return {...area,creatures:area.creatures.map(c=>c.id!==id?c:c.kind==="bird"?{...c,perch:anchor}:{...c,start:anchor})};
  }
  const left=Math.min(area.x,x),top=Math.min(area.y,y);
  const bounds={x:left,y:top,width:Math.max(area.x+area.width,x)-left,height:Math.max(area.y+area.height,y)-top};
  const adjusted=resizeRoamAreaPreservingPerches(area,bounds)??area;
  const anchor=birdPerchInArea(adjusted,{x,y});
  return {...adjusted,creatures:adjusted.creatures.map(c=>c.id!==id?c:c.kind==="bird"?{...c,perch:anchor}:{...c,start:anchor})};
}

export function roamBirdViews(asset:Pick<AnimatedScenery,"layers">):{
  perched:BirdView;outbound:BirdView;returning:BirdView;frontLayered:boolean;
}{
  const front=birdDisplayParts(asset.layers,"front");
  const frontLayered=front.some(l=>l.part==="head")&&front.some(l=>l.part==="body");
  const frontFlight=hasBirdFrontFlightArtwork(asset.layers);
  const sideFlight=hasBirdFlightArtwork(asset.layers);
  const outbound=sideFlight?"side":"front";
  return {perched:"front",outbound,returning:sideFlight&&!frontFlight?"side":"front",frontLayered};
}

/** No negative start phase: every bird first arrives quietly at its perch.
 * Vary the length, route and wing beats independently by creature ID. */
export function roamBirdMotion(id:string,speed:number,perchX=.5){
  let seed=2166136261;
  for(const char of id)seed=Math.imul(seed^char.charCodeAt(0),16777619)>>>0;
  const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const randomWay=next()<.5?1:-1;
  // Fly toward the half of the rectangle with room to travel. Even an
  // oversized sprite has its center on that half at the turning point.
  const way=perchX<.5?1:perchX>.5?-1:randomWay;
  const a=.035+next()*.075,b=.89+next()*.075;
  return {
    // Rest, stretch, nap and then take a longer flight; retain the saved speed.
    duration:(70+next()*18)/speed,
    delay:next()*2,
    direction:way,
    outboundX:way>0?b:a,
    outboundY:.035+next()*.115,
    turnY:.13+next()*.15,
    returnY:.27+next()*.16,
    wingDuration:1.15+next()*.30,
    tailDuration:6.5+next()*2,
    bank:way*(3+next()*5),
    // Side flight circles across the airspace, then makes a smaller
    // outward swoop before heading back to the original perch.
    loopNearX:way>0?a:b,
    loopFarX:.5+((way>0?b:a)-.5)*.72,
    loopLowY:.67+next()*.17,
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
    // Face the player on the first perch, then use the side pose on the
    // second. If a view has not been fully uploaded, reuse a complete one.
    firstLanding: frontBody ? "front" : sideBody ? "side" : airborne,
    secondLanding: sideBody ? "side" : frontBody ? "front" : airborne,
  };
}

/** Stable per-creature variation. Renders, camera movement and scene saves
 * must not reset or synchronize the flight. No simulation timer is needed. */
/** Always depart toward the opposite half of the area from an explicit
 * start. Older center/default starts keep their seeded random direction. */
export function roamInsectHeading(seedDirection: number, startX?: number): 1 | -1 {
  return startX !== undefined && startX < .5 ? 1 : startX !== undefined && startX > .5 ? -1 : seedDirection > 0 ? 1 : -1;
}
export function roamInsectFlightMotion(id: string, speed: number, startX?: number) {
  let seed = 2166136261;
  for (const char of id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const axis = () => (next() < .5 ? -1 : 1) * (.72 + next() * .28);
  const seededX = axis(), y = axis();
  const x = Math.abs(seededX) * roamInsectHeading(seededX, startX);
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
export const roamScopeId=(id:unknown):id is string=>typeof id==="string"&&(/^[a-zA-Z0-9_-]{1,80}$/.test(id)||!!attractionRoamSceneId(id));
export const roamKey=(scope:RoamScope,id:string)=>"scene-roam:"+scope+":"+id;
export function parseRoamAreas(value:unknown,scope:RoamScope="world"):RoamArea[]|null{
  const {min,max}=roamSceneExtent(scope),span=max-min;
  if(!Array.isArray(value)||value.length>ROAM_AREA_LIMIT)return null;
  const ids=new Set<string>(),creatureIds=new Set<string>();let total=0;
  const result:RoamArea[]=[];
  for(const a of value){
    if(!a||typeof a!=="object"||!plantId(a.id)||ids.has(a.id)||!finite(a.x,min,max)||!finite(a.y,min,max)||!finite(a.width,ROAM_MIN_AREA_FRACTION,span)||!finite(a.height,ROAM_MIN_AREA_FRACTION,span)||a.x+a.width>max+1e-6||a.y+a.height>max+1e-6||!Array.isArray(a.creatures))return null;
    if(a.corners!==undefined&&!validSwimCorners(a.corners)||a.contained!==undefined&&typeof a.contained!=="boolean")return null;
    const creatures:RoamCreature[]=[];
    for(const c of a.creatures){
      if(!c||typeof c!=="object"||!plantId(c.id)||creatureIds.has(c.id)||(c.kind!=="bird"&&c.kind!=="insect")||!plantId(c.assetId)||!finite(c.size,ROAM_MIN_CREATURE_SIZE,ROAM_MAX_CREATURE_SIZE)||!finite(c.speed,.3,3))return null;
      if(c.perch!==undefined&&(c.kind!=="bird"||!c.perch||typeof c.perch!=="object"||!finite(c.perch.x,0,1)||!finite(c.perch.y,0,1)))return null;
      if(c.start!==undefined&&(c.kind!=="insect"||!c.start||typeof c.start!=="object"||!finite(c.start.x,0,1)||!finite(c.start.y,0,1)))return null;
      if(c.perchOnly!==undefined&&(c.kind!=="bird"||typeof c.perchOnly!=="boolean"))return null;
      creatureIds.add(c.id);total++;if(total>ROAM_CREATURE_LIMIT)return null;
      creatures.push({id:c.id,kind:c.kind,assetId:c.assetId,size:c.size,speed:c.speed,
        ...(c.perch!==undefined?{perch:{x:c.perch.x,y:c.perch.y}}:{}),
        ...(c.perchOnly!==undefined?{perchOnly:c.perchOnly}:{}),
        ...(c.start!==undefined?{start:{x:c.start.x,y:c.start.y}}:{})});
    }
    const parsed:RoamArea={id:a.id,x:a.x,y:a.y,width:a.width,height:a.height,creatures,
      ...(a.corners!==undefined?{corners:a.corners.map((p:RoamPoint)=>({x:p.x,y:p.y})) as SwimCorners}:{}),...(a.contained!==undefined?{contained:a.contained}:{})};
    if(roamIsContained(parsed)&&creatures.some(c=>(c.kind==="bird"||c.start)&&!containsRoamPoint(parsed,roamCreatureAnchor(parsed,c))))return null;
    ids.add(a.id);result.push(parsed);
  }
  return result;
}
