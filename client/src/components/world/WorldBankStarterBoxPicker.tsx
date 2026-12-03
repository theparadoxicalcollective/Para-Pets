import { useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowDown, ArrowUp, LockKeyhole } from "lucide-react";
import { lockBoxTileBounds, type LockBoxLayout } from "@shared/worlds/worldBankLockBoxes";
import { lockBoxLabel } from "./WorldBankLockBoxPanel";

export type BankBoxRoomGeometry = { x: number; y: number; width: number; height: number; viewportWidth: number; viewportHeight: number };

/** Draw the selectable locks directly over the room's authored box polygons.
 * A numbered parchment list is also available on small or cropped screens. */
export default function WorldBankStarterBoxPicker({ layout, count, geometry, onChoose, onBack }: {
  layout: LockBoxLayout; count: number; geometry?: BankBoxRoomGeometry;
  onChoose: (number: number) => void; onBack: () => void;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const g = geometry;
  const tiles = layout.tiles.filter(tile => tile.number >= 1 && tile.number <= count);
  const below = !g || g.y + g.height / 2 < g.viewportHeight * .55;
  const arrowDown = !!g && g.y >= 58;
  const arrowX = g ? Math.max(24, Math.min(g.viewportWidth - 24, g.x + g.width / 2)) : 0;
  const arrowY = g ? Math.max(8, Math.min(g.viewportHeight - 48,
    arrowDown ? g.y - 48 : g.y + g.height + 4)) : 0;
  return <Dialog.Root open onOpenChange={open => { if (!open) onBack(); }}>
    <Dialog.Content aria-describedby={undefined}
      data-testid="world-bank-starter-box-picker"
      className="pointer-events-auto absolute inset-0 z-[65] overflow-hidden bg-black/25 focus:outline-none"
      data-interactive="true"
      onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}
      onPointerDownOutside={event => event.preventDefault()} onInteractOutside={event => event.preventDefault()}
      onOpenAutoFocus={event => { event.preventDefault(); titleRef.current?.focus({preventScroll:true}); }}
      onCloseAutoFocus={event => event.preventDefault()}>
      {g && <div className="pointer-events-none absolute" style={{left:g.x,top:g.y,width:g.width,height:g.height}}>
        {tiles.map(tile => {
          const b = lockBoxTileBounds(tile.corners);
          return <button key={tile.number} type="button" aria-label={"Choose lock box " + tile.number + " on wall"}
            data-testid={"world-bank-starter-lock-" + tile.number}
            onClick={() => onChoose(tile.number)}
            className="pointer-events-auto absolute flex min-w-0 flex-col items-center justify-center overflow-hidden bg-[#102c20]/80 text-[#f9dc8b] ring-inset ring-1 ring-[#f5d483] focus-visible:bg-[#456330] focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-100"
            style={{left:b.x*100+"%",top:b.y*100+"%",width:b.width*100+"%",height:b.height*100+"%",clipPath:"polygon("+b.polygon+")"}}>
            <LockKeyhole aria-hidden="true" className="h-[52%] max-h-5 w-[52%] max-w-5 shrink-0"/>
            <span className="text-[clamp(8px,2.5vw,13px)] font-bold leading-none">{lockBoxLabel(tile.number)}</span>
          </button>;
        })}
      </div>}
      {g && <span data-testid="world-bank-starter-box-arrow" aria-hidden="true"
        className="pointer-events-none absolute z-10 -translate-x-1/2 text-[#ffdb72] drop-shadow-[0_2px_4px_#000]"
        style={{left:arrowX,top:arrowY}}>
        {arrowDown ? <ArrowDown size={42} strokeWidth={3}/> : <ArrowUp size={42} strokeWidth={3}/>}
      </span>}
      <div className={"absolute inset-x-3 mx-auto max-h-[46%] max-w-[400px] touch-pan-y overflow-y-auto overscroll-contain game-message-box game-message-box--bank p-3 text-center " +
        (below ? "bottom-3" : "top-3")}>
        <Dialog.Title ref={titleRef} tabIndex={-1} className="game-message-title text-base focus:outline-none">Choose your free lock box</Dialog.Title>
        <p className="my-1 text-xs">Tap a lock on the wall or choose its number below. One box is included with your account.</p>
        <div className="grid grid-cols-4 gap-1 sm:grid-cols-6" aria-label="Available numbered lock boxes">
          {Array.from({length:count}, (_,i) => i+1).map(number =>
            <button type="button" key={number} aria-label={"Choose lock box " + number} onClick={() => onChoose(number)}
              className="game-message-choice flex min-h-11 min-w-0 items-center justify-center gap-1 px-1 py-1 text-xs">
              <LockKeyhole size={14} aria-hidden="true"/>{lockBoxLabel(number)}
            </button>)}
        </div>
        <button type="button" className="game-message-choice mt-2 min-h-11 text-xs" onClick={onBack}>Back</button>
      </div>
    </Dialog.Content>
  </Dialog.Root>;
}
