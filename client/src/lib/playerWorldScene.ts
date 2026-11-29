import type { WorldSceneContent } from "@shared/worlds/worldSceneContent";
import type { WorldGroundTheme } from "@shared/worlds/worldGroundTheme";

export interface PlayerScene extends WorldSceneContent {
  groundLevel: number;
  groundTheme: WorldGroundTheme;
  linkedPages: Array<{ id: string; worldId: string; name: string; type: string; bgUrl: string | null }>;
  npcs: Array<{ id: string; name: string; imageUrl: string | null; specialSkill: string | null; legacyLocationId: string | null }>;
}

/** Prefetch and render share one cache key; the server still enforces world locks. */
export function playerWorldSceneQuery(worldId: string) {
  return {
    queryKey: ["/api/worlds", worldId, "player-scene"],
    queryFn: async ({ signal }: { signal?: AbortSignal }): Promise<PlayerScene> => {
      const response = await fetch("/api/worlds/" + encodeURIComponent(worldId) + "/player-scene", {
        credentials: "include", cache: "no-cache", signal,
      });
      if (!response.ok) throw new Error(response.status === 403 ? "Coming Soon" : "Could not load this world.");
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
export function playerWorldCameraPreviewCoversViewport(rendered: SceneCamera, next: SceneCamera, viewport: SceneViewport) {
  const { ratio, dx, dy } = playerWorldCameraPreview(rendered, next);
  const pad = PLAYER_WORLD_CAMERA_PADDING;
  return dx - pad * ratio <= 0 && dy - pad * ratio <= 0 &&
    dx + (viewport.width + pad) * ratio >= viewport.width &&
    dy + (viewport.height + pad) * ratio >= viewport.height;
}

export function playerWorldCameraNeedsCommit(rendered: SceneCamera, next: SceneCamera, viewport?: SceneViewport, previewZoom = false) {
  if (rendered.zoom !== next.zoom && previewZoom && viewport)
    return !playerWorldCameraPreviewCoversViewport(rendered, next, viewport);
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
