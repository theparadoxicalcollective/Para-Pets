import { roamCorners, type RoamArea, type RoamPoint } from "./sceneRoam";

/** A convex polygon eroded by the sprite's circumscribed circle. All
 * interpolated centers are safe, even when the artwork banks or turns.
 * Use layout pixels (not the camera's transformed viewport coordinates). */
export function containedRoamPlan(area:RoamArea,width:number,height:number,aspect:number,size:number) {
  if(!(width>0&&height>0&&aspect>0))return null;
  const polygon=roamCorners({...area,x:0,y:0,width,height});
  const center={x:polygon.reduce((s,p)=>s+p.x,0)/4,y:polygon.reduce((s,p)=>s+p.y,0)/4};
  const distances=(p:RoamPoint)=>polygon.map((a,i)=>{
    const b=polygon[(i+1)%4],dx=b.x-a.x,dy=b.y-a.y;
    return (dx*(p.y-a.y)-dy*(p.x-a.x))/Math.hypot(dx,dy);
  });
  const centerDistances=distances(center);
  const clearance=Math.min(...centerDistances);
  const diagonal=Math.hypot(1,1/aspect);
  // Reserve airspace around even the largest authored sprite.
  const spriteWidth=Math.min(size/100*width,clearance*.78*2/(diagonal*1.12));
  const spriteHeight=spriteWidth/aspect;
  const radius=Math.hypot(spriteWidth,spriteHeight)*.56;
  const safeCenter=(q:RoamPoint)=>{
    const target=distances(q);
    let t=1;
    target.forEach((d,i)=>{if(d<radius)t=Math.min(t,(centerDistances[i]-radius)/(centerDistances[i]-d));});
    return {x:center.x+(q.x-center.x)*t,y:center.y+(q.y-center.y)*t};
  };
  const waypoint=(x:number,y:number,bottomAnchor=false)=>{
    const p=safeCenter({x:x*width,y:y*height-(bottomAnchor?spriteHeight/2:0)});
    return {x:p.x-spriteWidth/2,y:p.y-spriteHeight/2};
  };
  return {width:spriteWidth,height:spriteHeight,radius,waypoint,safeCenter};
}
