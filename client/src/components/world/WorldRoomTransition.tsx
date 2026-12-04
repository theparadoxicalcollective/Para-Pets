import { DoorOpen } from "lucide-react";

export default function WorldRoomTransition({ roomName, exteriorUrl, showingPreview, failed, onRetry }: {
  roomName: string; exteriorUrl?: string | null; showingPreview: boolean; failed: boolean; onRetry: () => void;
}) {
  if (showingPreview) return <div role="status" data-testid="world-room-transition"
    className="pointer-events-none absolute inset-x-0 top-[max(68px,calc(env(safe-area-inset-top)+60px))] z-20 flex justify-center">
    {failed
      ? <button type="button" onClick={onRetry} className="pointer-events-auto rounded-full border border-[#b99a4c]/65 bg-[#10271e]/95 px-4 py-2 text-xs text-[#ffe4a1]">Retry room details</button>
      : <span className="rounded-full border border-[#b99a4c]/65 bg-[#10271e]/95 px-4 py-2 text-xs text-[#ffe4a1]">Loading room details…</span>}
  </div>;

  return <div data-testid="world-room-transition" className="absolute inset-0 grid place-items-center overflow-hidden bg-[#0b2017] px-6 text-center text-[#ffe4a1]">
    {exteriorUrl && <img src={exteriorUrl} alt="" draggable={false} decoding="async"
      className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-30" />}
    <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent,#06130e_80%)]" />
    <div className="relative flex w-full max-w-xs flex-col items-center gap-4 rounded-3xl border border-[#b99a4c]/70 bg-[#10291e]/95 px-6 py-9 shadow-2xl">
      <DoorOpen aria-hidden="true" className="h-9 w-9 text-[#d9b868]" />
      <div role={failed ? "alert" : "status"}>
        <h2 className="font-fantasy text-2xl text-[#ffe4a1]">{roomName}</h2>
        <p className="mt-2 text-sm text-[#dac793]">{failed ? "The room artwork couldn’t load." : "Opening the door…"}</p>
      </div>
      {failed
        ? <button type="button" onClick={onRetry} className="rounded-full border border-[#b99a4c] bg-[#234633] px-5 py-2 text-sm">
            Try again
          </button>
        : <div aria-hidden="true" className="h-0.5 w-28 overflow-hidden rounded-full bg-[#d9b868]/25">
            <div className="h-full w-full bg-gradient-to-r from-transparent via-[#f4d887] to-transparent motion-safe:animate-pulse" />
          </div>}
    </div>
  </div>;
}
