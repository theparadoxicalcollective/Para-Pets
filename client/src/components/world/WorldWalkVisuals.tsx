import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import PlayerCharacterRenderer, { type PlayerCharacterRendererProps } from "@/components/PlayerCharacterRenderer";
import FloatingWalkJoystick from "@/components/FloatingWalkJoystick";
type Point = { x: number; y: number };
export type WorldWalkRigHandle = { setMoving: (moving: boolean) => void };
/** Movement changes only this rig, never the terrain/scenery React tree. */
export const WorldWalkRig=forwardRef<WorldWalkRigHandle,PlayerCharacterRendererProps>(function WorldWalkRig(props,ref) {
  const [moving,setMoving]=useState(false);
  useImperativeHandle(ref,()=>({setMoving}),[]);
  return <PlayerCharacterRenderer {...props} motion={moving?"walk":"idle"} worldGait/>;
});
export type WorldJoystickHandle = { show: (center: Point|null) => void; paintThumb: (offset: Point) => void };
/** The small HUD updates independently of the world and owns its own thumb
 * DOM sink. Release and the very next press never await a scenery commit. */
export const WorldJoystick=forwardRef<WorldJoystickHandle,{worldId:string}>(function WorldJoystick({worldId},ref) {
  const [center,setCenter]=useState<Point|null>(null);
  // The latest offset can arrive before the control's local mount.
  const thumb = useRef({node:null as HTMLDivElement|null,offset:{x:0,y:0}}).current;
  useImperativeHandle(ref,()=>({
    show: setCenter,
    paintThumb: offset=>{
      thumb.offset=offset;
      if(thumb.node) thumb.node.style.transform=`translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`;
    },
  }),[thumb]);
  return center ? <div className="absolute inset-0 z-20 pointer-events-none"><FloatingWalkJoystick
    worldId={worldId} center={center} offset={thumb.offset} thumbRef={node=>{thumb.node=node;}} /></div>:null;
});
