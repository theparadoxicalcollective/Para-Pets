import { parkPathGrid } from "@/lib/petParkTerrainBrush";
import { isParkDirtPath, isParkStonePath, isParkWaterPath, PARK_TERRAIN_DETAIL_OPTIONS } from "@shared/petParkTerrainDetails";
import type { WorldDoorArea } from "@shared/worlds/worldDoors";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Tile = { xPct: number; yPct: number; size: number; kind: string; effectType?: string | null };
const CELL = PARK_TERRAIN_DETAIL_OPTIONS[0].size;
const key = (u: number, v: number) => u + ":" + v;
const distance = (a: Point, b: Point, world: Size) =>
  Math.hypot((a.x-b.x)*world.width,(a.y-b.y)*world.height);
const clamp = (value: number) => Math.max(0, Math.min(1,value));

/** Prefer the actual fitted doorway; old hatcheries without doors remain
 * tappable, so lead to their front instead of the center of the artwork. */
export function hatcheryGuideGoal(building: {id:string;xPct:number;yPct:number;size:number},
  doors: readonly WorldDoorArea[], world:Size, entry:Point):Point {
  const candidates=doors.filter(door=>door.buildingId===building.id)
    .map(door=>door.attached?.center??{x:(door.left+door.right)/2,y:(door.top+door.bottom)/2});
  return candidates.reduce<Point|null>((best,point)=>!best||distance(point,entry,world)<distance(best,entry,world)?point:best,null)
    ??{x:clamp(building.xPct),y:clamp(building.yPct+building.size/2/world.height)};
}

type Cell = { point:Point; u:number; v:number; next?:Cell };
export type HatcheryWaypoint = { point:Point; mode:"path"|"direct" };

/** A single reverse traversal of the authored isometric path, not collision
 * pathfinding, and never a search on the walking frame. Water overrides path
 * cells. Only the component connected to the goal is considered. */
export function createHatcheryWayfinding(tiles:readonly Tile[], world:Size, goal:Point) {
  const grid = (point:Point) => {
    const {u,v}=parkPathGrid({xPct:point.x,yPct:point.y},world,CELL);
    return {u:Math.round(u),v:Math.round(v)};
  };
  const cells=new Map<string,Cell>(), water=new Set<string>();
  for(const tile of tiles){
    if(tile.kind!=="terrain")continue;
    const point={x:tile.xPct,y:tile.yPct};
    const {u,v}=grid(point), id=key(u,v);
    if(isParkWaterPath(tile.effectType))water.add(id);
    else if(isParkDirtPath(tile.effectType)||isParkStonePath(tile.effectType))cells.set(id,{point,u,v});
  }
  for(const id of water)cells.delete(id);
  const nearest=(position:Point,nodes:Iterable<Cell>)=>{
    let best:Cell|undefined, minimum=Infinity;
    for(const node of nodes){
      const d=distance(position,node.point,world);
      if(d<minimum){best=node;minimum=d;}
    }
    return best;
  };
  const end=nearest(goal,cells.values());
  // If no authored route reaches the vicinity, keep a plain compass useful
  // for older maps; never invent a path over water or unpainted terrain.
  if(!end||distance(end.point,goal,world)>CELL*1.5)
    return (_position:Point):HatcheryWaypoint=>({point:goal,mode:"direct"});
  const connected=new Map<string,Cell>([[key(end.u,end.v),end]]);
  const queue=[end];
  for(let i=0;i<queue.length;i++){
    const parent=queue[i];
    for(const [du,dv] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const id=key(parent.u+du,parent.v+dv), cell=cells.get(id);
      if(!cell||connected.has(id))continue;
      cell.next=parent;connected.set(id,cell);queue.push(cell);
    }
  }

  // Most samples query just nine grid cells. A player who leaves the path
  // gets directed back to its connected portion; cache the distant lookup
  // until they reach a different authored grid cell.
  let lastOffGrid="", offGrid:Cell|undefined;
  return (position:Point):HatcheryWaypoint=>{
    if(distance(position,goal,world)<25)return {point:goal,mode:"direct"};
    const {u,v}=grid(position);
    const nearby:Cell[]=[];
    for(let du=-1;du<=1;du++)for(let dv=-1;dv<=1;dv++){
      const cell=connected.get(key(u+du,v+dv));
      if(cell)nearby.push(cell);
    }
    let cell=nearest(position,nearby);
    if(!cell){
      const id=key(u,v);
      if(id!==lastOffGrid){lastOffGrid=id;offGrid=nearest(position,connected.values());}
      cell=offGrid;
    }
    if(!cell)return {point:goal,mode:"direct"};
    const d=distance(position,cell.point,world);
    // Reach the center of the current tile before following the next turn.
    // Once at the last path tile, point directly to the doorway.
    return d<=CELL*.31
      ?{point:cell.next?.point??goal,mode:cell.next?"path":"direct"}
      :{point:cell.point,mode:"path"};
  };
}
