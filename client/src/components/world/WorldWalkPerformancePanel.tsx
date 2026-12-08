import { useEffect, useRef } from "react";
import type { WorldWalkPerformance } from "@/lib/worldWalkPerformance";

/** Only mounted for ?walkPerf=1. The readout never owns movement or causes
 * React scenery commits; reload to start another sample. */
export default function WorldWalkPerformancePanel({ stats }: { stats: WorldWalkPerformance }) {
  const output = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    let last = "";
    const refresh = () => {
      const next = stats.summary();
      if (next !== last && output.current) {
        output.current.textContent = next;
        last = next;
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 500);
    return () => window.clearInterval(timer);
  }, [stats]);
  return <output ref={output} data-testid="world-walk-performance" aria-label="Walking performance diagnostics"
    className="absolute top-2 inset-x-2 z-[40] pointer-events-none whitespace-pre-wrap rounded bg-black/80 p-2 text-[10px] leading-tight text-amber-100" />;
}
