import { swimAreaCorners, swimAreaFishPoint, swimShapePoint, type SwimPoint, type WorldFishCatalogEntry, type WorldSwimArea } from "@shared/worlds/worldSwimAreas";
import { clampFish, fishArtFacingScale, fishRandom, isBottomFish } from "./fishSwimMotion";
import { planWorldFishMotion } from "./worldFishMotion";

/** Multiple clockwise subpaths use the nonzero winding rule: overlapping
 * windows are a union, never holes. The fixed artwork box is scaled by its
 * parent, so this same clip matches every copy, orientation and device. */
export function decorHabitatClip(areas: readonly WorldSwimArea[], size: number): string {
  return `path("${areas.map(a => swimAreaCorners(a,a).map((p,i) =>
    `${i ? "L" : "M"}${p.x*size} ${p.y*size}`).join(" ")+" Z").join(" ")}")`;
}

const centerOf = (area: WorldSwimArea) => swimShapePoint(swimAreaCorners(area,area),{x:.5,y:.5});
/** The inscribed square provides a conservative fit for upright fish art. */
function windowGeometry(area: WorldSwimArea, size: number) {
  const corners = swimAreaCorners(area,{x:area.x*size,y:area.y*size,width:area.width*size,height:area.height*size});
  const center = swimShapePoint(corners,{x:.5,y:.5});
  const half = Math.min(...corners.map((a,i) => {
    const b=corners[(i+1)%4],dx=b.x-a.x,dy=b.y-a.y;
    return (dx*(center.y-a.y)-dy*(center.x-a.x))/(Math.abs(dx)+Math.abs(dy));
  }));
  return {area,corners,center,half};
}

/** Every placed fish is animated once, with its original area as a spawn
 * hint. Each circuit visits every visible window; the union clip hides the
 * portion of each sprite passing behind solid tank artwork. No JS swim loop. */
export function planDecorHabitat(areas: readonly WorldSwimArea[], catalog: ReadonlyMap<string, WorldFishCatalogEntry>, size: number) {
  if (areas.length < 2 || size <= 0) return [];
  const windows = areas.map(a=>windowGeometry(a,size));
  const placements = areas.flatMap(area=>area.fish.map(fish=>({area,fish})));
  if (!placements.length) return [];
  // Use actual water, not the empty space between windows, to size fish.
  // Choose the roomiest window that can fit an upright sprite; then size
  // against the *entire* tank population, including fish in other windows.
  const reference = windows.reduce((best,w)=>w.half>best.half?w:best);
  const width=reference.area.width*size,height=reference.area.height*size,scale=size/400;
  const baseTracks=planWorldFishMotion(placements.map(p=>p.fish),catalog,width,height,scale,reference.area.corners,"decor");
  const byId = new Map(placements.map(p=>[p.fish.id,p]));
  // Follow neighboring windows along the dominant axis. Up to four areas
  // fit in the existing eight-segment compositor cycle, including a return.
  const centers=areas.map(centerOf);
  const span=(axis:"x"|"y")=>Math.max(...centers.map(p=>p[axis]))-Math.min(...centers.map(p=>p[axis]));
  const axis=span("x")>=span("y")?"x":"y";
  const ordered=[...windows].sort((a,b)=>a.center[axis]-b.center[axis]);
  const itinerary=ordered.length===2?[0,0,1,1,1,0,0]:ordered.length===3?[0,0,1,2,2,1,0]:[0,1,2,3,2,1,0];
  return baseTracks.map(track=>{
    const entry=track.entry, placement=byId.get(track.id)!;
    const spriteSize=track.size;
    const startWindow=windows.find(w=>w.area===placement.area)!;
    const point=(w:typeof reference,q:SwimPoint)=>{
      if (!w.area.corners) {
        const travelX=w.area.width*size-spriteSize,travelY=w.area.height*size-spriteSize;
        return {x:w.area.x*size+(travelX<0?travelX/2:q.x*travelX),
          y:w.area.y*size+(travelY<0?travelY/2:q.y*travelY)};
      }
      const mapped=swimShapePoint(w.corners,q);
      const inset=clampFish(1-spriteSize/(2*w.half),0,1);
      return {x:w.center.x+(mapped.x-w.center.x)*inset-spriteSize/2,
        y:w.center.y+(mapped.y-w.center.y)*inset-spriteSize/2};
    };
    const start=point(startWindow,{...placement.fish,y:isBottomFish(entry)?1:placement.fish.y});
    // School members have the same seeded duration. They follow a common
    // itinerary with the offsets from the existing loose-school planner.
    const reverse=fishRandom(`habitat:${track.duration}`)()<.5;
    const points=[start,...itinerary.map((index,i)=>{
      const p=track.points[i+1];
      // Recover the underlying school/solo coordinates before the shape
      // inset, so transferring to another window applies its inset once.
      let q: SwimPoint;
      if (reference.area.corners) {
        const c=swimShapePoint(swimAreaCorners(reference.area,{x:0,y:0,width,height}),{x:.5,y:.5});
        const inset=1-track.size/(2*reference.half);
        q=swimAreaFishPoint(reference.area,{x:0,y:0,width,height},{
          x:c.x+(p.x+track.size/2-c.x)/inset,y:c.y+(p.y+track.size/2-c.y)/inset,
        });
      } else q={x:clampFish(p.x/(width-track.size),0,1),y:clampFish(p.y/(height-track.size),0,1)};
      return point(ordered[reverse?ordered.length-1-index:index],q);
    }),start];
    const facing=points.slice(0,-1).map((p,i)=>{
      const dx=points[i+1].x-p.x;
      return fishArtFacingScale(entry.facingDirection,dx===0?(i>0?p.x>=points[i-1].x:entry.facingDirection!=="left"):dx>0);
    });
    return {...track,size:spriteSize,points,facing};
  });
}
