import { forwardRef, memo, useImperativeHandle, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import type { WorldScenePlacement } from "@shared/worlds/worldSceneContent";
import { createHatcheryWayfinding, type HatcheryWaypoint } from "./WorldHatchery.wayfinding";

type Point={x:number;y:number};
type Size={width:number;height:number};
type Geometry={sceneWidth:number;sceneHeight:number;scale:number};
export type HatcheryGuideHandle={paint:(point:Point,geometry:Geometry)=>void};

/** One decorative floor arrow, only mounted during the welcome trip. It uses
 * the world renderer's existing position/camera samples; no RAF, timer, DOM
 * measurements, React updates, or requests on movement. */
const HatcheryWayfinding=memo(forwardRef<HatcheryGuideHandle,{
  tiles:readonly WorldScenePlacement[]; world:Size; goal:Point; position:RefObject<Point>; geometry:Geometry;
}>(function HatcheryWayfinding({tiles,world,goal,position,geometry},ref){
  const waypoint=useMemo(()=>createHatcheryWayfinding(tiles,world,goal),[tiles,world,goal]);
  const arrow=useRef<HTMLDivElement>(null);
  const last=useRef<{position:Point;target:HatcheryWaypoint}|null>(null);
  const paint=(point:Point,camera:Geometry)=>{
    const node=arrow.current;
    if(!node)return;
    const dxGoal=(goal.x-point.x)*world.width,dyGoal=(goal.y-point.y)*world.height;
    if(Math.hypot(dxGoal,dyGoal)<18){node.style.visibility="hidden";return;}
    if(!last.current||Math.hypot((point.x-last.current.position.x)*world.width,(point.y-last.current.position.y)*world.height)>=18){
      last.current={position:{...point},target:waypoint(point)};
    }
    const target=last.current.target;
    const dx=(target.point.x-point.x)*world.width,dy=(target.point.y-point.y)*world.height;
    const d=Math.hypot(dx,dy);
    if(d<1){node.style.visibility="hidden";return;}
    const step=Math.min(95,d), x=point.x*camera.sceneWidth+dx/d*step*camera.scale,y=point.y*camera.sceneHeight+dy/d*step*camera.scale;
    const angle=Math.atan2(dy,dx)*180/Math.PI+90;
    node.style.transform=`translate3d(${x}px,${y}px,0) translate(-50%,-50%) rotate(${angle}deg)`;
    node.style.visibility="visible";
    if(node.dataset.routeMode!==target.mode)node.dataset.routeMode=target.mode;
  };
  useImperativeHandle(ref,()=>({paint}));
  useLayoutEffect(()=>{last.current=null;if(position.current)paint(position.current,geometry);},[waypoint,geometry]);
  return <div ref={arrow} data-testid="welcome-hatchery-compass" role="img" aria-label="Follow the gold arrow to the hatchery"
    className="pointer-events-none absolute left-0 top-0 z-[12000001] h-12 w-12" style={{visibility:"hidden"}}>
    <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true">
      <path d="M24 2 43 24 30 21 30 41 24 46 18 41 18 21 5 24Z" fill="#142d1b" stroke="#122515" strokeWidth="3" strokeLinejoin="round"/>
      <path d="M24 5 39 22 28 18 28 39 24 43 20 39 20 18 9 22Z" fill="#f3d276" stroke="#fff0ad" strokeWidth="1.5" strokeLinejoin="round"/>
      <path d="M24 8 24 40 20 38 20 18 10 21Z" fill="#b98239"/>
      <path d="M24 8 24 40 28 38 28 18 38 21Z" fill="#ffe8a0"/>
    </svg>
  </div>;
}));
export default HatcheryWayfinding;
