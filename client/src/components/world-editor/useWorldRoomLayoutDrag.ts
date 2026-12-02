import { useEffect, useRef, useState, type PointerEvent } from "react";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";

type Drag<T> = {
  pointerId: number; x: number; y: number;
  project: (dx: number, dy: number) => T;
  save: (draft: T) => Promise<boolean>;
};

/** Shared pointer gesture for existing room-layout settings. Movement is
 * preview-only until release; one revision-checked save owns each gesture. */
export function useWorldRoomLayoutDrag<T>(layoutKey: string, onSaveFailed: () => void) {
  const drag = useRef<Drag<T> | null>(null);
  const pending = useRef<object | null>(null);
  const [draft, setDraft] = useState<T | null>(null);
  useEffect(() => {
    drag.current = null;
    pending.current = null;
    setDraft(null);
  }, [layoutKey]);

  const begin = (event: PointerEvent<HTMLElement>, project: Drag<T>["project"], save: Drag<T>["save"]) => {
    if (drag.current || pending.current || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    event.stopPropagation();
    drag.current = { pointerId:event.pointerId,x:event.clientX,y:event.clientY,project,save };
    safeSetPointerCapture(event.currentTarget,event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const active=drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const dx=event.clientX-active.x,dy=event.clientY-active.y;
    if (Math.hypot(dx,dy)>=3) setDraft(active.project(dx,dy));
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const active=drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.stopPropagation();
    drag.current=null;
    const dx=event.clientX-active.x,dy=event.clientY-active.y;
    if (Math.hypot(dx,dy)<3) {setDraft(null);return;}
    const next=active.project(dx,dy), token={};
    pending.current=token;
    setDraft(next);
    void active.save(next).then(ok=>{if(!ok&&pending.current===token)onSaveFailed();})
      .catch(()=>{if(pending.current===token)onSaveFailed();})
      .finally(()=>{if(pending.current===token){pending.current=null;setDraft(null);}});
  };
  const cancel = (event: PointerEvent<HTMLElement>) => {
    if(drag.current?.pointerId!==event.pointerId)return;
    event.stopPropagation(); drag.current=null; setDraft(null);
  };
  return { draft, begin, handlers:{onPointerMove,onPointerUp,onPointerCancel:cancel,onLostPointerCapture:cancel} };
}
