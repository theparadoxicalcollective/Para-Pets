import type { WorldEntryPoint } from "@shared/worlds/worldEntryPoint";
import type { WorldSceneContent } from "@shared/worlds/worldSceneContent";
import type { WorldGroundTheme } from "@shared/worlds/worldGroundTheme";

export interface PlayerScene extends WorldSceneContent {
  attractionDimmer?: number;
  holidayEvent?: import("@shared/worlds/holidayEvent").HolidayEventStatus;
  lonelleQuest?: import("@shared/worlds/lonelleQuest").LonelleQuestView;
  entryPoint?: WorldEntryPoint;
  groundLevel: number;
  groundTheme: WorldGroundTheme;
  linkedPages: Array<{ id: string; worldId: string; name: string; type: string; bgUrl: string | null }>;
  npcs: Array<{ id: string; name: string; imageUrl: string | null; specialSkill: string | null; legacyLocationId: string | null }>;
}

/** Prefetch and render share one cache key; the server still enforces world locks. */
export function playerWorldSceneQuery(worldId: string, userId?: string) {
  return {
    queryKey: ["/api/worlds", worldId, "player-scene", userId ?? "anonymous"],
    queryFn: async ({ signal }: { signal?: AbortSignal }): Promise<PlayerScene> => {
      const response = await fetch("/api/worlds/" + encodeURIComponent(worldId) + "/player-scene", {
        credentials: "include", cache: "no-store", signal,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message === "This event has ended" || body?.message === "This event is not open yet" ? body.message : response.status === 403 ? "Coming Soon" : "Could not load this world.");
      }
      return response.json();
    },
    staleTime: 10_000,
    retry: 1,
  };
}

/** Start slightly wider for players; the editor and Pet Park keep their own
 * camera defaults. The existing cover floor can still override this value. */
export const PLAYER_WORLD_INITIAL_ZOOM = 0.9;

/** Small overscan starts adjacent images before panning reveals them.
 * Keep legacy quest mounts separate from raster/effect visibility. */
export function playerWorldArtworkVisibility(
  x: number, y: number, width: number, height: number,
  viewport: { width: number; height: number },
) {
  const intersects = (margin: number) => x + width / 2 >= -margin && x - width / 2 <= viewport.width + margin &&
    y + height / 2 >= -margin && y - height / 2 <= viewport.height + margin;
  return { visible: intersects(0), nearby: intersects(PLAYER_WORLD_CAMERA_PADDING) };
}


/** The artwork layer only needs a new visible set after crossing a small
 * camera cell. Expand the culling window by the cell on EVERY side so
 * panning inside a cell never reveals unmounted scenery. */
export const PLAYER_WORLD_CULL_CELL = 96;
export function playerWorldCullOrigin(pan: number) {
  return Math.floor(pan / PLAYER_WORLD_CULL_CELL) * PLAYER_WORLD_CULL_CELL;
}

/** Cover the viewport without stretching the original image. Landscape
 * rooms pan horizontally; tall artwork on wide tablets can pan vertically.
 * The normalized center survives device rotation. */
export function playerWorldRoomCamera(
  viewport: { width: number; height: number }, aspect: number,
  center = { x: .5, y: .5 },
) {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 4 / 3;
  const height = Math.max(viewport.height, viewport.width / ratio);
  const width = height * ratio;
  const clamp = (pan: number, screen: number, art: number) => Math.min(0, Math.max(screen - art, pan));
  return {
    width, height,
    pan: {
      x: clamp(viewport.width / 2 - center.x * width, viewport.width, width),
      y: clamp(viewport.height / 2 - center.y * height, viewport.height, height),
    },
  };
}

/** Keep continuous camera movement compositor-only between spatial commits.
 * Extra pixels cover both normal movement and a delayed React commit. */
export const PLAYER_WORLD_CAMERA_COMMIT_DISTANCE = 96;
export const PLAYER_WORLD_CAMERA_PADDING = 128;
export const PLAYER_WORLD_ZOOM_SETTLE_MS = 150;
type ScenePoint = { x: number; y: number };
type SceneCamera = { pan: ScenePoint; zoom: number };
type SceneViewport = { width: number; height: number };

/** Reproject a rendered screen coordinate onto the live camera. The same
 * uniform affine transform aligns terrain, artwork, actors and lamp masks;
 * the viewport HUD and joystick must stay outside this transform. */
export function playerWorldCameraPreview(rendered: SceneCamera, next: SceneCamera) {
  const ratio = next.zoom / rendered.zoom;
  return { ratio, dx: next.pan.x - rendered.pan.x * ratio, dy: next.pan.y - rendered.pan.y * ratio };
}

/** An overscanned anchor can preview zooming in cheaply. Zooming out or a
 * combined pinch/pan may expose scenery outside its cache; in that case
 * refresh the anchor rather than displaying blank terrain/missing objects. */
export function playerWorldCameraPreviewCoversViewport(rendered: SceneCamera, next: SceneCamera, viewport: SceneViewport, margin = 0) {
  const { ratio, dx, dy } = playerWorldCameraPreview(rendered, next);
  const pad = PLAYER_WORLD_CAMERA_PADDING;
  return dx - pad * ratio <= -margin && dy - pad * ratio <= -margin &&
    dx + (viewport.width + pad) * ratio >= viewport.width + margin &&
    dy + (viewport.height + pad) * ratio >= viewport.height + margin;
}

export function playerWorldCameraNeedsCommit(rendered: SceneCamera, next: SceneCamera, viewport?: SceneViewport, previewZoom = false) {
  if (rendered.zoom !== next.zoom && previewZoom && viewport)
    // Keep painting the old raster while React prepares its replacement.
    return !playerWorldCameraPreviewCoversViewport(rendered, next, viewport,
      PLAYER_WORLD_CAMERA_PADDING - PLAYER_WORLD_CAMERA_COMMIT_DISTANCE);
  return rendered.zoom !== next.zoom ||
    Math.max(Math.abs(rendered.pan.x - next.pan.x), Math.abs(rendered.pan.y - next.pan.y)) >= PLAYER_WORLD_CAMERA_COMMIT_DISTANCE;
}

/** The actor only needs a new stacking value when it crosses a real scenery
 * depth. This avoids resorting hundreds of scene layers on every footstep. */
export function playerWorldStableActorDepth(depth: number, sortedDepths: readonly number[]) {
  let lo = 0, hi = sortedDepths.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sortedDepths[mid] <= depth) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return sortedDepths.length ? sortedDepths[0] - 1 : 5_000_000;
  return Math.min(sortedDepths[lo - 1] + 1, (sortedDepths[lo] ?? Infinity) - 1);
}

/** Index the immutable outdoor placements once in authored coordinates.
 * Queries are conservative: rotated art and effects retain their full
 * extents, and NPC/legacy portal anchors remain mounted for quests even
 * when their raster is offscreen. Stable original order preserves ties. */
export function playerWorldPlacementIndex(placements: readonly import("@shared/worlds/worldSceneContent").WorldScenePlacement[],
  world: {width:number;height:number}) {
  const CELL=384;
  type Entry={index:number;left:number;right:number;top:number;bottom:number};
  const cells=new Map<string,Entry[]>();
  const anchors=new Set<number>();
  for(const [index,p] of placements.entries()){
    if(p.kind==="npc"||p.legacyLocationId) anchors.add(index);
    const angle=(p.rotation??0)*Math.PI/180;
    const radius=Math.max(p.size*(Math.abs(Math.cos(angle))+Math.abs(Math.sin(angle)))/2,
      p.kind==="effect"||p.decorEffects.length ? p.size : 0);
    const x=p.xPct*world.width,y=p.yPct*world.height;
    const entry={index,left:x-radius,right:x+radius,top:y-radius,bottom:y+radius};
    for(let cx=Math.floor(entry.left/CELL);cx<=Math.floor(entry.right/CELL);cx++)
      for(let cy=Math.floor(entry.top/CELL);cy<=Math.floor(entry.bottom/CELL);cy++){
        const key=cx+":"+cy,bucket=cells.get(key);
        if(bucket)bucket.push(entry);else cells.set(key,[entry]);
      }
  }
  return (window:{left:number;right:number;top:number;bottom:number})=>{
    const picked=new Set(anchors);
    for(let cx=Math.floor(window.left/CELL);cx<=Math.floor(window.right/CELL);cx++)
      for(let cy=Math.floor(window.top/CELL);cy<=Math.floor(window.bottom/CELL);cy++)
        for(const p of cells.get(cx+":"+cy)??[])
          if(p.left<=window.right&&p.right>=window.left&&p.top<=window.bottom&&p.bottom>=window.top)
            picked.add(p.index);
    return [...picked].sort((a,b)=>a-b).map(i=>placements[i]);
  };
}
