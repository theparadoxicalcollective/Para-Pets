import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

/** Use the room's real viewport; keep all controls accessible on a short
 * mobile screen, including when the virtual keyboard is visible. */
export default function WorldBankPanel({ title, onClose, busy, dialogue = false, floatingPortrait, swipeGallery = false, closeLabel="Close bank panel", portraitTestId="banker-floating-portrait", children }: {
  title: string; onClose: () => void; busy?: boolean; dialogue?: boolean; floatingPortrait?: ReactNode; swipeGallery?:boolean; closeLabel?:string; portraitTestId?:string; children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [title]);
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <div className="pointer-events-auto absolute inset-0 z-[65] flex items-center justify-center bg-black/45 px-4 py-3" data-interactive="true"
      onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <Dialog.Content aria-describedby={undefined} onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onPointerDownOutside={event => event.preventDefault()} onInteractOutside={event => event.preventDefault()}
        className={"relative flex max-h-[88%] w-full flex-col overflow-visible game-message-box game-message-box--bank focus:outline-none " +
          (dialogue ? "max-w-[400px]" : "max-w-[340px]")}>
        <div ref={scrollRef} className={"min-h-0 overflow-y-auto overscroll-contain p-3 "+(swipeGallery?"touch-auto":"touch-pan-y")}>
          <header className={dialogue || floatingPortrait
            ? "relative flex min-h-[60px] items-center justify-center px-9 pb-2"
            : "flex items-center gap-2 border-b border-[#ac8c48]/40 pb-2"}>
            <Dialog.Title className={"min-w-0 flex-1 font-serif text-lg font-bold leading-tight game-message-title" +
              (dialogue || floatingPortrait ? " text-center" : "")}>{title}</Dialog.Title>
            <button type="button" aria-label={closeLabel} disabled={busy} className={"grid h-10 w-10 shrink-0 place-items-center rounded-lg game-message-close disabled:opacity-40" +
              (dialogue || floatingPortrait ? " absolute right-0 top-0" : "")} onClick={onClose}><X size={19}/></button>
          </header>
          <div data-testid={dialogue ? "bank-guide-content" : undefined}
            className={floatingPortrait ? "flow-root text-center" : undefined}>
            {floatingPortrait && <div data-testid={portraitTestId}
              className="pointer-events-none relative float-left -ml-1 mb-2 mr-3 h-[clamp(124px,44vw,204px)] w-[42%] max-w-[180px] select-none overflow-hidden"
              style={{ shapeOutside: "inset(0)", maskImage: "linear-gradient(to bottom, black 82%, transparent 100%)" }}>
              {floatingPortrait}
            </div>}
            {children}
          </div>
        </div>
      </Dialog.Content>
    </div>
  </Dialog.Root>;
}
