import { isParkGroundLevel, parkGroundSize, parkExpandedCoordinate } from "../petParkGround";

export type SwimPoint = { x: number; y: number };
export type SwimBounds = SwimPoint & { width: number; height: number };
/** Corners in bounding-box fractions, clockwise from the upper-left. Fish
 * coordinates remain parametric within the shape; absent corners = rectangle. */
export type SwimCorners = [SwimPoint, SwimPoint, SwimPoint, SwimPoint];
/** Percent of the rarity-based sprite size; omitted on legacy placements. */
export const SWIM_FISH_SIZE_MIN = 50;
export const SWIM_FISH_SIZE_MAX = 200;
export const SWIM_FISH_SIZE_DEFAULT = 100;
export const SWIM_FISH_SIZE_STEP = 25;
export type WorldSwimFish = SwimPoint & { id: string; fishId: string; sizePercent?: number };
export function validSwimFishSize(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= SWIM_FISH_SIZE_MIN && value <= SWIM_FISH_SIZE_MAX;
}
export function swimFishSizePercent(fish: WorldSwimFish): number {
  return validSwimFishSize(fish.sizePercent) ? fish.sizePercent : SWIM_FISH_SIZE_DEFAULT;
}
/** Keep only authored layout fields, including an optional instance size. */
export function swimFishPlacement({id,fishId,x,y,sizePercent}: WorldSwimFish): WorldSwimFish {
  return {id,fishId,x,y,...(sizePercent !== undefined && {sizePercent})};
}
export type WorldSwimArea = SwimBounds & {
  id: string; buildingId: string | null; groundLevel: number; corners?: SwimCorners; fish: WorldSwimFish[];
};
export type WorldFishCatalogEntry = {
  id: string; name: string; imageUrl: string | null; facingDirection: string | null;
  starRarity: number | null; fishSwimZone: string | null;
  hasParts?: boolean; isSeaAnimal?: boolean;
};
export type WorldSwimScene = { swimAreas: WorldSwimArea[]; swimFish: WorldFishCatalogEntry[] };
export const SWIM_AREA_LIMIT = 40;
export const SWIM_FISH_LIMIT = 80;
export const SWIM_FISH_PER_AREA = 12;
const id = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const fraction = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export function validSwimAreas(value: unknown): value is WorldSwimArea[] {
  if (!Array.isArray(value) || value.length > SWIM_AREA_LIMIT) return false;
  const seen = new Set<string>();
  let total = 0;
  for (const a of value) {
    if (!record(a) || !id(a.id) || seen.has(a.id) || !(a.buildingId === null || id(a.buildingId)) ||
      !isParkGroundLevel(a.groundLevel) || !fraction(a.x) || !fraction(a.y) ||
      !fraction(a.width) || !fraction(a.height) || a.width < .005 || a.height < .005 ||
      a.x + a.width > 1 + 1e-9 || a.y + a.height > 1 + 1e-9 ||
      (a.corners !== undefined && !validSwimCorners(a.corners)) ||
      !Array.isArray(a.fish) || a.fish.length > SWIM_FISH_PER_AREA) return false;
    seen.add(a.id);
    for (const f of a.fish) {
      if (!record(f) || !id(f.id) || seen.has(f.id) || !id(f.fishId) || !fraction(f.x) || !fraction(f.y) ||
        (f.sizePercent !== undefined && !validSwimFishSize(f.sizePercent))) return false;
      seen.add(f.id);
      if (++total > SWIM_FISH_LIMIT) return false;
    }
  }
  return true;
}
export function readSwimAreas(value: string | undefined): WorldSwimArea[] {
  try { const parsed: unknown = JSON.parse(value ?? "[]"); return validSwimAreas(parsed) ? parsed : []; }
  catch { return []; }
}
export const swimAreaKey = (worldId: string) => `world-swim-areas:${worldId}`;
export function swimAreaBounds(a: WorldSwimArea, level: number): SwimBounds {
  if (a.buildingId || level === a.groundLevel) return a;
  const previous = parkGroundSize(a.groundLevel), next = parkGroundSize(level);
  return { x: parkExpandedCoordinate(a.x, previous.width, next.width),
    y: parkExpandedCoordinate(a.y, previous.height, next.height),
    width: a.width * previous.width / next.width, height: a.height * previous.height / next.height };
}
export function containsSwimPoint(b: SwimBounds, p: SwimPoint): boolean {
  return p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height;
}

const rectangle: SwimCorners = [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
const cross = (a: SwimPoint, b: SwimPoint, c: SwimPoint) =>
  (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
export function validSwimCorners(value: unknown): value is SwimCorners {
  if (!Array.isArray(value) || value.length !== 4 ||
      !value.every(p => record(p) && fraction(p.x) && fraction(p.y))) return false;
  const c = value as SwimCorners;
  // Strictly convex, non-crossing, and not almost collapsed.
  return c.every((p,i) => cross(p,c[(i+1)%4],c[(i+2)%4]) >= .01) &&
    Math.min(...c.map(p=>p.x)) < 1e-8 && Math.min(...c.map(p=>p.y)) < 1e-8 &&
    Math.max(...c.map(p=>p.x)) > 1-1e-8 && Math.max(...c.map(p=>p.y)) > 1-1e-8;
}
export function swimAreaCorners(area: Pick<WorldSwimArea,"corners">, b: SwimBounds = {x:0,y:0,width:1,height:1}): SwimCorners {
  return (area.corners ?? rectangle).map(p=>({x:b.x+p.x*b.width,y:b.y+p.y*b.height})) as SwimCorners;
}
export function containsSwimAreaPoint(area: Pick<WorldSwimArea,"corners">, b: SwimBounds, p: SwimPoint): boolean {
  if (!containsSwimPoint(b,p)) return false;
  const c = swimAreaCorners(area);
  const q = {x:(p.x-b.x)/b.width,y:(p.y-b.y)/b.height};
  return c.every((a,i)=>cross(a,c[(i+1)%4],q) >= -1e-9);
}
export function swimShapePoint(c: SwimCorners, q: SwimPoint): SwimPoint {
  const {x:u,y:v}=q;
  const f=(k: "x"|"y")=>(1-v)*((1-u)*c[0][k]+u*c[1][k])+v*((1-u)*c[3][k]+u*c[2][k]);
  return {x:f("x"),y:f("y")};
}
/** Invert the bilinear mapping, so tapping a slanted area places a fish where tapped. */
export function swimAreaFishPoint(area: Pick<WorldSwimArea,"corners">, b: SwimBounds, p: SwimPoint): SwimPoint {
  const q={x:(p.x-b.x)/b.width,y:(p.y-b.y)/b.height};
  const clamp=(v:number)=>Math.max(0,Math.min(1,v));
  if (!area.corners) return {x:clamp(q.x),y:clamp(q.y)};
  const [a,r,d,l]=area.corners;
  let u=.5,v=.5;
  for(let i=0;i<24;i++) {
    const p=swimShapePoint(area.corners,{x:u,y:v});
    const ex=q.x-p.x,ey=q.y-p.y;
    if(Math.hypot(ex,ey)<1e-10) break;
    const ux=(1-v)*(r.x-a.x)+v*(d.x-l.x),uy=(1-v)*(r.y-a.y)+v*(d.y-l.y);
    const vx=(1-u)*(l.x-a.x)+u*(d.x-r.x),vy=(1-u)*(l.y-a.y)+u*(d.y-r.y);
    const det=ux*vy-uy*vx;
    if(Math.abs(det)<1e-10) break;
    u=clamp(u+(ex*vy-ey*vx)/det);v=clamp(v+(ux*ey-uy*ex)/det);
  }
  return {x:u,y:v};
}
/** Drag one corner in the current scene; rebase the tight rectangle and keep
 * fish attached to their parametric positions. Invalid drags leave it unchanged. */
export function reshapeSwimArea(area: WorldSwimArea, b: SwimBounds, index: number, point: SwimPoint, groundLevel=area.groundLevel): WorldSwimArea | null {
  if (!Number.isInteger(index)||index<0||index>3||!fraction(point.x)||!fraction(point.y)) return null;
  const c=swimAreaCorners(area,b);
  if(Math.hypot(c[index].x-point.x,c[index].y-point.y)<1e-9)return area;
  c[index]=point;
  const x=Math.min(...c.map(p=>p.x)),y=Math.min(...c.map(p=>p.y));
  const width=Math.max(...c.map(p=>p.x))-x,height=Math.max(...c.map(p=>p.y))-y;
  if(width<.005||height<.005) return null;
  const corners=c.map(p=>({x:(p.x-x)/width,y:(p.y-y)/height})) as SwimCorners;
  if(!validSwimCorners(corners)||!validSwimAreas([{...area,x,y,width,height,corners,groundLevel}])) return null;
  return {...area,x,y,width,height,corners: corners.every((p,i)=>Math.hypot(p.x-rectangle[i].x,p.y-rectangle[i].y)<1e-8) ? undefined : corners,groundLevel};
}
