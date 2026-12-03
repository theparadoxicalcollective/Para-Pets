import { swimAreaCorners, swimShapePoint, type WorldSwimArea } from "@shared/worlds/worldSwimAreas";
import { fishRandom } from "./fishSwimMotion";

/** A bounded, seeded trickle in artwork coordinates, independent of fish
 * population, camera panning or the animation clock. Each bubble is idle
 * for most of its cycle and fades in/out within the authored water shape. */
export function planWorldSwimBubbles(area: Pick<WorldSwimArea,"id"|"corners">, width:number, height:number, scale:number) {
  if (!(width>0&&height>0&&scale>0) || ![width,height,scale].every(Number.isFinite)) return [];
  const random=fishRandom("swim-bubbles:"+area.id);
  const corners=swimAreaCorners(area);
  const count=Math.min(width,height)<60*scale?1:2;
  return Array.from({length:count},(_,index)=>{
    const u=.25+random()*.5;
    const from=swimShapePoint(corners,{x:u,y:.90});
    const to=swimShapePoint(corners,{x:Math.max(.16,Math.min(.84,u+(random()-.5)*.14)),y:.10});
    const size=Math.min((3+random()*3)*scale,Math.min(width,height)*.09);
    const duration=15+random()*7;
    return {
      id:area.id+":"+index,size,duration,
      delay:-duration*((random()*.3+index/count)%1),
      from:{x:from.x*width-size/2,y:from.y*height-size/2},
      to:{x:to.x*width-size/2,y:to.y*height-size/2},
    };
  });
}
