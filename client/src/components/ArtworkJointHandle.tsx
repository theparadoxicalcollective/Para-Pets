import { useRef, type PointerEvent, type RefObject } from "react";
import { jointAt, jointPoint, type ArtworkJoint, type JointLayer } from "@shared/artworkJoints";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";

/** Render directly above the entire artwork stack, never inside an image's
 * stacking context. Pointer capture supports both touch and a mouse. */
export default function ArtworkJointHandle({layer,parent,canvas,onChange,onCommit,disabled=false}:{
  layer:JointLayer;parent?:JointLayer;canvas:RefObject<HTMLDivElement|null>;
  onChange:(joint:ArtworkJoint)=>void;onCommit?:(joint:ArtworkJoint)=>void;disabled?:boolean;
}){
  const gesture=useRef<{id:number;dx:number;dy:number;latest?:ArtworkJoint}|null>(null);
  const point=jointPoint(layer);
  function move(event:PointerEvent<HTMLButtonElement>){
    const rect=canvas.current?.getBoundingClientRect(),g=gesture.current;
    if(!g||g.id!==event.pointerId||!rect?.width||!rect.height)return;
    event.preventDefault();event.stopPropagation();
    const joint=jointAt(layer,{x:(event.clientX-rect.left-g.dx)/rect.width,y:(event.clientY-rect.top-g.dy)/rect.height},parent);
    g.latest=joint;onChange(joint);
  }
  function end(event:PointerEvent<HTMLButtonElement>,commit:boolean){
    if(gesture.current?.id!==event.pointerId)return;
    const result=gesture.current.latest;gesture.current=null;
    if(commit&&result)onCommit?.(result);
  }
  return <button type="button" aria-label="Drag joint" data-testid="artwork-joint-handle" disabled={disabled}
    className="absolute z-[10000] grid size-10 -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab place-items-center rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
    style={{left:point.x*100+"%",top:point.y*100+"%"}} onPointerDown={e=>{
      if(!e.isPrimary||e.button!==0)return;e.preventDefault();e.stopPropagation();
      const r=e.currentTarget.getBoundingClientRect();
      gesture.current={id:e.pointerId,dx:e.clientX-(r.left+r.width/2),dy:e.clientY-(r.top+r.height/2)};
      safeSetPointerCapture(e.currentTarget,e.pointerId);
    }} onPointerMove={move} onPointerUp={e=>end(e,true)} onPointerCancel={e=>end(e,false)} onLostPointerCapture={e=>end(e,false)}
    onKeyDown={e=>{
      const delta=({ArrowLeft:[-.01,0],ArrowRight:[.01,0],ArrowUp:[0,-.01],ArrowDown:[0,.01]} as Record<string,number[]>)[e.key];
      if(!delta)return;e.preventDefault();
      const joint=jointAt(layer,{x:point.x+delta[0],y:point.y+delta[1]},parent);onChange(joint);onCommit?.(joint);
    }}>
    {/* Keep the 40px invisible drag target, but leave the artwork visible
        through the small ring and pinpoint the exact joint at its center. */}
    <span data-testid="artwork-joint-marker" aria-hidden="true"
      className="pointer-events-none grid size-3 place-items-center rounded-full border border-amber-200 bg-transparent shadow-[0_0_0_1px_#152a1f]">
      <span className="size-0.5 rounded-full bg-amber-200 shadow-[0_0_0_1px_#152a1f]"/>
    </span>
  </button>;
}
