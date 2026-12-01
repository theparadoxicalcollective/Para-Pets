import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import PlayerCharacterRenderer, { type PlayerCharacterRendererProps } from "@/components/PlayerCharacterRenderer";
import { preloadRearClothing } from "@/lib/playerAvatarWardrobe";
import FloatingWalkJoystick from "@/components/FloatingWalkJoystick";
type Point = { x: number; y: number };
export type WorldWalkRigHandle = { setMoving: (moving: boolean) => void; setRearFacing: (rear: boolean) => void };
/** Movement changes only this rig, never the terrain/scenery React tree. */
export const WorldWalkRig=forwardRef<WorldWalkRigHandle,PlayerCharacterRendererProps>(function WorldWalkRig(props,ref) {
  const [moving,setMoving]=useState(false);
  const [rearFacing,setRearFacing]=useState(false);
  useImperativeHandle(ref,()=>({setMoving,setRearFacing}),[]);
  useEffect(()=>preloadRearClothing(props.clothingLayers ?? []),[props.clothingLayers]);
  return <PlayerCharacterRenderer {...props} motion={moving?"walk":"idle"} rearFacing={moving && rearFacing} worldGait/>;
});
export type WorldJoystickHandle = { show: (center: Point|null) => void; paintThumb: (offset: Point) => void };
/** The small HUD updates independently of the world and owns its own thumb
 * DOM sink. Release and the very next press never await a scenery commit. */
export const WorldJoystick=forwardRef<WorldJoystickHandle,{worldId:string}>(function WorldJoystick({worldId},ref) {
  // Keep the visual mounted. React reconciliation of nearby scenery is
  // no longer on the critical path between pointerdown and joystick paint.
  const root = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref,()=>({
    show: center => {
      const node = root.current;
      if (!node) return;
      if (center) {
        node.style.left = center.x + "px";
        node.style.top = center.y + "px";
        node.style.display = "";
      } else {
        node.style.display = "none";
      }
    },
    paintThumb: offset => {
      if (thumb.current) thumb.current.style.transform = `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`;
    },
  }),[]);
  return <div className="absolute inset-0 z-20 pointer-events-none"><FloatingWalkJoystick
    worldId={worldId} center={{x:0,y:0}} offset={{x:0,y:0}}
    rootRef={root} thumbRef={thumb} managedVisibility /></div>;
});
