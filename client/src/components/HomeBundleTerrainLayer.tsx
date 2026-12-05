import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import PetParkTerrain from "@/components/PetParkTerrain";
import PetParkTerrainBrush from "@/components/PetParkTerrainBrush";
import { HOME_TERRAIN_HEIGHT, homeTerrainWorldWidth, type HomeTerrainTile } from "@shared/homeBundleTerrain";
import { isParkSoftPath, isParkStonePath, isParkWaterPath } from "@shared/petParkTerrainDetails";

const EMPTY: HomeTerrainTile[] = [];

/** A transparent ground-only layer over the actual Home artwork. The editor,
 * owner and visitor all use identical normalized coordinates and materials. */
export default function HomeBundleTerrainLayer({
  bundleId, panX, imgWidth, sceneHeight, admin = false, nightStrength = 0,
}: {
  bundleId: string; panX: number; imgWidth: number; sceneHeight: number;
  admin?: boolean; nightStrength?: number;
}) {
  const queryClient = useQueryClient();
  const queryKey = ["/api/house-bundles", bundleId, "terrain"] as const;
  const { data = EMPTY, isSuccess } = useQuery<HomeTerrainTile[]>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/house-bundles/${encodeURIComponent(bundleId)}/terrain`, { credentials: "include" });
      if (!res.ok) throw new Error("Unable to load Home terrain");
      const tiles = await res.json();
      if (!Array.isArray(tiles)) throw new Error("Invalid Home terrain response");
      return tiles;
    },
  });
  const layerRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [painting, setPainting] = useState(false);
  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const measure = () => setViewportWidth(layer.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(layer);
    return () => observer.disconnect();
  }, []);

  const terrain = useMemo(() => ({
    dirt: data.filter(tile => isParkSoftPath(tile.effectType)),
    stone: data.filter(tile => isParkStonePath(tile.effectType)),
    water: data.filter(tile => isParkWaterPath(tile.effectType)),
  }), [data]);
  const worldWidth = homeTerrainWorldWidth(imgWidth, sceneHeight);
  const scale = sceneHeight / HOME_TERRAIN_HEIGHT;
  const ready = viewportWidth > 0 && sceneHeight > 0 && Number.isFinite(worldWidth) && worldWidth >= 150 && worldWidth <= 20000;
  return <>
    <div ref={layerRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" style={{ zIndex: 2 }}>
      {ready && data.length > 0 && <PetParkTerrain transparentGround
        viewportWidth={viewportWidth} viewportHeight={sceneHeight}
        worldWidth={worldWidth} worldHeight={HOME_TERRAIN_HEIGHT}
        panX={panX} panY={0} scale={scale} waterNightStrength={nightStrength}
        dirtPatches={terrain.dirt} stonePatches={terrain.stone} waterPatches={terrain.water} />}
    </div>
    {admin && !painting && <button type="button" data-testid="home-paint-terrain"
      disabled={!ready || !isSuccess} onPointerDown={event => event.stopPropagation()}
      onClick={event => { event.stopPropagation(); setPainting(true); }}
      className="absolute left-3 min-h-10 rounded-full border border-[#b99a4c]/70 bg-[#10291d]/95 px-3 text-xs font-semibold text-[#f5d77b] disabled:opacity-50"
      style={{ zIndex: 33, top: "max(154px, calc(env(safe-area-inset-top, 0px) + 126px))" }}>
      Paint terrain
    </button>}
    {admin && painting && ready && <PetParkTerrainBrush homeBundleId={bundleId}
      viewportWidth={viewportWidth} viewportHeight={sceneHeight}
      worldWidth={worldWidth} worldHeight={HOME_TERRAIN_HEIGHT}
      sceneWidth={worldWidth * scale} sceneHeight={sceneHeight}
      panX={panX} panY={0} scale={scale} groundTheme="grass" raised={false}
      onSaved={() => { void queryClient.invalidateQueries({ queryKey }); }}
      onExit={() => setPainting(false)} />}
  </>;
}
