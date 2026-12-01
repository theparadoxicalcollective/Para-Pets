import type {CSSProperties} from "react";
import {containedRoamPlan} from "@shared/roamContainment";
import type {RoamArea,RoamPoint} from "@shared/sceneRoam";
export type RoamEnclosure={area:RoamArea;width:number;height:number};
export function enclosureStyle(enclosure:RoamEnclosure|undefined,aspect:number,size:number,points:(plan:NonNullable<ReturnType<typeof containedRoamPlan>>)=>RoamPoint[]):CSSProperties|undefined {
  if(!enclosure)return;
  const plan=containedRoamPlan(enclosure.area,enclosure.width,enclosure.height,aspect,size);
  if(!plan)return;
  return {width:plan.width, left:0,top:0,...Object.fromEntries(points(plan).map((p,i)=>["--roam-p"+i,p.x+"px,"+p.y+"px"]))} as CSSProperties;
}
