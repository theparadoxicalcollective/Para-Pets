import { useRef, type ButtonHTMLAttributes } from "react";

/** Touch controls in a pointer-captured editor must not depend on a delayed
 * synthetic click after a drag. A completed, stationary touch activates once;
 * a cancelled/scrolling touch does not. Mouse and keyboard keep native click. */
export default function SwimEditorButton({onClick, className, ...props}: Omit<ButtonHTMLAttributes<HTMLButtonElement>,
  "onPointerDown"|"onPointerUp"|"onPointerCancel"|"onClick"> & {onClick:()=>void}) {
  const touch = useRef<{id:number;x:number;y:number}|null>(null);
  const ignoreClick = useRef(false);
  return <button {...props} type={props.type??"button"} className={`touch-manipulation ${className??""}`}
    onPointerDown={e=>{
      ignoreClick.current=false;
      touch.current=e.pointerType==="touch"&&e.isPrimary&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
    }}
    onPointerCancel={()=>{touch.current=null;ignoreClick.current=true;}}
    onPointerUp={e=>{
      const start=touch.current;
      if(start?.id!==e.pointerId)return;
      touch.current=null;ignoreClick.current=true;
      if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>10||props.disabled)return;
      e.preventDefault();e.stopPropagation();onClick();
    }}
    onClick={e=>{
      if(ignoreClick.current&&e.detail!==0){ignoreClick.current=false;return;}
      ignoreClick.current=false;onClick();
    }}/>;
}
