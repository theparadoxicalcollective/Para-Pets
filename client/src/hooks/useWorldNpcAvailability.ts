import { useEffect, useState } from "react";
import { worldNpcsAvailableAt } from "@shared/worlds/worldNpcAvailability";

/** For independently mounted NPC/quest overlays, share the World clock
 * boundaries and lifecycle refresh without running a lighting animation.
 * React bails out on unchanged booleans between dawn and dusk. */
export function useWorldNpcAvailability(timeZone?: string | null, enabled = true) {
  const [available, setAvailable] = useState(() => worldNpcsAvailableAt(new Date(), timeZone));
  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const clear = () => window.clearTimeout(timer);
    const sync = () => {
      clear();
      if (document.visibilityState === "hidden") return;
      setAvailable(worldNpcsAvailableAt(new Date(), timeZone));
      timer = window.setTimeout(sync, Math.max(10, 30_000 - Date.now() % 30_000));
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      clear();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, [timeZone, enabled]);
  return available;
}
