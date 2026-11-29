import WorldSceneRoamingArtwork from "@/components/WorldSceneRoamingArtwork";
import { worldEnemyPlacementView } from "@shared/worlds/worldEnemyPlacements";
import { worldRoomExitArtworkBox, worldRoomExitReachable, type WorldRoomExit } from "@shared/worlds/worldRoomExit";
import WorldSwimFish from "@/components/WorldSwimFish";
import type { WorldSwimScene } from "@shared/worlds/worldSwimAreas";
import { MiniPetArtwork, SceneCharacterMotionStyles, sceneNpcIdleClass } from "@/components/MiniPetRenderer";
import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useLocation, useSearch } from "wouter";
import { fetchAuthenticatedUser } from "@/lib/queryClient";
import { isJansonNpc, isRetiredWorldNpc } from "@shared/worlds/worldNpcNames";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import PetParkTerrainComponent from "@/components/PetParkTerrain";
import { worldWaterStyle } from "@/lib/petParkWaterTexture";
import PetParkTerrainDetail from "@/components/PetParkTerrainDetail";
import PetParkGardenMenu, { type GardenOwnedItem } from "@/components/PetParkGardenMenu";
import PetParkCropArtwork from "@/components/PetParkCropArtwork";
import PetParkWaterRefillPopup from "@/components/PetParkWaterRefillPopup";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import PetParkShopShelf from "@/components/PetParkShopShelf";
import { gardenCropArtPhase, gardenCropProgress, gardenItemNeedsRefill, gardenPlotIsTilled, type GardenPlayerState } from "@shared/garden";
import { HomeInteriorDarknessLayer } from "@/components/HomeInteriorEffect";
import { parkDepthIndex } from "@/lib/petParkDepth";
import { decorAllowsWalking, decorDrawDepth } from "@shared/decorSurface";
import { worldInteriorLights } from "@/lib/worldInteriorLighting";
import type { ParkEffectType } from "@shared/petParkEffects";
import { chooseNpcMessage, getNpcQuestAssociations, parseNpcMetadata } from "@/lib/npcMetadata";
import { ParkEffectVisual } from "@/components/ParkEffectVisual";
import WorldDecorEffects from "@/components/world-editor/WorldDecorEffects";
import { HomeOutdoorAtmosphereLayer as OutdoorAtmosphere, useHomeOutdoorLighting } from "@/components/HomeOutdoorAtmosphere";
import { parkOutdoorLightEffects, parkOutdoorFireflyFields } from "@shared/petParkAtmosphere";
import { parkOutdoorEffectOpacity, parkSceneDarkness } from "@/lib/parkSceneLighting";
import { worldGroundPalette, worldGroundRenderTheme } from "@/lib/worldGroundPalette";
import { isParkConnectedPath, isParkTerrainDetail, parkTerrainHeightRatio } from "@shared/petParkTerrainDetails";
import {
  worldEditorCameraGeometry, worldEditorClampCamera, worldEditorMinZoom, worldEditorZoomAnchorPan,
} from "@/lib/worldEditorCamera";
import { clampPlayerWorldZoom, PLAYER_WORLD_ZOOM_STEP } from "@shared/worlds/worldScenePublication";
import { worldSceneRotationCss, worldSceneRotatedSquareExtent } from "@shared/worlds/worldSceneContent";
import type { WorldSceneAsset, WorldSceneInteriorItem, WorldScenePlacement } from "@shared/worlds/worldSceneContent";
import { ELYSIAN_BAYOU_WORLD_ID, ELYSIAN_MIXING_TREE_HREF } from "@shared/worlds/elysianBayou";
import { resolveWorldSceneAction, resolveWorldSceneInteriorAction, type WorldSceneFishingAction } from "@shared/worlds/worldSceneActions";
import WorldSceneArtwork from "@/components/world/WorldSceneArtwork";
import { HOME_TOUCH_SURFACE_STYLE, homeCameraPointerDelta, observeHomeViewport, safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { playerWorldSceneQuery, playerWorldArtworkVisibility, playerWorldCullOrigin, PLAYER_WORLD_CULL_CELL, PLAYER_WORLD_CAMERA_PADDING, playerWorldCameraNeedsCommit, playerWorldCameraPreview, playerWorldCameraPreviewCoversViewport, PLAYER_WORLD_ZOOM_SETTLE_MS, playerWorldStableActorDepth, PLAYER_WORLD_INITIAL_ZOOM, playerWorldRoomCamera, type PlayerScene } from "@/lib/playerWorldScene";
import BeauPrizeWheelDialog from "@/components/world/BeauPrizeWheelDialog";
import { useWorldSceneBeauWheel } from "@/components/world/useWorldSceneBeauWheel";

import FloatingWalkJoystick, { FLOATING_WALK_JOYSTICK_SIZE, FLOATING_WALK_JOYSTICK_EDGE_GAP } from "@/components/FloatingWalkJoystick";
import PlayerCharacterRenderer from "@/components/PlayerCharacterRenderer";
import { fetchPlayerAvatar, playerAvatarQueryKey, wardrobeLayers, type PlayerAvatarState } from "@/lib/playerAvatarWardrobe";
import { usePetWalkController } from "@/hooks/usePetWalkController";
import { worldDoubleTap, worldJoystickCenter, worldJoystickHit, worldTapSlop, worldShortTap, worldPlacementLocal, worldTerrainHitIndex, type WorldEmptyTap } from "@/lib/worldSceneInput";
import { useWorldArtworkMasks } from "@/hooks/useWorldArtworkMasks";
import { WORLD_AVATAR_SIZE, WORLD_WALK_SPAWN, worldWalkBounds, worldWalkCameraPan, worldWalkCollision, worldWalkSpawn, worldWalkStep } from "@/lib/worldSceneWalk";

const WorldSceneSoulExchange = lazy(() => import("@/components/world/WorldSceneSoulExchange"));
const WorldSceneFishingDialog = lazy(() => import("@/components/world/WorldSceneFishingDialog"));
const SellFishPage = lazy(() => import("@/pages/SellFishPage"));

type Point = { x: number; y: number };
const WalkingCharacter = memo(PlayerCharacterRenderer);
const PetParkTerrain = memo(PetParkTerrainComponent);
const HomeOutdoorAtmosphereLayer = memo(OutdoorAtmosphere);

/** Player runtime, separate from admin editing. Garden actions use private player state.
 * All coordinates and terrain painting use the SAME ground/camera system as
 * World Editor. Legacy game locations retain their original stable IDs.
 */
export default function WorldScenePlayerPage({
  worldId, userId, focusJanson = false, onContentReady,
}: { worldId: string; userId?: string; focusJanson?: boolean; onContentReady?: () => void }) {
  const [, navigate] = useLocation();
  const search = useSearch();
  const queryClient = useQueryClient();
  const viewportRef = useRef<HTMLDivElement>(null);
  const artworkRef = useRef<HTMLDivElement>(null);
  const terrainMotionRef = useRef<HTMLDivElement>(null);
  const sceneMaskRef = useRef<SVGSVGElement>(null);
  const actorRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  // One authoritative world-space feet position. Walking never drives a
  // React render for each position sample; future followers can consume the
  // same resolved, collision-safe positions (rather than screen coordinates).
  const actorPosition = useRef<Point>(WORLD_WALK_SPAWN);
  const thumbOffset = useRef<Point>({ x: 0, y: 0 });
  const notified = useRef(false);
  // Start unmeasured instead of flashing a legacy phone-sized scene on
  // tablets; actual viewport dimensions come from this page's ResizeObserver.
  const [viewport, setViewport] = useState({ width: 1, height: 1 });
  const [zoom, setZoom] = useState(PLAYER_WORLD_INITIAL_ZOOM);
  const [pan, setPan] = useState<Point | null>(null);
  const points = useRef(new Map<number, Point>());
  const drag = useRef<{ id: number; x: number; y: number; pan: Point; walk: boolean; startedAt: number; receivedAt: number } | null>(null);
  const pinch = useRef<{ distance: number; zoom: number; center: Point; pan: Point; scale: number } | null>(null);
  const cameraFrame = useRef<number | null>(null);
  const zoomSettleTimer = useRef<number | null>(null);
  const latestCamera = useRef<{ pan: Point; zoom: number }>({ pan: {x: 0, y: 0}, zoom: PLAYER_WORLD_INITIAL_ZOOM });
  const displayedCamera = useRef(latestCamera.current);
  const requestedCamera = useRef<typeof latestCamera.current | null>(null);
  const gestureRect = useRef<DOMRect | null>(null);
  const moved = useRef(false);
  const touchTapPending = useRef(false);
  const [joystickCenter, setJoystickCenter] = useState<Point | null>(null);
  const joystickCenterRef = useRef<Point | null>(null);
  const setJoystick = useCallback((center: Point | null) => {
    joystickCenterRef.current = center;
    setJoystickCenter(center);
  }, []);
  const pendingEmptyTap = useRef<WorldEmptyTap | null>(null);
  const clearGesture = useCallback(() => {
    points.current.clear();
    drag.current = null;
    pinch.current = null;
    gestureRect.current = null;
    pendingEmptyTap.current = null;
    moved.current = true;
  }, []);
  const cancelCameraFrame = useCallback(() => {
    if (cameraFrame.current !== null) cancelAnimationFrame(cameraFrame.current);
    cameraFrame.current = null;
  }, []);
  const cancelZoomSettle = useCallback(() => {
    if (zoomSettleTimer.current !== null) window.clearTimeout(zoomSettleTimer.current);
    zoomSettleTimer.current = null;
  }, []);
  const joystickInset = FLOATING_WALK_JOYSTICK_SIZE / 2 + FLOATING_WALK_JOYSTICK_EDGE_GAP;
  const visibleJoystick = joystickCenter ? worldJoystickCenter(joystickCenter, viewport, joystickInset) : null;
  // Input reads the committed gesture state immediately, not a potentially
  // delayed React render of the popup.
  const liveJoystick = () => joystickCenterRef.current
    ? worldJoystickCenter(joystickCenterRef.current, viewport, joystickInset) : null;
  const [selectedNpc, setSelectedNpc] = useState<{ name: string; message: string } | null>(null);
  const { masks: artworkMasks, queue: queueArtworkMask, prune: pruneArtworkMasks, forTap: artworkMaskForTap } = useWorldArtworkMasks();
  const [inside, setInside] = useState<string | null>(null);
  const [selectedGardenPlotId, setSelectedGardenPlotId] = useState<string | null>(null);
  const [wateringGardenPlotId, setWateringGardenPlotId] = useState<string | null>(null);
  const [selectedWaterSourceId, setSelectedWaterSourceId] = useState<string | null>(null);
  const [fishingAction, setFishingAction] = useState<WorldSceneFishingAction | null>(null);
  const [fishMarketOpen, setFishMarketOpen] = useState(false);
  const marketUser = useQuery({
    queryKey: ["/api/auth/me"], enabled: fishMarketOpen, retry: false,
    queryFn: ({ signal }) => fetchAuthenticatedUser(signal),
  });

  const scene = useQuery<PlayerScene>({
    ...playerWorldSceneQuery(worldId),
    // Refresh saved admin changes while the player stays in the scene.
    refetchOnMount: true,
    refetchOnWindowFocus: true, refetchInterval: 20_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    cameraNeedsReset.current = true;
    setZoom(PLAYER_WORLD_INITIAL_ZOOM); setPan(null); setInside(null);
    setFishingAction(null); setFishMarketOpen(false);
    setSelectedGardenPlotId(null); setWateringGardenPlotId(null); setSelectedWaterSourceId(null);
    cancelCameraFrame(); cancelZoomSettle(); clearGesture(); notified.current = false;
    setJoystick(null);
  }, [worldId, cancelCameraFrame, cancelZoomSettle, clearGesture, setJoystick]);
  useEffect(() => () => { cancelCameraFrame(); cancelZoomSettle(); }, [cancelCameraFrame, cancelZoomSettle]);
  useEffect(() => {
    const target = viewportRef.current;
    if (!target) return;
    const resize = () => {
      const rect = target.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      setViewport(old => old.width === rect.width && old.height === rect.height
        ? old : { width: rect.width, height: rect.height });
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  // Janson and the quest log reuse the same fishing and market screens as
  // the published scene. Never swap in the original world map.
  useEffect(() => {
    if (worldId !== ELYSIAN_BAYOU_WORLD_ID) return;
    const market = () => { setFishingAction(null); setFishMarketOpen(true); };
    const fish = () => { setFishMarketOpen(false); setFishingAction("fishing-spot"); };
    window.addEventListener("para:open-fish-market", market);
    window.addEventListener("para:show-fishing-spots", fish);
    return () => {
      window.removeEventListener("para:open-fish-market", market);
      window.removeEventListener("para:show-fishing-spots", fish);
    };
  }, [worldId]);

  // Saved quest-log links and navigation from other pages open the same
  // in-scene dialog once. Consume just the action so closing is durable.
  useEffect(() => {
    if (worldId !== ELYSIAN_BAYOU_WORLD_ID) return;
    const params = new URLSearchParams(search);
    const market = params.get("openFishMarket") === "1";
    const fish = params.get("fishHint") === "1";
    if (!market && !fish) return;
    setFishingAction(market ? null : "fishing-spot");
    setFishMarketOpen(market);
    params.delete("openFishMarket");
    params.delete("fishHint");
    const remaining = params.toString();
    navigate(`/world/${worldId}${remaining ? `?${remaining}` : ""}`, { replace: true });
  }, [worldId, search, navigate]);

  const viewportReady = viewport.width > 1 && viewport.height > 1;
  const readyCallback = useRef(onContentReady);
  readyCallback.current = onContentReady;
  useEffect(() => {
    if (notified.current || (!scene.isError && (!scene.data || !viewportReady))) return;
    // Let the measured terrain and the initial visible artwork mount before
    // removing the overlay. Don't wait for distant images or a fixed timer.
    let nextFrame = 0;
    const frame = requestAnimationFrame(() => {
      nextFrame = requestAnimationFrame(() => {
        notified.current = true;
        readyCallback.current?.();
      });
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(nextFrame); };
  }, [worldId, scene.data, scene.isError, viewportReady]);
  const groundLevel = scene.data?.groundLevel ?? 1;
  const groundTheme = scene.data?.groundTheme ?? "grass";
  const minimum = worldEditorMinZoom(viewport.width, viewport.height, groundLevel);
  const safeZoom = clampPlayerWorldZoom(zoom, minimum);
  const camera = useMemo(() => worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, safeZoom),
    [viewport.width, viewport.height, groundLevel, safeZoom]);
  const initial = { x: -camera.limitX / 2, y: -camera.limitY / 2 };
  const actualPan = worldEditorClampCamera(pan ?? initial, camera, viewport);
  const cameraLayoutKey = `${worldId}:${viewport.width}:${viewport.height}:${groundLevel}`;
  const lastCameraLayout = useRef(cameraLayoutKey);
  const cameraNeedsReset = useRef(true);
  const renderedCamera = useRef({ pan: actualPan, zoom: safeZoom, geometry: camera, maskX: 0, maskY: 0 });
  // Reproject every world-space surface together. Pinching/scrolling does
  // not resize the React tree or request a new artwork variant each frame.
  // Only an exhausted overscan window or settled gesture needs new rasters.
  function paintCamera(next: { pan: Point; zoom: number }) {
    const rendered = renderedCamera.current;
    if (!playerWorldCameraPreviewCoversViewport(rendered, next, viewport)) return;
    const { ratio, dx, dy } = playerWorldCameraPreview(rendered, next);
    const pad = PLAYER_WORLD_CAMERA_PADDING;
    if (artworkRef.current) artworkRef.current.style.transform =
      `translate3d(${next.pan.x}px,${next.pan.y}px,0) scale(${ratio})`;
    if (terrainMotionRef.current) terrainMotionRef.current.style.transform =
      `translate3d(${dx + pad * (1 - ratio)}px,${dy + pad * (1 - ratio)}px,0) scale(${ratio})`;
    if (sceneMaskRef.current) {
      sceneMaskRef.current.style.transformOrigin = "0 0";
      sceneMaskRef.current.style.transform =
        `translate3d(${next.pan.x + rendered.maskX * ratio}px,${next.pan.y + rendered.maskY * ratio}px,0) scale(${ratio})`;
    }
    displayedCamera.current = next;
  }
  function commitCamera(next: { pan: Point; zoom: number }, settle = false) {
    paintCamera(next);
    const previewZoom = !settle && (pinch.current !== null || zoomSettleTimer.current !== null);
    // Compare against the outstanding request when React is still committing
    // it. A final reversal must replace that request, even if we returned
    // exactly to the previously rendered zoom.
    const anchor = requestedCamera.current ?? renderedCamera.current;
    if (playerWorldCameraNeedsCommit(anchor, next, viewport, previewZoom)) {
      requestedCamera.current = next;
      setPan(next.pan); setZoom(next.zoom);
    }
  }
  function finishCameraGesture() {
    cancelZoomSettle();
    cancelCameraFrame();
    commitCamera(latestCamera.current, true);
  }
  function paintActor(position: Point) {
    const node = actorRef.current;
    if (!node) return;
    const geometry = renderedCamera.current.geometry;
    node.style.transform = `translate3d(${position.x * geometry.sceneWidth}px,${position.y * geometry.sceneHeight}px,0) translate(-50%, -94%)`;
    const depth = String(playerWorldStableActorDepth(parkDepthIndex({
      yPct: position.y, worldHeight: geometry.worldHeight, kind: "pet", size: 0,
    }), sceneDepths));
    if (node.style.zIndex !== depth) node.style.zIndex = depth;
  }
  function paintThumb(offset: Point) {
    thumbOffset.current = offset;
    if (thumbRef.current) thumbRef.current.style.transform = `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`;
  }
  const avatarQuery = useQuery<PlayerAvatarState>({
    queryKey: playerAvatarQueryKey(userId ?? ""),
    queryFn: ({ signal }) => fetchPlayerAvatar(signal),
    enabled: !!userId,
    staleTime: 30_000,
    retry: 1,
    refetchOnMount: "always",
  });
  const avatar = userId && avatarQuery.data?.created && avatarQuery.data.base?.parts.length === 8
    ? avatarQuery.data : null;
  const equippedLayers = useMemo(() => avatar ? wardrobeLayers(avatar) : [], [avatar]);
  const lighting = useHomeOutdoorLighting("auto");
  const sceneContent = scene.data;
  const retiredNpcIds = useMemo(() => new Set((sceneContent?.npcs ?? []).filter(n => isRetiredWorldNpc(n.name)).map(n => n.id)), [sceneContent?.npcs]);
  const placements = useMemo(() => [
    ...(sceneContent?.placements ?? []).filter(p => p.kind !== "npc" || !retiredNpcIds.has(p.npcId ?? "")),
    ...(sceneContent?.enemyPlacements ?? []).map(p => worldEnemyPlacementView(p, worldId, groundLevel)),
  ], [sceneContent?.placements, retiredNpcIds, sceneContent?.enemyPlacements, worldId, groundLevel]);
  const enemiesById = useMemo(() => new Map((sceneContent?.enemies ?? []).map(enemy => [enemy.id, enemy])), [sceneContent?.enemies]);
  const renderPlacements = useMemo(() => placements.filter(p =>
    p.kind !== "terrain" || !isParkConnectedPath(p.effectType)), [placements]);
  const assetsById = useMemo(() => new Map((sceneContent?.assets ?? []).map(a => [a.id, a])),
    [sceneContent?.assets]);
  const sceneActions = useMemo(() => new Map(placements.flatMap(p => {
    const asset = assetsById.get(p.assetId ?? "");
    const action = p.worldId === worldId
      ? resolveWorldSceneAction(worldId, p.kind, asset?.imageUrl ? asset : null, p.effectType) : null;
    return action ? [[p.id, action] as const] : [];
  })), [worldId, placements, assetsById]);
  const hasHauntedSpin = [...sceneActions.values()].includes("beau-prize-wheel");
  const beauWheel = useWorldSceneBeauWheel(hasHauntedSpin);
  const miniPetsById = useMemo(() => new Map((sceneContent?.miniPets ?? []).map(pet => [pet.shopItemId, pet])), [sceneContent?.miniPets]);
  const npcsById = useMemo(() => new Map((sceneContent?.npcs ?? []).map(n => [n.id, n])),
    [sceneContent?.npcs]);
  const linkedById = useMemo(() => new Map((sceneContent?.linkedPages ?? []).map(p => [p.id, p])),
    [sceneContent?.linkedPages]);
  const legacyMounts = useMemo(() => {
    const result = new Map<string, string>();
    for (const placement of placements) {
      const legacyId = placement.kind === "npc"
        ? npcsById.get(placement.npcId ?? "")?.legacyLocationId : placement.legacyLocationId;
      if (legacyId && linkedById.get(legacyId)?.worldId === worldId && !result.has(legacyId))
        result.set(legacyId, placement.id);
    }
    return result;
  }, [placements, npcsById, linkedById, worldId]);
  const activeBuilding = placements.find(item => item.id === inside && item.kind === "building") ?? null;
  const activeAsset = activeBuilding?.assetId ? assetsById.get(activeBuilding.assetId) : null;
  const linkedPage = activeBuilding?.legacyLocationId ? linkedById.get(activeBuilding.legacyLocationId) : null;
  // Preserve authored room art and its day/night pair; linked art is a fallback.
  const interiorUrl = activeAsset?.interiorImageUrl ?? linkedPage?.bgUrl ?? null;

  const terrain = useMemo(() => ({
    dirt: placements.filter(p => p.kind === "terrain" && p.effectType === "dirt_path"),
    stone: placements.filter(p => p.kind === "terrain" && p.effectType === "stone_path"),
    water: placements.filter(p => p.kind === "terrain" && p.effectType === "water_path"),
  }), [placements]);
  const worldSize = useMemo(() => ({ width: camera.worldWidth, height: camera.worldHeight }),
    [camera.worldWidth, camera.worldHeight]);
  const bounds = useMemo(() => worldWalkBounds(worldSize), [worldSize]);
  const sceneDepths = useMemo(() => [...new Set(renderPlacements.flatMap(p => {
    if (p.kind === "effect" || p.kind === "terrain" || p.decorSurface === "ground") return [];
    return [parkDepthIndex({ kind: p.kind === "building" ? "building" : "item",
      yPct: p.yPct, worldHeight: worldSize.height, size: p.size, contact: .9 })];
  }))].sort((a, b) => a - b), [renderPlacements, worldSize.height]);
  const placementsById = useMemo(() => new Map(placements.map(p => [p.id, p])), [placements]);
  const terrainHit = useMemo(() => worldTerrainHitIndex(placements, worldSize), [placements, worldSize]);
  const blocked = useMemo(() => worldWalkCollision(placements, worldSize, p => {
    const url = assetsById.get(p.assetId ?? "")?.imageUrl;
    return url ? artworkMasks.current.get(url) : undefined;
  }), [placements, worldSize, assetsById]);
  const walkEnabled = !!(avatar && sceneContent && viewportReady && !activeBuilding &&
    !selectedGardenPlotId && !selectedWaterSourceId && !selectedNpc && !fishingAction && !fishMarketOpen &&
    !beauWheel.state && !beauWheel.isOpening);
  const walk = usePetWalkController({
    bounds, spawn: WORLD_WALK_SPAWN, speed: 1, enabled: walkEnabled, keyboardEnabled: false,
    renderMotion: false, onJoystickOffsetChange: paintThumb,
    resolveStep: (from, attempted) => worldWalkStep(from, attempted, worldSize, blocked),
    onPositionChange: position => {
      actorPosition.current = position;
      paintActor(position);
      const current = latestCamera.current;
      const geometry = current.zoom === renderedCamera.current.zoom ? renderedCamera.current.geometry
        : worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, current.zoom);
      const next = worldWalkCameraPan(position, current.pan, geometry, viewport);
      if (next.x === current.pan.x && next.y === current.pan.y) return;
      // Same animation tick as the character: don't queue a second camera RAF.
      latestCamera.current = { pan: next, zoom: current.zoom };
      commitCamera(latestCamera.current);
    },
  });
  // Closing or changing worlds cannot leave a captured walking pointer
  // active while the popup is hidden.
  useEffect(() => {
    if (joystickCenter === null) walk.stopMovement();
  }, [joystickCenter, worldId, walk.stopMovement]);
  const focusedJanson = useRef(false);
  const resetWalk = useRef(walk.resetPosition);
  resetWalk.current = walk.resetPosition;
  // Spawn once per account/world/ground size, not after live scene refetches.
  const spawnReady = !!(avatar && sceneContent && viewportReady);
  useEffect(() => {
    if (!spawnReady) return;
    const spawn = worldWalkSpawn(worldSize, blocked);
    resetWalk.current(spawn);
    const current = latestCamera.current;
    const geometry = worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, current.zoom);
    const next = { pan: worldWalkCameraPan(spawn, current.pan, geometry, viewport), zoom: current.zoom };
    latestCamera.current = next;
    setPan(next.pan);
    // The collision callback reads the latest loaded masks, but a live edit
    // must not teleport a player who is already in the world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId, userId, worldSize, spawnReady]);
  // Hub fishing opens the published map centered on the authored NPC, once
  // per entry. Wait for the normal avatar spawn so it cannot override this
  // camera position; do not recenter during drags or live scene refreshes.
  useEffect(() => {
    if (!focusJanson || worldId !== ELYSIAN_BAYOU_WORLD_ID) {
      focusedJanson.current = false;
      return;
    }
    if (focusedJanson.current || !viewportReady || !sceneContent || (userId && avatarQuery.isPending)) return;
    const janson = placements.find(p => {
      if (p.worldId !== worldId || p.kind !== "npc") return false;
      const npc = npcsById.get(p.npcId ?? "");
      return isJansonNpc(npc?.name);
    });
    if (!janson) return;
    focusedJanson.current = true;
    const current = latestCamera.current;
    const geometry = worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, current.zoom);
    const next = { pan: worldEditorClampCamera({
      x: viewport.width / 2 - janson.xPct * geometry.sceneWidth,
      y: viewport.height / 2 - janson.yPct * geometry.sceneHeight,
    }, geometry, viewport), zoom: current.zoom };
    cancelCameraFrame();
    latestCamera.current = next;
    setPan(next.pan);
  }, [focusJanson, worldId, viewportReady, sceneContent, userId, avatarQuery.isPending,
    placements, npcsById, viewport, groundLevel, cancelCameraFrame]);
  useEffect(() => {
    if (!walkEnabled) {
      setJoystick(null);
      clearGesture();
    }
  }, [walkEnabled, clearGesture, setJoystick]);
  useEffect(() => {
    const clear = () => {
      walk.stopMovement();
      if (pinch.current || zoomSettleTimer.current !== null) finishCameraGesture();
      clearGesture();
    };
    // Resize/rotation invalidates the old viewport-relative pointer origin.
    clear();
    const visibility = () => { if (document.hidden) clear(); };
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("blur", clear); document.removeEventListener("visibilitychange", visibility); };
  }, [viewport.width, viewport.height, walk.stopMovement, clearGesture]);
  // Keep the exact same Pet Park tools and private crop state, scoped by world.
  const gardenPrefix = `/api/worlds/${encodeURIComponent(worldId)}/garden`;
  const gardenKey = [gardenPrefix];
  const plotPlacements = useMemo(() => new Map(placements.filter(p =>
    p.kind === "terrain" && p.effectType === "garden_plot").map(p => [p.id, p])), [placements]);
  const hasGardenPlots = plotPlacements.size > 0;
  const garden = useQuery<GardenPlayerState>({
    queryKey: gardenKey, enabled: hasGardenPlots && !activeBuilding, staleTime: 5000,
    refetchOnMount: true, refetchOnWindowFocus: true,
    refetchInterval: selectedGardenPlotId ? 5000 : 30_000,
    refetchIntervalInBackground: false,
  });
  const inventory = useQuery<Array<GardenOwnedItem & { isRefillable?: boolean | null }>>({
    queryKey: ["/api/inventory"], enabled: !!(selectedGardenPlotId || selectedWaterSourceId), staleTime: 5000,
  });
  const savedPlots = useMemo(() => new Map((garden.data?.plots ?? []).map(plot => [plot.plotItemId, plot])), [garden.data?.plots]);
  const gardenCrops = useMemo(() => new Map((garden.data?.crops ?? []).map(crop => [crop.id, crop])), [garden.data?.crops]);
  const chosenPlot = selectedGardenPlotId && plotPlacements.has(selectedGardenPlotId)
    ? savedPlots.get(selectedGardenPlotId) : undefined;
  // Position the shared garden arc in viewport pixels, not scene coordinates.
  const gardenAnchor = chosenPlot ? (() => {
    const placement = plotPlacements.get(chosenPlot.plotItemId)!;
    const live = displayedCamera.current;
    const rendered = renderedCamera.current;
    const ratio = live.zoom / rendered.zoom;
    const plotX = live.pan.x + placement.xPct * rendered.geometry.sceneWidth * ratio;
    const plotY = live.pan.y + placement.yPct * rendered.geometry.sceneHeight * ratio;
    const side: "right" | "left" = plotX + 158 <= viewport.width ? "right" : "left";
    return { plotX, plotY, side,
      x: Math.max(6, Math.min(Math.max(6, viewport.width - 131), side === "right" ? plotX + 42 : plotX - 167)),
      y: Math.max(48, Math.min(Math.max(48, viewport.height - 224), plotY - 97)) };
  })() : null;
  const inventoryItems = inventory.data ?? [];
  const pails = inventoryItems.filter(item => item.type === "garden_tool" && item.specialType === "watering_pail");
  const invalidateGarden = () => {
    void queryClient.invalidateQueries({ queryKey: gardenKey });
    void queryClient.invalidateQueries({ queryKey: ["/api/inventory"] });
  };
  const atmospherePlacements = useMemo(() => renderPlacements.filter(p =>
    p.kind === "effect" || p.decorEffects.length > 0), [renderPlacements]);
  const cullX = playerWorldCullOrigin(actualPan.x);
  const cullY = playerWorldCullOrigin(actualPan.y);
  const sceneWindow = useMemo(() => ({
    x: -cullX - PLAYER_WORLD_CULL_CELL - PLAYER_WORLD_CAMERA_PADDING,
    y: -cullY - PLAYER_WORLD_CULL_CELL - PLAYER_WORLD_CAMERA_PADDING,
    width: viewport.width + 2 * (PLAYER_WORLD_CULL_CELL + PLAYER_WORLD_CAMERA_PADDING),
    height: viewport.height + 2 * (PLAYER_WORLD_CULL_CELL + PLAYER_WORLD_CAMERA_PADDING),
  }), [cullX, cullY, viewport.width, viewport.height]);
  // Synchronize the live transforms after a React anchor commit, asset
  // mount, or viewport/zoom change. Do not rewind a newer camera sample.
  useLayoutEffect(() => {
    const changed = lastCameraLayout.current !== cameraLayoutKey;
    lastCameraLayout.current = cameraLayoutKey;
    renderedCamera.current = { pan: actualPan, zoom: safeZoom, geometry: camera,
      maskX: Math.max(0, sceneWindow.x), maskY: Math.max(0, sceneWindow.y) };
    if (changed || cameraNeedsReset.current) {
      cameraNeedsReset.current = false;
      requestedCamera.current = null;
      latestCamera.current = { pan: actualPan, zoom: safeZoom };
      cancelCameraFrame();
      cancelZoomSettle();
    }
    if (requestedCamera.current?.zoom === safeZoom &&
        requestedCamera.current.pan.x === actualPan.x && requestedCamera.current.pan.y === actualPan.y)
      requestedCamera.current = null;
    displayedCamera.current = { pan: actualPan, zoom: safeZoom };
    paintCamera(latestCamera.current);
    paintActor(actorPosition.current);
    paintThumb(thumbOffset.current);
  });
  const atmosphereShape = useMemo(() => ({
    width: camera.sceneWidth, height: camera.sceneHeight, scale: camera.scale,
  }), [camera.sceneWidth, camera.sceneHeight, camera.scale]);
  // Lamps must cover the overscanned mask, so their list is stable within a
  // camera cell. Fireflies retain the existing cap, sampled at the cell center.
  const lights = useMemo(() => parkOutdoorLightEffects(atmospherePlacements, atmosphereShape,
    { x: -sceneWindow.x, y: -sceneWindow.y }, sceneWindow),
    [atmospherePlacements, atmosphereShape, sceneWindow]);
  const fireflies = useMemo(() => parkOutdoorFireflyFields(atmospherePlacements, atmosphereShape,
    { x: cullX + PLAYER_WORLD_CULL_CELL / 2, y: cullY + PLAYER_WORLD_CULL_CELL / 2 }, viewport),
    [atmospherePlacements, atmosphereShape, cullX, cullY, viewport]);

  function queueCamera(nextPan: Point, nextZoom: number) {
    const previous = latestCamera.current;
    if (previous.zoom === nextZoom && previous.pan.x === nextPan.x && previous.pan.y === nextPan.y) return;
    const next = { pan: nextPan, zoom: nextZoom };
    latestCamera.current = next;
    if (cameraFrame.current !== null) return;
    cameraFrame.current = requestAnimationFrame(() => {
      cameraFrame.current = null;
      commitCamera(latestCamera.current);
    });
  }
  function changeZoom(next: number, anchor: Point) {
    const current = latestCamera.current;
    const oldCamera = worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, current.zoom);
    const newZoom = clampPlayerWorldZoom(next, minimum);
    const nextCamera = worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, newZoom);
    queueCamera(worldEditorZoomAnchorPan(current.pan, oldCamera.scale, nextCamera.scale, anchor, nextCamera, viewport), newZoom);
  }
  const local = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = gestureRect.current ?? event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  function registerEmptyTap(event: ReactPointerEvent<HTMLDivElement>, point: Point, startedAt: number) {
    if (!walkEnabled) return;
    // Use browser input timestamps, not the time React gets to process
    // the event after a potentially expensive scenery/camera render.
    const tap = { ...point, at: event.timeStamp, startedAt, receivedAt: performance.now(), pointerType: event.pointerType };
    if (worldDoubleTap(pendingEmptyTap.current, tap)) {
      pendingEmptyTap.current = null;
      walk.stopMovement();
      setJoystick(joystickCenterRef.current ? null : worldJoystickCenter(point, viewport, joystickInset));
    } else pendingEmptyTap.current = tap;
  }
  function beginJoystick(event: ReactPointerEvent<HTMLDivElement>, center: Point) {
    const rect = gestureRect.current ?? event.currentTarget.getBoundingClientRect();
    if (!walk.onJoystickPointerDown(event, { x: rect.left + center.x, y: rect.top + center.y }, false)) return;
    // Commit the last queued exploration frame before walking owns camera
    // follow. A delayed drag/pinch RAF must never overwrite a walking frame.
    if (cameraFrame.current !== null || latestCamera.current.zoom !== renderedCamera.current.zoom) finishCameraGesture();
  }
  function onDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (zoomSettleTimer.current !== null) finishCameraGesture();
    // A new primary touch recovers from a missed release/system gesture.
    if (event.isPrimary && points.current.size) {
      walk.stopMovement();
      if (pinch.current) finishCameraGesture();
      clearGesture();
    }
    if (points.current.size >= 2) return;
    if (!points.current.size) {
      moved.current = false;
      gestureRect.current = event.currentTarget.getBoundingClientRect();
    }
    points.current.set(event.pointerId, local(event));
    const active = [...points.current.values()];
    const current = latestCamera.current;
    if (active.length === 1) {
      const point = active[0];
      // Decide the gesture owner ONCE at pointerdown. The joystick is a
      // small, explicitly enabled control; every other drag pans the room.
      const center = liveJoystick();
      const joystick = walkEnabled && worldJoystickHit(point, center, FLOATING_WALK_JOYSTICK_SIZE / 2);
      // Do not force a layout/alpha hit test at pointerdown: a drag should
      // begin instantly even over a dense scene. Only completed taps resolve
      // the artwork at the beginning and end of their stationary gesture.
      drag.current = { id: event.pointerId, x: point.x, y: point.y, pan: current.pan, walk: joystick,
        startedAt: event.timeStamp, receivedAt: performance.now() };
      pinch.current = null;
      // Capture immediately for touch (and joystick mouse) so culling or
      // nested artwork cannot steal a gesture. Mouse clicks retain native
      // focus; all actual pointer taps are resolved at release.
      if (event.pointerType !== "mouse" || joystick) safeSetPointerCapture(event.currentTarget, event.pointerId);
      if (joystick && center) beginJoystick(event, center);
      else walk.stopMovement();
    } else if (active.length === 2) {
      walk.stopMovement();
      pendingEmptyTap.current = null;
      drag.current = null;
      pinch.current = {
        distance: Math.max(1, Math.hypot(active[0].x - active[1].x, active[0].y - active[1].y)),
        zoom: current.zoom, pan: current.pan,
        scale: worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, current.zoom).scale,
        center: { x: (active[0].x + active[1].x) / 2, y: (active[0].y + active[1].y) / 2 },
      };
      moved.current = true;
      captureGesture(event.currentTarget);
    }
  }
  function captureGesture(target: HTMLDivElement) {
    for (const id of points.current.keys()) {
      try { if (!target.hasPointerCapture(id)) target.setPointerCapture(id); } catch {}
    }
  }
  function onMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!points.current.has(event.pointerId)) return;
    points.current.set(event.pointerId, local(event));
    const active = [...points.current.values()];
    if (active.length === 2 && pinch.current) {
      const distance = Math.hypot(active[0].x - active[1].x, active[0].y - active[1].y);
      const center = { x: (active[0].x + active[1].x) / 2, y: (active[0].y + active[1].y) / 2 };
      const newZoom = clampPlayerWorldZoom(pinch.current.zoom * distance / pinch.current.distance, minimum);
      const nextCamera = worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, newZoom);
      const ratio = nextCamera.scale / pinch.current.scale;
      moved.current = true;
      captureGesture(event.currentTarget);
      queueCamera(worldEditorClampCamera({
        x: center.x - (pinch.current.center.x - pinch.current.pan.x) * ratio,
        y: center.y - (pinch.current.center.y - pinch.current.pan.y) * ratio,
      }, nextCamera, viewport), newZoom);
      event.preventDefault();
    } else if (active.length === 1 && drag.current?.id === event.pointerId) {
      const dx = active[0].x - drag.current.x, dy = active[0].y - drag.current.y;
      if (drag.current.walk) {
        if (Math.hypot(dx, dy) < worldTapSlop(event.pointerType) && !moved.current) return;
        moved.current = true; pendingEmptyTap.current = null;
        if (walkEnabled) walk.onJoystickPointerMove(event);
        event.preventDefault();
        return;
      }
      if (Math.hypot(dx, dy) < worldTapSlop(event.pointerType) && !moved.current) return;
      moved.current = true; pendingEmptyTap.current = null;
      captureGesture(event.currentTarget);
      const current = latestCamera.current;
      const geometry = worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, current.zoom);
      const next = worldEditorClampCamera({
        x: drag.current.pan.x + dx, y: drag.current.pan.y + dy,
      }, geometry, viewport);
      // Rebase on the clamped position: reversing direction at a world edge
      // must move immediately instead of retracing discarded overscroll.
      drag.current = { ...drag.current, x: active[0].x, y: active[0].y, pan: next };
      queueCamera(next, current.zoom);
      event.preventDefault();
    }
  }
  function onEnd(event: ReactPointerEvent<HTMLDivElement>) {
    // Transferring touch capture emits bubbling lostpointercapture FROM
    // the artwork, not a cancelled gesture.
    if (event.type === "lostpointercapture" && event.target !== event.currentTarget) return;
    if (!points.current.delete(event.pointerId)) return;
    const release = local(event);
    const origin = drag.current;
    const tap = !moved.current && event.type === "pointerup" &&
      points.current.size === 0 && origin?.id === event.pointerId &&
      Math.hypot(release.x - origin.x, release.y - origin.y) < worldTapSlop(event.pointerType);
    // The controller already checks that this is its owning pointer.
    walk.onJoystickPointerUp(event);
    if (event.type !== "pointerup" || !tap) {
      moved.current = true; pendingEmptyTap.current = null;
    }
    const wasPinching = pinch.current !== null;
    pinch.current = null;
    if (wasPinching) finishCameraGesture();
    drag.current = null;
    if (points.current.size === 1) {
      // A remaining pinch finger can pan, but must lift and intentionally
      // touch the joystick again before it may move the character.
      const [id, position] = [...points.current][0];
      drag.current = { id, x: position.x, y: position.y, pan: latestCamera.current.pan,
        walk: false, startedAt: event.timeStamp, receivedAt: performance.now() };
    } else gestureRect.current = null;
    if (event.type === "pointerup") {
      // Resolve a genuine touch/mouse tap at the actual release point.
      // Suppress its native/compatibility click so it can't double-open an
      // action or click through a modal. Keyboard activation stays native.
      touchTapPending.current = true;
      if (tap && origin) {
        event.preventDefault();
        const shortTap = worldShortTap(origin.startedAt, event.timeStamp, performance.now() - origin.receivedAt);
        if (origin.walk) {
          // Taps on the enabled base have the SAME touch tolerance as taps
          // on the scene, so normal finger jitter cannot defeat hide/show.
          if (shortTap) registerEmptyTap(event, release, origin.startedAt);
          else pendingEmptyTap.current = null;
        } else {
          const hit = sceneHitAt(event.clientX, event.clientY, event.currentTarget);
          const rect = event.currentTarget.getBoundingClientRect();
          const startHit = Math.hypot(release.x - origin.x, release.y - origin.y) < 1
            ? hit : sceneHitAt(rect.left + origin.x, rect.top + origin.y, event.currentTarget);
          if (hit.placement && hit.placement.id === startHit.placement?.id) {
            pendingEmptyTap.current = null;
            activate(hit.placement);
          } else if (hit.empty && startHit.empty && shortTap) registerEmptyTap(event, release, origin.startedAt);
          else pendingEmptyTap.current = null;
        }
      }
    }
  }
  function worldPointAt(clientX: number, clientY: number, target: HTMLDivElement) {
    const rect = gestureRect.current ?? target.getBoundingClientRect();
    const live = displayedCamera.current;
    const rendered = renderedCamera.current;
    const ratio = live.zoom / rendered.zoom;
    return { x: (clientX - rect.left - live.pan.x) / (rendered.geometry.sceneWidth * ratio),
      y: (clientY - rect.top - live.pan.y) / (rendered.geometry.sceneHeight * ratio) };
  }
  function sceneHitAt(clientX: number, clientY: number, target: HTMLDivElement): {
    placement?: WorldScenePlacement; empty: boolean;
  } {
    const point = worldPointAt(clientX, clientY, target);
    // Captured pointerup must resolve at the actual release point. Transparent
    // padding of an interactive building is not a button; look through it
    // rather than accidentally opening a room or rejecting an empty double tap.
    const elements = document.elementsFromPoint(clientX, clientY);
    const seen = new Set<Element>();
    let insideViewport = false;
    for (const element of elements) {
      if (!target.contains(element)) {
        if (!insideViewport && element.closest("button, a, input, select, textarea, [data-interactive], [role=dialog]"))
          return { empty: false };
        continue;
      }
      insideViewport = true;
      const button = element.closest<HTMLButtonElement>("button[data-player-world-placement]");
      if (button) {
        if (seen.has(button)) continue;
        seen.add(button);
        const placement = placementsById.get(button.dataset.playerWorldPlacement ?? "");
        if (button.disabled || !placement) continue;
        if (placement.kind === "terrain") continue; // exact diamond below
        const url = assetsById.get(placement.assetId ?? "")?.imageUrl ?? npcsById.get(placement.npcId ?? "")?.imageUrl;
        const image = button.querySelector("img");
        // Invisible/unloaded art is not an interactive rectangle.
        if (url && (!image?.complete || !image.naturalWidth)) continue;
        const mask = url && image ? artworkMasks.current.get(url) ?? artworkMaskForTap(url, image) : undefined;
        const uv = worldPlacementLocal(placement, point, worldSize);
        if (mask && !mask.opaque(uv.x, uv.y)) continue;
        return { placement, empty: false };
      }
      if (element.closest("button, a, input, select, textarea, [data-interactive]")) return { empty: false };
    }
    if (!insideViewport) return { empty: false };
    const terrain = terrainHit(point);
    return terrain ? { placement: terrain, empty: false } : { empty: true };
  }
  function activate(item: WorldScenePlacement) {
    if (item.kind === "terrain" && item.effectType === "garden_plot") {
      setSelectedWaterSourceId(null);
      setSelectedGardenPlotId(item.id);
      return;
    }
    if ((item.kind === "decor" && item.isWaterSource) ||
        (item.kind === "terrain" && item.effectType === "water_path")) {
      setSelectedGardenPlotId(null);
      setSelectedWaterSourceId(item.id);
      return;
    }
    setSelectedGardenPlotId(null);
    const action = sceneActions.get(item.id);
    if (action === "mixing-tree") {
      navigate(ELYSIAN_MIXING_TREE_HREF);
      return;
    }
    if (action === "beau-prize-wheel") {
      void beauWheel.open();
      return;
    }
    if (action === "fishing-leaderboard" || action === "fishing-spot") {
      setFishingAction(action);
      return;
    }
    if (item.kind === "building") setInside(item.id);
    if (item.kind === "npc") {
      const npc = item.npcId ? npcsById.get(item.npcId) : null;
      if (!npc || isRetiredWorldNpc(npc.name)) return;
      if (worldId === ELYSIAN_BAYOU_WORLD_ID && isJansonNpc(npc.name)) {
        window.dispatchEvent(new Event("para:talk-janson"));
        return;
      }
      // Linked NPCs expose their original location mount for the existing
      // quest/dialogue overlays. If a quest overlay isn't ready yet, keep the
      // original interaction reachable without guessing a quest state.
      if (npc.legacyLocationId && getNpcQuestAssociations(npc.name, worldId).length) {
        navigate(`/world/${encodeURIComponent(worldId)}?questNpc=${encodeURIComponent(npc.legacyLocationId)}&returnWorld=${encodeURIComponent(worldId)}`);
        return;
      }
      const message = chooseNpcMessage(parseNpcMetadata(npc.specialSkill).messages,
        selectedNpc?.name === npc.name ? selectedNpc.message : null);
      if (message) setSelectedNpc({ name: npc.name, message });
    }
  }
  useEffect(() => setSelectedNpc(null), [worldId]);

  // The actual camera moves the single artwork layer every frame. Rebuild
  // its immutable children only when the overscanned camera cell, zoom,
  // authored data, or live interaction/effect state changes.
  const activateLatest = useRef(activate);
  activateLatest.current = activate;
  const placementArtwork = useMemo(() => {
    const cullViewport = { width: viewport.width + 2 * PLAYER_WORLD_CULL_CELL,
      height: viewport.height + 2 * PLAYER_WORLD_CULL_CELL };
    return renderPlacements.map(p => {
      const x = cullX + p.xPct * camera.sceneWidth + PLAYER_WORLD_CULL_CELL;
      const y = cullY + p.yPct * camera.sceneHeight + PLAYER_WORLD_CULL_CELL;
      const size = p.size * camera.scale;
      const height = p.kind === "terrain" ? size * parkTerrainHeightRatio(p.effectType) : size;
      const rotatedExtent = worldSceneRotatedSquareExtent(size, p.rotation);
      const { visible, nearby } = playerWorldArtworkVisibility(x, y, rotatedExtent, p.rotation ? rotatedExtent : height, cullViewport);
      // Attached glows and effects can extend beyond the artwork square.
      // Keep the original wider effect boundary so they don't pop out at
      // the edges of the viewport, while deferring distant raster art.
      const effectsNearby = (p.kind === "effect" || p.decorEffects.length > 0) &&
        x >= -size - PLAYER_WORLD_CAMERA_PADDING && x <= cullViewport.width + size + PLAYER_WORLD_CAMERA_PADDING &&
        y >= -size - PLAYER_WORLD_CAMERA_PADDING && y <= cullViewport.height + size + PLAYER_WORLD_CAMERA_PADDING;
      if (!nearby && !effectsNearby && p.kind !== "npc" && !p.legacyLocationId) return null;
      const asset = p.assetId ? assetsById.get(p.assetId) : null;
      const npc = p.npcId ? npcsById.get(p.npcId) : null;
      const miniPet = p.kind === "mini_pet" && p.miniPetId ? miniPetsById.get(p.miniPetId) : undefined;
      const enemy = p.kind === "enemy" && p.enemyId ? enemiesById.get(p.enemyId) : undefined;
      if (p.kind === "enemy" && !enemy) return null;
      const art = asset?.imageUrl ?? npc?.imageUrl ?? null;
      const action = sceneActions.get(p.id);
      const isGardenPlot = p.kind === "terrain" && p.effectType === "garden_plot";
      const savedPlot = isGardenPlot ? savedPlots.get(p.id) : undefined;
      const isWaterSource = p.kind === "decor" && p.isWaterSource;
      const isInteractive = p.kind === "building" || p.kind === "npc" || !!action || isGardenPlot || isWaterSource;
      const needsMask = isInteractive || p.kind === "building" ||
        (p.kind === "decor" && (!decorAllowsWalking(p) || p.decorSurface === "ground"));
      const legacyId = p.kind === "npc" ? npc?.legacyLocationId : p.legacyLocationId;
      // Portal mounts are the stable original location IDs used by Ginny,
      // Janson and their guide arrows. Keep only one mount per ID.
      const localLegacyId = legacyId && legacyMounts.get(legacyId) === p.id ? legacyId : null;
      return <div key={p.id}
        data-testid={localLegacyId ? `location-${localLegacyId}` : undefined}
        data-new-world-npc={localLegacyId && p.kind === "npc" ? "true" : undefined}
        data-new-world-janson={worldId === ELYSIAN_BAYOU_WORLD_ID && p.kind === "npc" && isJansonNpc(npc?.name) ? "true" : undefined}
        data-world-scene-action={action}
        data-world-enemy={enemy ? p.id : undefined}
        className="absolute pointer-events-none"
        style={{
          left: p.xPct * camera.sceneWidth, top: p.yPct * camera.sceneHeight, width: size, height,
          transform: `translate(-50%,-50%)${worldSceneRotationCss(p.rotation)}`,
          zIndex: p.kind === "effect" ? 12_000_000 : p.kind === "terrain" ? 1 : decorDrawDepth(p, parkDepthIndex({
            kind: p.kind === "building" ? "building" : "item", yPct: p.yPct,
            worldHeight: camera.worldHeight, size: p.size, contact: .9,
          }), 2),
          pointerEvents: "none",
        }}>
        <button type="button"
          data-testid={`player-new-world-object-${p.id}`}
          data-player-world-placement={p.id}
          disabled={!isInteractive}
          onClick={event => {
            event.stopPropagation();
            if (event.detail === 0) activateLatest.current(p);
          }}
          aria-label={isGardenPlot ? "Open Garden Plot" : isWaterSource ? "Water Source" : action === "fishing-spot" ? (worldId === ELYSIAN_BAYOU_WORLD_ID ? "Open Elysian Bayou fishing spot" : "Open Haunted Woods fishing spot") : asset?.name ?? npc?.name ?? miniPet?.name ?? enemy?.name ?? p.kind}
          className="absolute inset-0 h-full w-full border-0 bg-transparent p-0"
          style={{ pointerEvents: isInteractive ? "auto" : "none", touchAction: "none",
            clipPath: isGardenPlot ? "polygon(50% 0%,100% 50%,50% 100%,0% 50%)" : undefined }}>
        <span className="pointer-events-none absolute inset-0" style={{
          transform: p.flipped ? "scaleX(-1)" : undefined,
        }}>
          {nearby && (miniPet || enemy) && <WorldSceneRoamingArtwork id={p.id}
            xPct={p.xPct} yPct={p.yPct} size={p.size} worldWidth={camera.worldWidth} worldHeight={camera.worldHeight}
            flipped={p.flipped} animated={visible}>
            {miniPet ? <MiniPetArtwork pet={miniPet} scene worldRoam placementId={p.id} idleAnimation={p.idleAnimation} animated={visible} />
              : enemy && <WorldSceneArtwork imageUrl={enemy.imageUrl} cssSize={size} alt="" loading="lazy"
                className={`absolute inset-0 h-full w-full object-contain ${sceneNpcIdleClass("breath", visible)}`} draggable={false} />}
          </WorldSceneRoamingArtwork>}
          {nearby && art && <WorldSceneArtwork imageUrl={art} cssSize={size} alt=""
            loading="eager" fetchPriority={visible ? "auto" : "low"}
            data-world-collision-art={needsMask ? p.id : undefined}
            onLoad={event => {
              if (!needsMask || (!avatar && !isInteractive)) return;
              // Keep masks for placed artwork across camera culling. Evicting
              // an in-use mask would suddenly remove a real collision footprint.
              // Never retain decoded images or read canvas in a frame.
              queueArtworkMask(art, event.currentTarget);
            }}
            className={`absolute inset-0 w-full h-full object-contain ${npc ? sceneNpcIdleClass(p.idleAnimation, visible) : ""}`} draggable={false} />}
          {effectsNearby && (p.kind === "decor" || p.kind === "building") && <WorldDecorEffects effects={p.decorEffects}
            sunlightStrength={lighting.daylightStrength}
            nightStrength={lighting.nightStrength} fireflyStrength={lighting.fireflyStrength}
            lampStrength={lighting.lampStrength} reducedMotion={false} />}
          {effectsNearby && p.kind === "effect" && p.effectType && <span className="absolute inset-0" style={{
            opacity: parkOutdoorEffectOpacity(p.effectType, lighting.nightStrength, lighting.fireflyStrength, lighting.lampStrength),
          }}><ParkEffectVisual type={p.effectType as ParkEffectType} color={p.effectColor ?? undefined}
            reducedMotion={false} fireflyStrength={lighting.fireflyStrength} sceneFireflies /></span>}
          {nearby && p.kind === "terrain" && isParkTerrainDetail(p.effectType) &&
            <PetParkTerrainDetail type={p.effectType} tilled={isGardenPlot && !!savedPlot && gardenPlotIsTilled(savedPlot)} />}
        </span>
      </button>
      {nearby && action === "beau-prize-wheel" && beauWheel.freeSpinAvailable && <span
        className="beau-free-spin-indicator" data-testid="haunted-spin-free-indicator"
        aria-label="Beau has a free spin available"><span aria-hidden="true">!</span></span>}
      </div>;
    });
  }, [renderPlacements, assetsById, npcsById, miniPetsById, enemiesById, sceneActions, legacyMounts, savedPlots,
    cullX, cullY, viewport.width, viewport.height, camera.sceneWidth, camera.sceneHeight,
    camera.worldHeight, camera.worldWidth, camera.scale, !!avatar, lighting.daylightStrength, lighting.nightStrength,
    lighting.fireflyStrength, lighting.lampStrength, beauWheel.freeSpinAvailable]);

  useEffect(() => {
    // Drop masks only when the artwork is no longer used by any placement in
    // this world. Camera culling/zoom must never change known collision.
    const activeArt = new Set(placements.flatMap(p => {
      const url = assetsById.get(p.assetId ?? "")?.imageUrl ?? npcsById.get(p.npcId ?? "")?.imageUrl;
      return url ? [url] : [];
    }));
    pruneArtworkMasks(activeArt);
    if (!viewportRef.current) return;
    // Images may have loaded before the account's wardrobe query returned.
    for (const image of viewportRef.current.querySelectorAll<HTMLImageElement>("img[data-world-collision-art]")) {
      const placement = placementsById.get(image.dataset.worldCollisionArt ?? "");
      const url = assetsById.get(placement?.assetId ?? "")?.imageUrl ?? npcsById.get(placement?.npcId ?? "")?.imageUrl;
      if (url && image.complete && image.naturalWidth && !artworkMasks.current.has(url)) {
        queueArtworkMask(url, image);
      }
    }
  }, [avatar, assetsById, npcsById, placements, placementsById, pruneArtworkMasks, queueArtworkMask]);

  const cropArtwork = useMemo(() => (garden.data?.plots ?? []).map(plot => {
    const phase = gardenCropArtPhase(plot);
    if (!phase) return null;
    const crop = gardenCrops.get(plot.cropId ?? "");
    const image = crop?.images[phase];
    const placement = plotPlacements.get(plot.plotItemId);
    if (!image || !placement) return null;
    const size = placement.size * camera.scale;
    if (!playerWorldArtworkVisibility(cullX + PLAYER_WORLD_CULL_CELL + placement.xPct * camera.sceneWidth,
      cullY + PLAYER_WORLD_CULL_CELL + placement.yPct * camera.sceneHeight, size * 2, size * 2, sceneWindow).nearby) return null;
    return <PetParkCropArtwork key={plot.plotItemId + ":" + phase}
      image={image} xPct={placement.xPct} yPct={placement.yPct} size={placement.size} scale={camera.scale}
      zIndex={parkDepthIndex({ yPct: placement.yPct, worldHeight: camera.worldHeight, size: placement.size, kind: "item" })}
      placement={crop?.stagePlacements?.[phase]} progress={gardenCropProgress(plot, crop)}
      showWaterProgress={wateringGardenPlotId === plot.plotItemId} />;
  }), [garden.data?.plots, gardenCrops, plotPlacements, cullX, cullY, sceneWindow, camera.sceneWidth, camera.sceneHeight, camera.scale, camera.worldHeight, wateringGardenPlotId]);

  if (scene.isError && !scene.data) return <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#101b17] text-[#f5d78f] px-6 text-center"
    data-testid="player-new-world-error" role="alert">
    <p>{scene.error instanceof Error ? scene.error.message : "Could not load this world."}</p>
    <button onClick={() => navigate("/map")} className="border border-amber-600 rounded-lg px-4 py-2">Back to Map</button>
  </div>;

  return <div data-testid="player-new-world" data-world-water-style={worldWaterStyle(worldId)} data-has-haunted-spin={hasHauntedSpin ? "true" : undefined} className="relative w-full h-full overflow-hidden bg-[#08140d]"
    onPointerDownCapture={() => { touchTapPending.current = false; }}
    onKeyDownCapture={() => { touchTapPending.current = false; }}
    onMouseDownCapture={event => {
      // The original tap may have opened a room beneath the same screen
      // coordinate. Don't deliver its compatibility mouse event to that room.
      if (touchTapPending.current) { event.preventDefault(); event.stopPropagation(); }
    }}
    onClickCapture={event => {
      if (touchTapPending.current && event.detail !== 0) {
        touchTapPending.current = false;
        event.preventDefault(); event.stopPropagation();
      }
    }}>
    <SceneCharacterMotionStyles />
    <div ref={viewportRef} data-testid="player-new-world-viewport" data-quest-guide-pan-surface
      data-gameplay-touch-gesture="true"
      className="absolute inset-0 z-0 isolate overflow-hidden touch-none"
      style={HOME_TOUCH_SURFACE_STYLE}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onEnd}
      onPointerCancel={onEnd} onLostPointerCapture={onEnd}
      onPointerLeave={event => {
        if (points.current.has(event.pointerId) && !event.currentTarget.hasPointerCapture(event.pointerId)) onEnd(event);
      }}
      onWheel={event => {
        if (inside || walk.isJoystickActive || points.current.size) return;
        pendingEmptyTap.current = null;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        changeZoom(latestCamera.current.zoom + (event.deltaY < 0 ? PLAYER_WORLD_ZOOM_STEP : -PLAYER_WORLD_ZOOM_STEP),
          { x: event.clientX - rect.left, y: event.clientY - rect.top });
        cancelZoomSettle();
        zoomSettleTimer.current = window.setTimeout(finishCameraGesture, PLAYER_WORLD_ZOOM_SETTLE_MS);
      }}>
      {sceneContent && viewportReady && !activeBuilding && <>
        <div ref={terrainMotionRef} className="absolute pointer-events-none" style={{
          left: -PLAYER_WORLD_CAMERA_PADDING, top: -PLAYER_WORLD_CAMERA_PADDING, transformOrigin: "0 0",
          width: viewport.width + 2 * PLAYER_WORLD_CAMERA_PADDING, height: viewport.height + 2 * PLAYER_WORLD_CAMERA_PADDING }}>
        <PetParkTerrain cacheRasterTiles
          groundTheme={worldGroundRenderTheme(groundTheme)}
          groundPalette={worldGroundPalette(groundTheme)}
          waterStyle={worldWaterStyle(worldId)}
          viewportWidth={viewport.width + 2 * PLAYER_WORLD_CAMERA_PADDING} viewportHeight={viewport.height + 2 * PLAYER_WORLD_CAMERA_PADDING}
          worldWidth={camera.worldWidth} worldHeight={camera.worldHeight}
          scale={camera.scale} panX={actualPan.x + PLAYER_WORLD_CAMERA_PADDING} panY={actualPan.y + PLAYER_WORLD_CAMERA_PADDING}
          dirtPatches={terrain.dirt} stonePatches={terrain.stone} waterPatches={terrain.water} />
        </div>
        <div ref={artworkRef} data-testid="player-new-world-art" className="pointer-events-none absolute left-0 top-0 z-0"
          style={{ width: camera.sceneWidth, height: camera.sceneHeight, transformOrigin: "0 0", transform: `translate3d(${actualPan.x}px,${actualPan.y}px,0)` }}>
        <WorldSwimFish areas={sceneContent?.swimAreas} fish={sceneContent?.swimFish} buildingId={null} groundLevel={groundLevel}
          width={camera.sceneWidth} height={camera.sceneHeight} scale={camera.scale}
          panX={actualPan.x + PLAYER_WORLD_CAMERA_PADDING} panY={actualPan.y + PLAYER_WORLD_CAMERA_PADDING}
          viewportWidth={viewport.width + 2 * PLAYER_WORLD_CAMERA_PADDING} viewportHeight={viewport.height + 2 * PLAYER_WORLD_CAMERA_PADDING} />
        {placementArtwork}
        {avatar?.base && <div ref={actorRef} data-testid="player-world-avatar" className="world-scene-player-avatar absolute pointer-events-none"
          style={{ left: 0, top: 0,
            width: WORLD_AVATAR_SIZE * camera.scale, height: WORLD_AVATAR_SIZE * camera.scale,
            transform: `translate3d(${actorPosition.current.x * camera.sceneWidth}px,${actorPosition.current.y * camera.sceneHeight}px,0) translate(-50%, -94%)`, zIndex: playerWorldStableActorDepth(parkDepthIndex({
              yPct: actorPosition.current.y, worldHeight: camera.worldHeight, kind: "pet", size: 0,
            }), sceneDepths) }}>
          <div className="relative w-full h-full" style={{ transform: `scaleX(${walk.facingLeft ? -1 : 1})` }}>
            <WalkingCharacter parts={avatar.base.parts} clothingLayers={equippedLayers}
              skinTone={avatar.skinTone} topTucked={avatar.topTucked}
              motion={walk.isMoving ? "walk" : "idle"} ariaLabel="Your player character" />
          </div>
        </div>}
        {cropArtwork}
        </div>
        <div className="absolute inset-0 z-[14] pointer-events-none" data-testid="player-new-world-atmosphere">
          <HomeOutdoorAtmosphereLayer parkLampFalloff darkness={parkSceneDarkness(lighting.nightStrength)}
            nightStrength={lighting.nightStrength} lampStrength={lighting.lampStrength}
            effects={lights} fireflies={fireflies}
            sceneWindow={sceneWindow} sceneMaskRef={sceneMaskRef}
            fireflyStrength={lighting.fireflyStrength}
            panX={actualPan.x} panY={actualPan.y}
            imgWidth={camera.sceneWidth} sceneHeight={camera.sceneHeight}
            transitionMs={lighting.transitionMs} zIndex={2} />
        </div>
        {walkEnabled && visibleJoystick &&
          <div className="absolute inset-0 z-20 pointer-events-none"><FloatingWalkJoystick
            worldId={worldId} center={visibleJoystick} offset={thumbOffset.current} thumbRef={thumbRef} /></div>}
      </>}
    </div>
    <div className="absolute z-30 flex gap-2 items-center" style={{ left: "max(12px, env(safe-area-inset-left))", top: "max(16px, calc(env(safe-area-inset-top) + 8px))" }}>
      <button data-testid="player-new-world-back" type="button"
        onClick={() => navigate("/map")}
        className="touch-manipulation min-h-11 px-3 py-2 rounded-full border border-[#b99952] bg-[#081911e8] text-[#f5dc9e] text-sm">← Map</button>
    </div>
    {!avatar && avatarQuery.isError && !activeBuilding && <div role="status"
      className="absolute z-30 top-[max(64px,calc(env(safe-area-inset-top)+56px))] inset-x-3 flex justify-center pointer-events-none">
      <button type="button" className="pointer-events-auto rounded-lg border border-[#b99952] bg-[#143925] text-[#f4dda6] text-xs px-3 py-2"
        onClick={() => void avatarQuery.refetch()}>Could not load your character. Tap to retry.</button>
    </div>}
    {activeBuilding && <div className="absolute inset-0 z-40 flex flex-col bg-[#0b1714] text-[#f1d899]"
      style={{ pointerEvents: "none" }}>
      <ViewportModalPortal><div className="pointer-events-auto absolute inset-0 flex flex-col bg-[#0b1714] text-[#f1d899]"
      data-testid="player-new-world-building" data-gameplay-touch-gesture="true" role="dialog" aria-modal="true"
      aria-label={activeAsset?.name ?? linkedPage?.name ?? "Building"}>
      <div className="absolute inset-0">
        {interiorUrl ? <PlayerRoom key={activeBuilding.id + ":" + interiorUrl}
          imageUrl={interiorUrl}
          nightImageUrl={activeAsset?.interiorImageUrl ? activeAsset.nightInteriorImageUrl : null}
          worldId={worldId} building={activeBuilding} shopName={activeAsset?.name ?? linkedPage?.name ?? "Shop"}
          onClose={() => { touchTapPending.current = true; setInside(null); }}
          onTouchAction={() => { touchTapPending.current = true; }}
          exitSign={sceneContent?.exitSigns?.find(sign => sign.buildingId === activeBuilding.id)}
          hasLinkedPage={!!linkedPage}
          items={(sceneContent?.interiorItems ?? []).filter(item => item.buildingId === activeBuilding.id)}
          assets={assetsById} lighting={lighting} swimAreas={sceneContent?.swimAreas} swimFish={sceneContent?.swimFish} />
          : <><div className="flex items-center justify-center h-full">This room has no interior artwork yet.</div>
            <RoomExitFallback onClose={() => { touchTapPending.current = true; setInside(null); }} /></>}
      </div>
      {linkedPage && <button data-testid="player-new-world-enter-linked-page"
        type="button" className="touch-manipulation absolute inset-x-4 z-40 py-3 rounded-full bg-[#204d34] border border-[#b99952]" style={{ bottom: "max(16px, calc(env(safe-area-inset-bottom) + 8px))" }}
        onClick={() => navigate(`/world/${encodeURIComponent(linkedPage.worldId)}?legacyLocationId=${encodeURIComponent(linkedPage.id)}&returnWorld=${encodeURIComponent(worldId)}`)}>
        Enter {linkedPage.name}
      </button>}
    </div></ViewportModalPortal></div>}
    {selectedGardenPlotId && !activeBuilding && (chosenPlot && gardenAnchor ? <PetParkGardenMenu
      key={chosenPlot.plotItemId} plot={chosenPlot} anchor={gardenAnchor}
      crops={garden.data?.crops ?? []} inventory={inventoryItems} inventoryLoading={inventory.isFetching}
      actionUrlPrefix={gardenPrefix} onClose={() => setSelectedGardenPlotId(null)}
      onChanged={invalidateGarden} onWateringState={setWateringGardenPlotId} /> :
      <ViewportModalPortal blocking={false}><div role="status" className="pointer-events-none absolute inset-x-3 top-[28%] z-[76] flex justify-center">
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-[#c9a65e] bg-[#143925] p-2 text-xs text-[#f4dda6]">
          {garden.isLoading ? "Checking Garden Plot…" : garden.isError ? "Unable to load your garden." : "Garden Plot unavailable."}
          {garden.isError && <button type="button" onClick={() => void garden.refetch()}>Retry</button>}
          <button type="button" onClick={() => setSelectedGardenPlotId(null)} aria-label="Close garden">×</button>
        </div>
      </div></ViewportModalPortal>)}
    {selectedWaterSourceId && !activeBuilding && <ViewportModalPortal>
      <PetParkWaterRefillPopup key={selectedWaterSourceId} sourceId={selectedWaterSourceId}
        pails={pails} eligiblePails={pails.filter(gardenItemNeedsRefill)}
        inventoryLoading={inventory.isFetching} reduceMotion={false}
        refillPathPrefix={`/api/worlds/${encodeURIComponent(worldId)}/water-sources`}
        onClose={() => setSelectedWaterSourceId(null)}
        onRefilled={() => void queryClient.invalidateQueries({ queryKey: ["/api/inventory"] })} />
    </ViewportModalPortal>}
    {selectedNpc && <div className="absolute inset-x-6 bottom-7 z-30 rounded-xl border border-[#b99952] bg-[#122a20] p-4 text-[#f6da97]"
      role="dialog" aria-label={selectedNpc.name}>
      <div className="flex justify-between items-center">
        <span>{selectedNpc.name}</span>
        <button type="button" onClick={() => setSelectedNpc(null)} aria-label="Close NPC"
          className="px-3 py-1 border border-[#b99952] rounded-full">×</button>
      </div>
      <p className="text-sm mt-2">{selectedNpc.message}</p>
    </div>}
    {beauWheel.notice && <div role="status" className="pointer-events-none absolute inset-x-5 bottom-6 z-50 rounded-xl border border-[#b99952] bg-[#122a20]/95 p-3 text-center text-sm text-[#f6da97]">
      {beauWheel.notice}
    </div>}
    {beauWheel.state && <BeauPrizeWheelDialog state={beauWheel.state} onClose={beauWheel.close} onStateChange={beauWheel.onStateChange} />}
    {fishingAction && <Suspense fallback={<div role="status" className="absolute inset-0 z-50 grid place-items-center bg-black/75 text-amber-100">Opening fishing…</div>}>
      <WorldSceneFishingDialog worldId={worldId} action={fishingAction} onClose={() => setFishingAction(null)} />
    </Suspense>}
    {fishMarketOpen && <ViewportModalPortal>
      <Suspense fallback={<div role="status" className="absolute inset-0 grid place-items-center bg-black/75 text-amber-100">Opening fish market…</div>}>
        {marketUser.data ? <SellFishPage user={marketUser.data} worldId={worldId}
          onClose={() => setFishMarketOpen(false)}
          onUserUpdate={user => queryClient.setQueryData(["/api/auth/me"], user)} />
          : <div className="absolute inset-0 grid place-content-center gap-3 bg-black/90 text-amber-100">
            <p>{(marketUser.isError || (!marketUser.isPending && !marketUser.data)) ? "Could not open fish market." : "Opening fish market…"}</p>
            <button type="button" onClick={() => setFishMarketOpen(false)}>Close</button>
          </div>}
      </Suspense>
    </ViewportModalPortal>}
    {(scene.isLoading || !viewportReady) && <div className="absolute inset-0 z-50 bg-[#0a1811] flex items-center justify-center text-[#f5dc9e]">
      Loading world…
    </div>}
  </div>;
}


/** A single compact fallback, not a title bar, guarantees an exit in old
 * rooms, during artwork loading, and when an uploaded sign is off-screen. */
function RoomExitFallback({ onClose }: { onClose: () => void }) {
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  return <button type="button" aria-label="Close building" data-ios-edge-control="true"
    data-testid="player-new-world-close-building" data-room-exit-fallback="true"
    className="pointer-events-auto touch-manipulation absolute z-40 flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[#b99952] bg-[#122a20]/95 px-4 text-sm text-[#f1d899]"
    style={{ top: "max(12px, calc(env(safe-area-inset-top) + 8px))", right: "max(16px, env(safe-area-inset-right))" }}
    onPointerDown={event => { if (event.isPrimary) press.current = { id: event.pointerId, x: event.clientX, y: event.clientY }; }}
    onPointerCancel={() => { press.current = null; }}
    onPointerUp={event => {
      const start = press.current;
      press.current = null;
      if (event.pointerType === "mouse" || !event.isPrimary || start?.id !== event.pointerId ||
          Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 6 ||
          !event.currentTarget.contains(document.elementFromPoint(event.clientX, event.clientY))) return;
      event.preventDefault();
      onClose();
    }}
    onClick={onClose}>Exit</button>;
}

/** Match the authored room's natural aspect ratio and editor-relative 850px
 * size basis. A separate viewport keeps the room and UI above outdoor depth. */
function PlayerRoom({ worldId, imageUrl, nightImageUrl, building, shopName, onClose, onTouchAction, exitSign, hasLinkedPage, items, assets, lighting, swimAreas, swimFish }: Partial<WorldSwimScene> & {
  worldId: string; imageUrl: string; nightImageUrl: string | null; building: WorldScenePlacement; shopName: string;
  onClose: () => void;
  onTouchAction: () => void;
  exitSign?: WorldRoomExit;
  hasLinkedPage: boolean;
  items: WorldSceneInteriorItem[]; assets: Map<string, WorldSceneAsset>;
  lighting: ReturnType<typeof useHomeOutdoorLighting>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [ratio, setRatio] = useState<number | null>(null);
  const [center, setCenter] = useState({ x: .5, y: .5 });
  const [artError, setArtError] = useState(false);
  const [exitArtwork, setExitArtwork] = useState<{ url: string; aspect: number } | null>(null);
  const roomDrag = useRef<{ id: number; x: number; y: number; pan: Point; tapTarget: HTMLButtonElement | null } | null>(null);
  const roomMoved = useRef(false);
  const [soulStoneId, setSoulStoneId] = useState<string | null>(null);
  const soulStoneRef = useRef<HTMLButtonElement>(null);
  const soulStone = items.find(item => item.id === soulStoneId &&
    resolveWorldSceneInteriorAction(worldId, item.kind, assets.get(item.assetId ?? "")) === "soul-exchange");
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      // Measure the room's own coordinate plane, as in Pet Park and Home.
      // Pointer travel is converted into these local CSS dimensions.
      const width = node.clientWidth, height = node.clientHeight;
      if (width < 1 || height < 1) return;
      setViewport(old => old.width === width && old.height === height ? old : { width, height });
    };
    return observeHomeViewport(node, measure, "artwork-scene");
  }, []);
  const { width, height, pan } = playerWorldRoomCamera(viewport, ratio ?? 4 / 3, center);
  const ready = ratio !== null && viewport.width > 0 && viewport.height > 0;
  const exitAspect = exitArtwork?.url === exitSign?.imageUrl ? exitArtwork?.aspect : undefined;
  const exitBox = exitSign ? worldRoomExitArtworkBox(exitSign.size, width, exitAspect ?? 1) : null;
  const exitReachable = !!(ready && exitSign && exitAspect &&
    worldRoomExitReachable(exitSign, { width, height, pan }, viewport, exitAspect, hasLinkedPage ? 80 : 0));
  useEffect(() => { roomDrag.current = null; }, [viewport.width, viewport.height, ratio]);
  const endRoomDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.type === "lostpointercapture" && event.target !== event.currentTarget) return;
    const drag = roomDrag.current;
    if (drag?.id !== event.pointerId) return;
    roomDrag.current = null;
    if (event.type !== "pointerup") { roomMoved.current = true; return; }
    // Like outdoor interactions, resolve genuine touch taps at release.
    // A swipe starting on merchandise still pans, and only a tap that
    // ends on its original enabled button can open an action.
    const target = drag.tapTarget;
    if (!roomMoved.current && target && !target.disabled && event.pointerType !== "mouse" &&
        Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < worldTapSlop(event.pointerType) &&
        event.currentTarget.contains(target) &&
        target.contains(document.elementFromPoint(event.clientX, event.clientY))) {
      onTouchAction();
      event.preventDefault();
      target.click();
    }
  };
  const lights = worldInteriorLights(items, width, height);
  return <><div ref={ref} data-testid="player-new-world-room-viewport"
    data-gameplay-touch-gesture="true"
    className="pointer-events-auto absolute inset-0 overflow-hidden" style={HOME_TOUCH_SURFACE_STYLE}
    onPointerDown={event => {
      // React portal events (e.g. checkout) bubble here even though their DOM
      // is outside the room; they must never start or pan the room camera.
      if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
      if (!ready || soulStone || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
      roomMoved.current = false;
      const tapTarget = event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>("button:not(:disabled)") : null;
      roomDrag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, pan, tapTarget };
      // Match Pet Park: background gestures belong to the fixed room camera
      // from touch-down, not to a draggable image or a moving child.
      // The Soul Exchange stone uses the room's tap-versus-pan recognizer.
      // Capture its touch from the start so image decoding, iOS implicit
      // capture and small finger movements cannot swallow its release.
      const stoneTouch = event.pointerType !== "mouse" && tapTarget?.dataset.worldInteriorAction === "soul-exchange";
      if (stoneTouch || !(event.target instanceof Element && event.target.closest("button, a, input, select, textarea, [data-interactive]"))) {
        safeSetPointerCapture(event.currentTarget, event.pointerId);
      }
    }}
    onPointerMove={event => {
      const drag = roomDrag.current;
      if (drag?.id !== event.pointerId) return;
      const clientX = event.clientX - drag.x, clientY = event.clientY - drag.y;
      if (!roomMoved.current && Math.hypot(clientX, clientY) < worldTapSlop(event.pointerType)) return;
      roomMoved.current = true;
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) safeSetPointerCapture(event.currentTarget, event.pointerId);
      event.preventDefault();
      const { x: dx, y: dy } = homeCameraPointerDelta(clientX, clientY, event.currentTarget);
      const next = playerWorldRoomCamera(viewport, ratio ?? 4 / 3, {
        x: (viewport.width / 2 - drag.pan.x - dx) / width,
        y: (viewport.height / 2 - drag.pan.y - dy) / height,
      });
      roomDrag.current = { ...drag, x: event.clientX, y: event.clientY, pan: next.pan };
      setCenter({ x: (viewport.width / 2 - next.pan.x) / width,
        y: (viewport.height / 2 - next.pan.y) / height });
    }}
    onPointerUp={endRoomDrag} onPointerCancel={endRoomDrag} onLostPointerCapture={endRoomDrag}
    onClickCapture={event => {
      if (event.detail !== 0 && roomMoved.current && event.target instanceof Node &&
          event.currentTarget.contains(event.target)) {
        roomMoved.current = false; event.preventDefault(); event.stopPropagation();
      }
    }}>
    <div data-testid="player-new-world-interior" className="absolute left-0 top-0 overflow-hidden isolate"
      style={{ width, height, transform: `translate3d(${pan.x}px,${pan.y}px,0)`, visibility: ready ? "visible" : "hidden" }}>
      {viewport.width > 0 && viewport.height > 0 && <WorldSceneArtwork imageUrl={imageUrl} cssSize={Math.max(viewport.width, viewport.height)} alt="Building interior" draggable={false}
        className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        onArtworkError={() => setArtError(true)}
        onLoad={event => {
          setArtError(false);
          const image = event.currentTarget;
          if (image.naturalWidth && image.naturalHeight) setRatio(image.naturalWidth / image.naturalHeight);
        }} />}
      {ready && nightImageUrl && lighting.nightInteriorArtworkActive && <WorldSceneArtwork imageUrl={nightImageUrl} cssSize={Math.max(viewport.width, viewport.height)} alt="" aria-hidden="true"
        data-testid="player-new-world-interior-night" draggable={false} className="absolute inset-0 h-full w-full object-fill pointer-events-none select-none" />}
      {ready && <WorldSwimFish areas={swimAreas} fish={swimFish} buildingId={building.id} groundLevel={1}
        width={width} height={height} scale={width / 850} panX={pan.x} panY={pan.y}
        viewportWidth={viewport.width} viewportHeight={viewport.height} />}
      {ready && <HomeInteriorDarknessLayer darkness={building.interiorDarkness ?? 35}
        effects={lights} panX={0} imgWidth={width} sceneHeight={height}
        sunlightStrength={lighting.daylightStrength} keepMaskMounted transitionMs={0} zIndex={2} worldLampCutouts />}
      {ready && (["decor", "effect"] as const).map(kind => <div key={kind}
        className="absolute inset-0 pointer-events-none" style={{ zIndex: kind === "decor" ? 1 : 3 }}>
        {items.filter(item => item.kind === kind).map(item => {
          const asset = item.assetId ? assets.get(item.assetId) : null;
          const size = item.size * width / 850;
          const isSoulStone = resolveWorldSceneInteriorAction(worldId, item.kind, asset) === "soul-exchange";
          return <div key={item.id} data-testid={`player-new-world-interior-item-${item.id}`}
            className="absolute pointer-events-none" style={{
              left: item.xPct * width, top: item.yPct * height, width: size, height: size,
              transform: `translate(-50%,-50%)${worldSceneRotationCss(item.rotation)}${item.flipped ? " scaleX(-1)" : ""}`,
              zIndex: Math.round(item.yPct * 10000),
            }}>
            {size > 0 && asset && (isSoulStone ? <button type="button"
              ref={soulStoneId === item.id ? soulStoneRef : undefined}
              data-testid="world-soul-exchange-stone" data-world-interior-action="soul-exchange" aria-label="The Soul Exchange Stone"
              className="pointer-events-auto absolute inset-0 h-full w-full touch-none rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300"
              onClick={() => { if (!soulStone) setSoulStoneId(item.id); }}>
              <WorldSceneArtwork imageUrl={asset.imageUrl} cssSize={size} alt="" draggable={false} className="pointer-events-none h-full w-full select-none object-contain" />
            </button> : <WorldSceneArtwork imageUrl={asset.imageUrl} cssSize={size} alt="" draggable={false} className="h-full w-full object-contain" />)}
            {item.kind === "effect" && item.effectType && <span className="absolute inset-0"
              style={{ opacity: item.effectType === "warm_glow" ? lighting.daylightStrength : 1 }}>
              <ParkEffectVisual type={item.effectType as ParkEffectType} color={item.effectColor ?? undefined} reducedMotion={false} interior />
            </span>}
          </div>;
        })}
      </div>)}
      {ready && building.isShop && <PetParkShopShelf
        worldShop={{ worldId, name: shopName }} buildingId={building.id}
        itemIds={building.shopItemIds} placements={building.shopItemPlacements}
        canEditPark={false} imageWidth={width} imageHeight={height}
        showPicker={false} onShowPickerChange={() => {}} />}
      {exitSign && exitBox && <button type="button" data-testid="player-new-world-exit-sign"
        aria-label="Close building" disabled={!exitReachable} aria-hidden={!exitReachable}
        className="absolute pointer-events-auto touch-manipulation z-20 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
        style={{ left: exitSign.xPct * width, top: exitSign.yPct * height,
          width: exitBox.hitWidth, height: exitBox.hitHeight, transform: "translate(-50%,-50%)",
          visibility: exitAspect && ready ? "visible" : "hidden", pointerEvents: exitReachable ? "auto" : "none" }}
        onClick={onClose}>
        <img src={exitSign.imageUrl} alt="" draggable={false}
          className="pointer-events-none absolute left-1/2 top-1/2 max-w-none object-contain select-none"
          style={{ width: exitBox.width, height: exitBox.height, transform: "translate(-50%,-50%)" }}
          onLoad={event => {
            const image = event.currentTarget;
            if (image.naturalWidth && image.naturalHeight) setExitArtwork({ url: exitSign.imageUrl, aspect: image.naturalWidth / image.naturalHeight });
          }}
          onError={() => setExitArtwork(null)} />
      </button>}
    </div>
    {!ready && <div role={artError ? "alert" : "status"} className="absolute inset-0 grid place-items-center p-6 text-center text-[#f1d899]">
      {artError ? "Room artwork could not be loaded. Close and reopen the room." : "Loading room artwork…"}
    </div>}
    {soulStone && <Suspense fallback={<div role="status" className="pointer-events-none absolute inset-x-3 bottom-3 rounded-lg border border-[#b99952] bg-[#122a20]/95 p-3 text-center text-amber-100">Opening Soul Exchange…</div>}>
      <WorldSceneSoulExchange key={soulStone.id} stoneRef={soulStoneRef}
        geometryKey={`${width}:${height}:${pan.x}:${pan.y}:${soulStone.xPct}:${soulStone.yPct}:${soulStone.size}:${soulStone.rotation ?? 0}`}
        onTouchAction={onTouchAction} onClose={() => setSoulStoneId(null)} />
    </Suspense>}
  </div>
    {!exitReachable && <RoomExitFallback onClose={onClose} />}
  </>;
}
