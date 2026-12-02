import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

/** Use the room's real viewport; keep all controls accessible on a short
 * mobile screen, including when the virtual keyboard is visible. */
export default function WorldBankPanel({ title, onClose, busy, dialogue = false, floatingPortrait, swipeGallery = false, children }: {
  title: string; onClose: () => void; busy?: boolean; dialogue?: boolean; floatingPortrait?: ReactNode; swipeGallery?:boolean; children: ReactNode;
}) {
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <div className={"pointer-events-auto absolute inset-0 z-[65] flex items-center justify-center bg-black/45 py-3 " +
      (floatingPortrait ? "pl-12 pr-4" : "px-4")} data-interactive="true"
      onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <Dialog.Content aria-describedby={undefined} onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onPointerDownOutside={event => event.preventDefault()} onInteractOutside={event => event.preventDefault()}
        className={"relative flex max-h-[88%] w-full flex-col overflow-visible game-message-box game-message-box--bank focus:outline-none " +
          (dialogue ? "max-w-[400px]" : "max-w-[340px]")}>
        {floatingPortrait && <div data-testid="banker-floating-portrait"
          className="pointer-events-none absolute -bottom-3 -left-8 z-10 h-[clamp(128px,45vw,185px)] max-h-[calc(100%_-_80px)] w-[clamp(92px,29vw,126px)] select-none">{floatingPortrait}</div>}
        <div className={"min-h-0 overflow-y-auto overscroll-contain p-3 "+(swipeGallery?"touch-auto":"touch-pan-y")}>
          <header className={dialogue
            ? "relative flex min-h-[60px] items-center justify-center px-9 pb-2"
            : "flex items-center gap-2 border-b border-[#ac8c48]/40 pb-2"}>
            <Dialog.Title className={"min-w-0 flex-1 font-serif text-lg font-bold leading-tight game-message-title" +
              (dialogue ? " text-center" : "")}>{title}</Dialog.Title>
            <button type="button" aria-label="Close bank panel" disabled={busy} className={"grid h-10 w-10 shrink-0 place-items-center rounded-lg game-message-close disabled:opacity-40" +
              (dialogue ? " absolute right-0 top-0" : "")} onClick={onClose}><X size={19}/></button>
          </header>
          <div data-testid={dialogue ? "bank-guide-content" : undefined}
            className={floatingPortrait ? "pl-[clamp(56px,18vw,94px)]" : undefined}>{children}</div>
        </div>
      </Dialog.Content>
    </div>
  </Dialog.Root>;
}
