import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

/** Use the room's real viewport; keep all controls accessible on a short
 * mobile screen, including when the virtual keyboard is visible. */
export default function WorldBankPanel({ title, onClose, busy, floatingPortrait, children }: {
  title: string; onClose: () => void; busy?: boolean; floatingPortrait?: ReactNode; children: ReactNode;
}) {
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <div className="pointer-events-auto absolute inset-0 z-[65] flex items-center justify-center bg-black/45 px-4 py-3" data-interactive="true"
      onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <Dialog.Content aria-describedby={undefined} onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onPointerDownOutside={event => event.preventDefault()} onInteractOutside={event => event.preventDefault()}
        className="relative flex max-h-[88%] w-full max-w-[340px] flex-col overflow-visible rounded-2xl border border-[#ba9a54] bg-[#10291d] text-[#f6e0ac] shadow-2xl focus:outline-none">
        {floatingPortrait && <div data-testid="banker-floating-portrait" className="pointer-events-none absolute -left-2 -top-[76px] z-10 h-[142px] w-[108px] select-none">{floatingPortrait}</div>}
        <div className="min-h-0 touch-pan-y overflow-y-auto overscroll-contain p-3">
          <header className={"flex items-center gap-2 border-b border-[#ac8c48]/40 pb-2 " + (floatingPortrait ? "min-h-[66px] pl-[102px]" : "")}>
            <Dialog.Title className="min-w-0 flex-1 font-serif text-lg font-bold leading-tight text-[#ffe1a0]">{title}</Dialog.Title>
            <button type="button" aria-label="Close bank panel" disabled={busy} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-amber-100 disabled:opacity-40" onClick={onClose}><X size={19}/></button>
          </header>
          {children}
        </div>
      </Dialog.Content>
    </div>
  </Dialog.Root>;
}
