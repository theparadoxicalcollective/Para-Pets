import { buildingMiniGameActivity } from "@shared/worlds/worldSceneActions";
import { applyAttractionDimmer } from "@/lib/homeOutdoorLighting";
import HolidayEventAdminControls from "@/components/world-editor/HolidayEventAdminControls";
import { attractionSceneId, parseAttractionSceneId, worldSceneMaxGroundLevel } from "@shared/worlds/worldAttractions";
import { hatcherySpots } from "@shared/worlds/worldHatchery";
import { worldDoorTarget, buildingWorldDoorFit, isRoomDoor, roomDoorImage } from "@shared/worlds/worldDoors";
import WorldCostumeBedArtwork from "@/components/world/WorldCostumeBedArtwork";
import { useHatcheryNpcSettings } from "@/components/world-editor/WorldHatcheryNpcControls";
import { useCostumeShopSettings } from "@/components/world-editor/WorldCostumeShopControls";
import { isSelectPetButton, moveCostumeBar, DEFAULT_COSTUME_BAR_POSITION, type CostumeBarConfig, type CostumeBedConfig } from "@shared/worlds/worldCostumeShop";
import { positionRoomButton, type RoomButton } from "@shared/worlds/worldRoomButtons";
import type { BankerPosition } from "@shared/worlds/worldBanks";
import WorldCostumeBarHud from "@/components/world/WorldCostumeBarHud";
import WorldSelectPetCircle from "@/components/world/WorldSelectPetCircle";
import { useWorldRoomLayoutDrag } from "@/components/world-editor/useWorldRoomLayoutDrag";
import WorldBankerArtwork from "@/components/world/WorldBankerArtwork";
import WorldBankerPlacementEditor from "@/components/world-editor/WorldBankerPlacementEditor";
import { useAdminWorldBank } from "@/lib/worldBankApi";
import { isRetiredWorldNpc } from "@shared/worlds/worldNpcNames";
import { DEFAULT_BANKER_PLACEMENT } from "@shared/worlds/worldBanks";
import WorldRoomButtonEditor from "@/components/world-editor/WorldRoomButtonEditor";
import { worldQuestItemPlacementView } from "@shared/worlds/worldQuestItems";
import DecorSwimFish from "@/components/DecorSwimFish";
import EnemyPartArtwork from "@/components/EnemyPartArtwork";
import WorldSceneRoamingArtwork from "@/components/WorldSceneRoamingArtwork";
import { worldEnemyPlacementView } from "@shared/worlds/worldEnemyPlacements";
import WorldSwimFish from "@/components/WorldSwimFish";
import SceneRoamEditor from "@/components/SceneRoamEditor";
import SceneRoamArtwork from "@/components/SceneRoamArtwork";
import WorldFishEditor from "@/components/world-editor/WorldFishEditor";
import { MiniPetArtwork, SceneCharacterMotionStyles, sceneNpcIdleClass } from "@/components/MiniPetRenderer";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useLocation, useSearch } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import PetParkTerrain from "@/components/PetParkTerrain";
import { worldWaterStyle } from "@/lib/petParkWaterTexture";
import PetParkTerrainDetail from "@/components/PetParkTerrainDetail";
import { ParkEffectVisual } from "@/components/ParkEffectVisual";
import BeauPrizeWheelDialog from "@/components/world/BeauPrizeWheelDialog";
import { useWorldSceneBeauWheel } from "@/components/world/useWorldSceneBeauWheel";
import { isWorldEditorDoubleTap, worldEditorAttachedPage, worldEditorLegacyPagePath, type WorldEditorTap } from "@/lib/worldEditorPageGesture";
import WorldBuildingTrailEditor, { type TrailEditMode } from "@/components/world-editor/WorldBuildingTrailEditor";
import { BuildingTrailArtwork } from "@/components/world/WorldHatchery.Trail";
import { WORLD_BUILDING_TRAIL_MAX_POINTS, type WorldBuildingTrail } from "@shared/worlds/worldSceneBuildingTrails";
import WorldEntryMarker from "@/components/world-editor/WorldEntryMarker";
import { DEFAULT_WORLD_ENTRY_POINT, type WorldEntryPoint } from "@shared/worlds/worldEntryPoint";
import WorldSceneControls from "@/components/world-editor/WorldSceneControls";
import { useWorldLegacyPages } from "@/components/world-editor/WorldLegacyPagePicker";
import { useWorldNpcCatalog } from "@/components/world-editor/WorldNpcCatalog";
import WorldTerrainBrush from "@/components/world-editor/WorldTerrainBrush";
import WorldDecorEffects from "@/components/world-editor/WorldDecorEffects";
import WorldShopShelf from "@/components/world-editor/WorldShopShelf";
import { HomeOutdoorAtmosphereLayer, useHomeOutdoorLighting } from "@/components/HomeOutdoorAtmosphere";
import { HomeInteriorDarknessLayer } from "@/components/HomeInteriorEffect";
import WorldInteriorNightArtwork from "@/components/world/WorldInteriorNightArtwork";
import { parkOutdoorLightEffects, parkOutdoorFireflyFields } from "@shared/petParkAtmosphere";
import { parkOutdoorEffectOpacity, parkSceneDarkness } from "@/lib/parkSceneLighting";
import { worldInteriorLights } from "@/lib/worldInteriorLighting";
import {
  worldEditorCameraGeometry, worldEditorClampZoom, worldEditorMinZoom,
  worldEditorClampCamera, worldEditorZoomAnchorPan,
} from "@/lib/worldEditorCamera";
import { worldEditorInteriorCamera, interiorCameraCenterX } from "@/lib/worldEditorInteriorCamera";
import { PARK_GROUND_PALETTES } from "@/lib/petParkGroundPalette";
import { parkDepthIndex } from "@/lib/petParkDepth";
import { decorDrawDepth, decorRole } from "@shared/decorSurface";
import { parkImageHitAt } from "@/lib/petParkImageHit";
import { pickParkAdminArtwork } from "@/lib/petParkAdminSelection";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { parkBrushWorldPoint } from "@/lib/petParkTerrainBrush";
import { isParkSoftPath, isParkStonePath, isParkWaterPath, isParkConnectedPath, isParkTerrainDetail, parkTerrainHeightRatio } from "@shared/petParkTerrainDetails";
import type { WorldGroundTheme } from "@shared/worlds/worldGroundTheme";
import { worldGroundPalette, worldGroundRenderTheme } from "@/lib/worldGroundPalette";
import type { ParkEffectType } from "@shared/petParkEffects";

import { worldSceneRotationCss, worldSleepSpots, worldMiniPetSleeping } from "@shared/worlds/worldSceneContent";
import type {
  WorldSceneContent, WorldSceneInteriorItem, WorldScenePlacement,
} from "@shared/worlds/worldSceneContent";
import { getWorldDefinition } from "@shared/worlds/worldRegistry";
import {
  defaultWorldSceneDraft, isEditableWorldSceneId,
  type WorldSceneDraft, type WorldSceneDraftSettings,
} from "@shared/worlds/worldSceneDraft";

/**
 * One independent admin World Editor across all registered realms.
 * Reuses camera and painterly ground math, not the Pet Park editor or APIs.
 * The editor remains admin-only. Saved scene edits are visible to players
 * automatically when the world is unlocked.
 */
export default function WorldSceneEditorPage({ worldId }: { worldId: string }) {
  const [, navigate] = useLocation();
  const search = useSearch();
  const attraction = parseAttractionSceneId(worldId);
  const maxGroundLevel = worldSceneMaxGroundLevel(worldId);
  const backPath = attraction ? (new URLSearchParams(search).get("fromEditor") === "1" ? `/world-editor/${attraction.parentWorldId}` : `/world/${worldId}`) : "/map";
  const { toast } = useToast();
  const cache = useQueryClient();
  const viewportRef = useRef<HTMLDivElement>(null);
  const interiorRef = useRef<HTMLDivElement>(null);
  const cameraDrag = useRef<{ id: number; x: number; y: number; panX: number; panY: number } | null>(null);
  // A tap selects only when the finger lifts without panning. The next
  // gesture can move the selected object if it STARTS on opaque art.
  const pendingObjectTap = useRef<{
    pointerId: number; id: string; x: number; y: number;
  } | null>(null);
  const selectedPageTap = useRef<WorldEditorTap | null>(null);
  // Entering a room on pointerup changes the hit target before the browser's
  // compatibility mouse sequence fires. Consume that one trailing gesture;
  // the very next real pointerdown or keyboard interaction re-enables controls.
  const roomEntryClickPending = useRef(false);
  const legacyOpening = useRef<AbortController | null>(null);
  const resetPageGesture = () => {
    selectedPageTap.current = null;
    legacyOpening.current?.abort();
    legacyOpening.current = null;
  };
  const objectDrag = useRef<{
    id: number; itemId: string; kind: "outdoor" | "interior";
    startX: number; startY: number; clientX: number; clientY: number; startedAt: number;
    xPct: number; yPct: number;
    latest: { xPct: number; yPct: number }; moved: boolean;
  } | null>(null);
  const touchPoints = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<null | {
    distance: number; zoom: number; pan: { x: number; y: number };
    midpoint: { x: number; y: number };
  }>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [pan, setPan] = useState<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  // Match Pet Park: camera pointer samples can arrive much faster than the
  // display refresh. Batch pan/pinch commits to a single scene render per
  // animation frame, especially helpful with dense phone/tablet worlds.
  const cameraFrame = useRef<number | null>(null);
  const queuedCamera = useRef<{ pan: { x: number; y: number }; zoom?: number } | null>(null);
  const queueCameraUpdate = (nextPan: { x: number; y: number }, nextZoom?: number) => {
    queuedCamera.current = { pan: nextPan, zoom: nextZoom };
    if (cameraFrame.current !== null) return;
    cameraFrame.current = window.requestAnimationFrame(() => {
      cameraFrame.current = null;
      const next = queuedCamera.current;
      queuedCamera.current = null;
      if (!next) return;
      setPan(next.pan);
      if (next.zoom !== undefined) setZoom(next.zoom);
    });
  };
  useEffect(() => () => {
    if (cameraFrame.current !== null) window.cancelAnimationFrame(cameraFrame.current);
  }, []);
  const [edited, setEdited] = useState<WorldSceneDraftSettings | null>(null);
  const [fishMode, setFishMode] = useState(false);
  const [roamMode,setRoamMode]=useState<"area"|"bird"|"insect"|null>(null);
  const [buttonMode,setButtonMode]=useState(false);
  const [bankerMode, setBankerMode] = useState(false);
  const editingAreas=fishMode||roamMode!==null||buttonMode||bankerMode;
  const [editingEntry, setEditingEntry] = useState(false);
  const [trailMode, setTrailMode] = useState<TrailEditMode | null>(null);
  const [trailHidden, setTrailHidden] = useState(false);
  const [trailBuildingId, setTrailBuildingId] = useState("");
  const [trailPoints, setTrailPoints] = useState<WorldEntryPoint[]>([]);
  const trailTap = useRef<{ id: number; x: number; y: number } | null>(null);
  const [paintMode, setPaintMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedInteriorId, setSelectedInteriorId] = useState<string | null>(null);
  const [activeBuildingId, setActiveBuildingId] = useState<string | null>(null);
  const [editingShopItem, setEditingShopItem] = useState(false);
  const onShopSelectionChange = useCallback((editing: boolean) => {
    setEditingShopItem(editing);
    if (editing) setSelectedInteriorId(null);
  }, []);
  // The slider previews locally without refetching or repainting another scene.
  type DarknessDraft = { buildingId: string; value: number };
  const [interiorDarknessDraft, setInteriorDarknessDraft] = useState<DarknessDraft | null>(null);
  const interiorDarknessDraftRef = useRef<DarknessDraft | null>(null);
  const [interiorPreviewClock, setInteriorPreviewClock] = useState<"live" | "day" | "night">("live");
  const darknessSaveInFlight = useRef(false);
  const [darknessSaving, setDarknessSaving] = useState(false);
  const [objectPreview, setObjectPreview] = useState<{ id: string; xPct: number; yPct: number } | null>(null);
  const [interiorArtwork, setInteriorArtwork] = useState<{ url: string; aspect: number } | null>(null);
  const [interiorCenterX, setInteriorCenterX] = useState(.5);
  const [roomToolsHidden, setRoomToolsHidden] = useState(false);
  const [interiorArtworkError, setInteriorArtworkError] = useState<string | null>(null);
  const interiorDrag = useRef<{ id: number; x: number; panX: number } | null>(null);
  const [busyPlacement, setBusyPlacement] = useState(false);
  // Preview the same viewer-local visual clock as Pet Park.
  const { data: clockAccount } = useQuery<{ timeZone?: string | null }>({
    queryKey: ["/api/auth/me"], staleTime: 60_000,
  });
  const [dimmerOpen,setDimmerOpen]=useState(false);
  const [dimmerDraft,setDimmerDraft]=useState<number|null>(null);
  useEffect(()=>{setDimmerOpen(false);setDimmerDraft(null);},[worldId]);

  const known = isEditableWorldSceneId(worldId);
  const world = getWorldDefinition(attraction?.parentWorldId ?? worldId);
  const npcCatalog = useWorldNpcCatalog(known);
  const queryKey = ["/api/admin/world-editor", worldId, "draft"];
  useEffect(() => { setFishMode(false); setRoamMode(null); setButtonMode(false); setBankerMode(false); }, [worldId, activeBuildingId]);
  const sceneQueryKey = ["/api/admin/world-editor", worldId, "scene"];

  const draft = useQuery<WorldSceneDraft>({
    queryKey,
    enabled: known,
    queryFn: async () => {
      const response = await fetch(`/api/admin/world-editor/${worldId}/draft`, { credentials: "include" });
      if (!response.ok) throw new Error("Could not load this world's saved settings");
      return response.json();
    },
    refetchOnMount: true,
  });
  const savedDimmer=draft.data?.attractionDimmer??0;
  const dimmer=dimmerDraft??savedDimmer;
  const fixedLighting=!!attraction&&!!draft.data?.holidayEventEnabled;
  const previewManual=!!attraction&&(fixedLighting||dimmerOpen);
  const scheduledLighting=useHomeOutdoorLighting(previewManual?"day":"auto",clockAccount?.timeZone);
  const worldLighting=attraction?applyAttractionDimmer(scheduledLighting,dimmer,previewManual):scheduledLighting;
  const saveSceneDimmer=useMutation({
    mutationFn:async(value:number)=>(await apiRequest("PUT",`/api/admin/world-editor/${worldId}/lighting`,{dimmer:value})).json() as Promise<{attractionDimmer:number}>,
    onSuccess:result=>{
      cache.setQueryData<WorldSceneDraft>(queryKey,old=>old?{...old,...result}:old);
      setDimmerDraft(null);
      void cache.invalidateQueries({queryKey:["/api/worlds",worldId,"player-scene"]});
      toast({title:"Scene lighting saved"});
    },
    onError:(error:Error)=>toast({title:"Unable to save scene lighting",description:error.message,variant:"destructive"}),
  });
  const scene = useQuery<WorldSceneContent>({
    queryKey: sceneQueryKey,
    enabled: known,
    queryFn: async () => {
      const response = await fetch(`/api/admin/world-editor/${worldId}/scene`, { credentials: "include" });
      if (!response.ok) throw new Error("Could not load world scene content");
      return response.json();
    },
    refetchOnMount: true,
  });
  const emptyScene: WorldSceneContent = useMemo(() => ({
    assets: [], placements: [], interiorItems: [],
  }), []);
  const rawContent = scene.data ?? emptyScene;
  const initial = known ? defaultWorldSceneDraft(worldId) : null;
  const settings = edited ?? draft.data ?? initial;
  const groundLevel = settings?.groundLevel ?? 1;
  const content = useMemo(() => ({ ...rawContent, placements: [...rawContent.placements,
    ...(rawContent.enemyPlacements ?? []).map(p => worldEnemyPlacementView(p, worldId, groundLevel)),
    ...(rawContent.questItems ?? []).map(p => worldQuestItemPlacementView(p, worldId, groundLevel))] }),
    [rawContent, worldId, groundLevel]);
  const enemiesById = useMemo(() => new Map((content.enemies ?? []).map(enemy => [enemy.id, enemy])), [content.enemies]);
  const groundTheme = settings?.groundTheme ?? "grass";
  const entryPoint = draft.data?.entryPoint ?? DEFAULT_WORLD_ENTRY_POINT;
  const trailBuildings = useMemo(() => {
    const names = new Map(content.assets.map(asset => [asset.id, asset.name]));
    const buildings = content.placements.filter(item => item.kind === "building");
    return buildings.map(item => ({ id: item.id, name: names.get(item.assetId ?? "") ?? "Building" }));
  }, [content.assets, content.placements]);
  const savedTrails = useMemo(() => (draft.data?.buildingTrails ?? []).filter(trail =>
    trailBuildings.some(building => building.id === trail.buildingId)), [draft.data?.buildingTrails, trailBuildings]);

  useEffect(() => {
    setEdited(null); setPan(null); setZoom(1); setPaintMode(false); setEditingEntry(false);
    setTrailMode(null); setTrailHidden(false); setTrailBuildingId(""); setTrailPoints([]); trailTap.current = null;
    setSelectedId(null); setSelectedInteriorId(null); setActiveBuildingId(null);
    setEditingShopItem(false);
    interiorDarknessDraftRef.current = null; setInteriorDarknessDraft(null);
    cameraDrag.current = null; objectDrag.current = null;
    if (cameraFrame.current !== null) {
      window.cancelAnimationFrame(cameraFrame.current);
      cameraFrame.current = null;
      queuedCamera.current = null;
    }
    pendingObjectTap.current = null;
    selectedPageTap.current = null;
    touchPoints.current.clear(); pinch.current = null;
  }, [worldId]);
  useEffect(() => {
    interiorDarknessDraftRef.current = null;
    setInteriorDarknessDraft(null);
    setInteriorPreviewClock("live");
    setEditingShopItem(false);
  }, [activeBuildingId]);
  useEffect(() => {
    selectedPageTap.current = null;
    pendingObjectTap.current = null;
    objectDrag.current = null;
    touchPoints.current.clear();
    pinch.current = null;
  }, [activeBuildingId]);
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const rect = element.getBoundingClientRect();
      setSize(old => old.width === rect.width && old.height === rect.height ? old :
        { width: Math.max(1, rect.width), height: Math.max(1, rect.height) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [known]);

  const camera = worldEditorCameraGeometry(size.width, size.height, groundLevel, zoom);
  const initialPan = worldEditorClampCamera(
    { x: -camera.limitX / 2, y: -camera.limitY / 2 }, camera, size);
  const actualPan = worldEditorClampCamera(pan ?? initialPan, camera, size);
  const minZoom = worldEditorMinZoom(size.width, size.height, groundLevel);
  const { exteriorLights, exteriorFireflies } = useMemo(() => {
    const items = content.placements.map(item => objectPreview?.id === item.id ? { ...item, ...objectPreview } : item);
    const shape = { width: camera.sceneWidth, height: camera.sceneHeight, scale: camera.scale };
    return { exteriorLights: parkOutdoorLightEffects(items, shape, actualPan, size),
      exteriorFireflies: parkOutdoorFireflyFields(items, shape, actualPan, size) };
  }, [content.placements, objectPreview, camera.sceneWidth, camera.sceneHeight, camera.scale, actualPan.x, actualPan.y, size.width, size.height]);
  const assetFor = (assetId: string | null) => content.assets.find(asset => asset.id === assetId);
  const miniPetsById = useMemo(() => new Map((content.miniPets ?? []).map(pet => [pet.shopItemId, pet])), [content.miniPets]);
  const npcById = useMemo(() => new Map((npcCatalog.data ?? []).map(npc => [npc.id, npc])), [npcCatalog.data]);
  const activeBuilding = content.placements.find(p => p.id === activeBuildingId && p.kind === "building") ?? null;
  const roomBank = useAdminWorldBank(worldId, activeBuilding?.id ?? "", !!activeBuilding);
  const roomCostume = useCostumeShopSettings(worldId, activeBuilding?.id ?? "", !!activeBuilding);
  const roomHatchery = useHatcheryNpcSettings(worldId, activeBuilding?.id ?? "", !!activeBuilding);
  const hatcheryNpc = roomHatchery.query.data?.roomPurpose === "hatchery" ? roomHatchery.query.data.hatcheryNpc : undefined;
  const costumeConfig = roomCostume.query.data?.costumeShop;
  const selectPetButton = costumeConfig && roomCostume.query.data?.buttons.find(b => isSelectPetButton(b.id));
  const roomBankerEntry = npcCatalog.data?.find(n => n.id === (roomBank.data?.bankerNpcId ?? costumeConfig?.ownerNpcId ?? hatcheryNpc?.npcId) && !isRetiredWorldNpc(n.name));
  const roomBanker = roomBankerEntry?.imageUrl ? { id: roomBankerEntry.id, name: roomBankerEntry.name, imageUrl: roomBankerEntry.imageUrl } : null;
  const interiorDarkness = activeBuilding && interiorDarknessDraft &&
    interiorDarknessDraft.buildingId === activeBuilding.id
    ? interiorDarknessDraft.value : activeBuilding?.interiorDarkness ?? 35;
  const previewNightInteriorArtworkActive = interiorPreviewClock === "night" ? true
    : interiorPreviewClock === "day" ? false : worldLighting.nightInteriorArtworkActive;
  const previewSunlightStrength = interiorPreviewClock === "night" ? 0
    : interiorPreviewClock === "day" ? 1 : worldLighting.daylightStrength;
  const changeInteriorDarkness = (value: number) => {
    if (!activeBuilding || darknessSaveInFlight.current) return;
    const draft = { buildingId: activeBuilding.id, value };
    interiorDarknessDraftRef.current = draft;
    setInteriorDarknessDraft(draft);
  };
  const saveInteriorDarkness = async () => {
    const draft = interiorDarknessDraftRef.current;
    if (!activeBuilding || !draft || draft.buildingId !== activeBuilding.id ||
        darknessSaveInFlight.current) return;
    const saved = activeBuilding.interiorDarkness ?? 35;
    if (draft.value === saved) {
      interiorDarknessDraftRef.current = null;
      setInteriorDarknessDraft(null);
      return;
    }
    darknessSaveInFlight.current = true;
    setDarknessSaving(true);
    try {
      const response = await apiRequest("PATCH",
        `/api/admin/world-editor/${worldId}/placements/${draft.buildingId}`,
        { interiorDarkness: draft.value });
      const updated = await response.json() as WorldScenePlacement;
      // Update just this building in cache. A full scene refetch on release
      // would briefly restore the old brightness on slow mobile connections.
      cache.setQueryData<WorldSceneContent>(sceneQueryKey, current => current ? {
        ...current, placements: current.placements.map(item =>
          item.id === draft.buildingId ? { ...item, interiorDarkness: updated.interiorDarkness } : item),
      } : current);
      if (interiorDarknessDraftRef.current?.buildingId === draft.buildingId &&
          interiorDarknessDraftRef.current.value === draft.value) {
        interiorDarknessDraftRef.current = null;
        setInteriorDarknessDraft(null);
      }
    } catch (error) {
      toast({ title: "Could not save room darkness", description: String(error), variant: "destructive" });
      if (interiorDarknessDraftRef.current?.buildingId === draft.buildingId) {
        interiorDarknessDraftRef.current = null;
        setInteriorDarknessDraft(null);
      }
    } finally {
      darknessSaveInFlight.current = false;
      setDarknessSaving(false);
    }
  };
  const selected = content.placements.find(p => p.id === selectedId) ?? null;
  const selectedPage = worldEditorAttachedPage(worldId, selected, assetFor(selected?.assetId ?? null));
  const legacyPages = useWorldLegacyPages(worldId, known && (!!activeBuildingId || selectedPage?.kind === "legacy"));
  // Reuse the server-authoritative player dialog, including its admin controls,
  // without a free-spin marker poll or publication dependency in the editor.
  const beauWheel = useWorldSceneBeauWheel(selectedPage?.kind === "beau-prize-wheel", { pollStatus: false, adminOnly: true });

  useEffect(() => {
    selectedPageTap.current = null;
    return () => {
      legacyOpening.current?.abort();
      legacyOpening.current = null;
    };
  }, [worldId, selectedId, paintMode, activeBuildingId]);

  const enterBuilding = (item: WorldScenePlacement) => {
    const miniWorld = item.roomPurpose === "attraction" ? attractionSceneId(worldId, item.id) : null;
    if (miniWorld) { navigate(`/world-editor/${miniWorld}?fromEditor=1`); return; }
    if (buildingMiniGameActivity(worldId, item) && !assetFor(item.assetId)?.interiorImageUrl) return;
    setEditingEntry(false); setActiveBuildingId(item.id); setSelectedInteriorId(null);
  };
  const openSelectedPage = async (item: WorldScenePlacement) => {
    if (busyPlacement || paintMode || activeBuildingId || beauWheel.state || beauWheel.isOpening || legacyOpening.current) return;
    const target = worldEditorAttachedPage(worldId, item, assetFor(item.assetId));
    if (!target) return;
    if (target.kind === "beau-prize-wheel") {
      await beauWheel.open();
      return;
    }
    if (target.kind === "attraction") {
      enterBuilding(item);
      return;
    }
    if (target.kind === "room") {
      roomEntryClickPending.current = true;
      // Keep the same selection and outdoor camera when closing the room.
      setActiveBuildingId(item.id);
      setSelectedInteriorId(null);
      return;
    }
    const controller = new AbortController();
    legacyOpening.current = controller;
    try {
      const result = await legacyPages.refetch();
      if (controller.signal.aborted) return;
      const page = result.isSuccess ? result.data?.find(entry => entry.id === target.locationId) : undefined;
      const path = worldEditorLegacyPagePath(worldId, target.locationId, page);
      if (!path) {
        toast({ title: "Attached page unavailable", description: "The original page could not be found. Your world edits have not changed.", variant: "destructive" });
        return;
      }
      navigate(path);
    } catch (error) {
      if (!controller.signal.aborted) toast({ title: "Could not open attached page", description: String(error), variant: "destructive" });
    } finally {
      if (legacyOpening.current === controller) legacyOpening.current = null;
    }
  };

  const selectedInterior = content.interiorItems.find(i => i.id === selectedInteriorId && i.buildingId === activeBuildingId) ?? null;
  const interiorAsset = activeBuilding ? assetFor(activeBuilding.assetId) : null;
  const linkedLegacyPage = legacyPages.data?.find(page =>
    page.id === activeBuilding?.legacyLocationId);
  // A linked legacy page takes priority as this new building's interior
  // preview. The original legacy page assets are never copied or edited.
  const interiorImageUrl = linkedLegacyPage?.bgUrl ?? interiorAsset?.interiorImageUrl;
  const roomArtworkReady = !!interiorArtwork && interiorArtwork.url === interiorImageUrl &&
    interiorArtworkError !== interiorImageUrl;
  const interiorRatio = roomArtworkReady ? interiorArtwork.aspect : 4 / 3;
  const roomCamera = worldEditorInteriorCamera(size, interiorRatio, interiorCenterX);
  const interiorW = roomCamera.width;
  const interiorH = roomCamera.height;
  const roomPoint = { xPct: roomCamera.center.x, yPct: roomCamera.center.y };
  type LayoutDraft = { kind:"circle"; button:RoomButton } | { kind:"owner"; position:BankerPosition } | { kind:"bar"; bar:CostumeBarConfig } | {kind:"bed";bed:CostumeBedConfig};
  const roomLayout = useWorldRoomLayoutDrag<LayoutDraft>(worldId+":"+activeBuildingId+":"+size.width+":"+size.height+":"+interiorW+":"+interiorH+":"+roomToolsHidden,
    () => toast({title:"Room layout not saved",description:"Please try the move again.",variant:"destructive"}));
  const directLayout = roomArtworkReady && roomToolsHidden && !editingAreas && !!costumeConfig && !roomCostume.busy;
  const layoutCircle = roomLayout.draft?.kind === "circle" ? roomLayout.draft.button : selectPetButton;
  const layoutOwner = roomLayout.draft?.kind === "owner" ? roomLayout.draft.position : costumeConfig?.ownerPosition;
  const layoutBed = roomLayout.draft?.kind === "bed" ? roomLayout.draft.bed : costumeConfig?.bed;
  const layoutBar = roomLayout.draft?.kind === "bar" ? roomLayout.draft.bar : costumeConfig?.bar;
  const startLayoutDrag = (event:ReactPointerEvent<HTMLElement>, project:(dx:number,dy:number)=>LayoutDraft) => {
    const base=roomCostume.query.data;
    if(!directLayout||!base?.costumeShop||objectDrag.current||interiorDrag.current)return;
    const config=base.costumeShop;
    roomLayout.begin(event,project,draft=>draft.kind==="circle"
      ? roomCostume.save(config,base,base.buttons.map(button=>button.id===draft.button.id?draft.button:button))
      : roomCostume.save(draft.kind==="owner"?{...config,ownerPosition:draft.position}:draft.kind==="bed"?{...config,bed:draft.bed}:{...config,bar:draft.bar},base));
  };
  const sceneDragScale = () => {
    const bounds=interiorRef.current?.getBoundingClientRect();
    return {width:Math.max(1,bounds?.width ?? interiorW),height:Math.max(1,bounds?.height ?? interiorH)};
  };
  const roomItems = activeBuilding ? content.interiorItems.filter(item => item.buildingId === activeBuilding.id) : [];
  const interiorLights = worldInteriorLights(roomItems.map(item =>
    objectPreview?.id === item.id ? { ...item, ...objectPreview } : item), interiorW, interiorH);

  useEffect(() => {
    setInteriorCenterX(.5);
    setRoomToolsHidden(false);
    setInteriorArtworkError(null);
  }, [activeBuildingId, interiorImageUrl]);

  // A viewport resize or artwork change invalidates a gesture's starting
  // pixel geometry. Keep the normalized camera center, but cancel unfinished
  // drags instead of saving a placement against different image dimensions.
  useEffect(() => {
    if (!activeBuildingId) return;
    interiorDrag.current = null;
    pendingObjectTap.current = null;
    if (objectDrag.current?.kind === "interior") {
      objectDrag.current = null;
      setObjectPreview(null);
    }
  }, [activeBuildingId, interiorImageUrl, size.width, size.height]);

  const saveDraft = useMutation({
    mutationFn: async (payload: WorldSceneDraftSettings) => {
      const response = await apiRequest("PUT", `/api/admin/world-editor/${worldId}/draft`, payload);
      return response.json() as Promise<WorldSceneDraft>;
    },
    onSuccess: result => {
      cache.setQueryData(queryKey, result);
      setEdited(null);
      void cache.invalidateQueries({ queryKey: sceneQueryKey });
      toast({ title: "World changes saved",
        description: "Saved changes update the player scene automatically." });
    },
    onError: (error: Error) => toast({
      title: "Unable to save world", description: error.message, variant: "destructive",
    }),
  });
  const saveEntry = useMutation({
    mutationFn: async (point: WorldEntryPoint) => {
      const response = await apiRequest("PUT", `/api/admin/world-editor/${worldId}/entry-point`, { ...point, groundLevel });
      return response.json() as Promise<{ entryPoint: WorldEntryPoint }>;
    },
    onSuccess: result => {
      cache.setQueryData<WorldSceneDraft>(queryKey, old => old ? { ...old, entryPoint: result.entryPoint } : old);
      void cache.invalidateQueries({ queryKey: ["/api/worlds", worldId, "player-scene"] });
      toast({ title: "Player entry saved" });
    },
    onError: (error: Error) => {
      void cache.invalidateQueries({ queryKey });
      toast({ title: "Entry point not saved", description: error.message, variant: "destructive" });
    },
  });
  const saveTrail = useMutation({
    mutationFn: async (points: WorldEntryPoint[] | null) => {
      const response = await apiRequest("PUT", `/api/admin/world-editor/${worldId}/building-trail`, { buildingId: trailBuildingId, points, groundLevel });
      return response.json() as Promise<{ buildingTrails: WorldBuildingTrail[] }>;
    },
    onSuccess: (result, points) => {
      cache.setQueryData<WorldSceneDraft>(queryKey, old => old ? { ...old, buildingTrails: result.buildingTrails } : old);
      setTrailMode("move");
      setTrailPoints(result.buildingTrails.find(trail => trail.buildingId === trailBuildingId)?.points ?? []);
      void cache.invalidateQueries({ queryKey: ["/api/worlds", worldId, "player-scene"] });
      toast({ title: points ? "Building trail saved" : "Building trail removed" });
    },
    onError: (error: Error) => toast({ title: "Trail not saved", description: error.message, variant: "destructive" }),
  });
  const trailDirty = useMemo(() => JSON.stringify(trailPoints) !== JSON.stringify(savedTrails.find(trail => trail.buildingId === trailBuildingId)?.points ?? []),
    [trailPoints, savedTrails, trailBuildingId]);
  const chooseTrail = (id: string) => {
    if (id === trailBuildingId || saveTrail.isPending) return;
    if (trailDirty && !window.confirm("Discard unsaved trail points?")) return;
    setTrailBuildingId(id);
    setTrailPoints(savedTrails.find(trail => trail.buildingId === id)?.points ?? []);
    setTrailMode("move");
  };
  const closeTrail = () => {
    if (saveTrail.isPending || (trailDirty && !window.confirm("Discard unsaved trail points?"))) return;
    setTrailMode(null); setTrailHidden(false); setTrailBuildingId(""); setTrailPoints([]); trailTap.current = null;
  };
  const openTrail = () => {
    resetPageGesture(); setEditingEntry(false); setSelectedId(null);
    setTrailMode("move"); setTrailHidden(false); setTrailBuildingId(""); setTrailPoints([]);
    setPan(worldEditorClampCamera({ x: size.width / 2 - entryPoint.xPct * camera.sceneWidth,
      y: size.height / 2 - entryPoint.yPct * camera.sceneHeight }, camera, size));
  };
  const changeLevel = (next: number) => {
    if (next < 1 || next > maxGroundLevel || saveDraft.isPending) return;
    // The server updates saved placement coordinates atomically on expansion.
    saveDraft.mutate({ groundLevel: next, groundTheme }, {
      onSuccess: () => setPan(null),
    });
  };
  const changeZoom = (next: number, anchor = { x: size.width / 2, y: size.height / 2 }) => {
    const value = worldEditorClampZoom(next, size.width, size.height, groundLevel);
    if (value === zoom) return;
    selectedPageTap.current = null;
    // A queued pinch frame must not overwrite a later button/slider change.
    if (cameraFrame.current !== null) {
      window.cancelAnimationFrame(cameraFrame.current);
      cameraFrame.current = null;
      queuedCamera.current = null;
    }
    const nextGeometry = worldEditorCameraGeometry(size.width, size.height, groundLevel, value);
    setPan(worldEditorZoomAnchorPan(actualPan, camera.scale, nextGeometry.scale,
      anchor, nextGeometry, size));
    setZoom(value);
  };
  const viewportPoint = (x: number, y: number) => {
    const rect = viewportRef.current?.getBoundingClientRect() ?? { left: 0, top: 0, width: size.width, height: size.height };
    return parkBrushWorldPoint(x, y, rect, size,
      { x: actualPan.x, y: actualPan.y }, { width: camera.sceneWidth, height: camera.sceneHeight });
  };
  const createPoint = activeBuilding ? roomPoint : {
    xPct: Math.max(0, Math.min(1, (size.width / 2 - actualPan.x) / camera.sceneWidth)),
    yPct: Math.max(0, Math.min(1, (size.height / 2 - actualPan.y) / camera.sceneHeight)),
  };

  const updatePosition = async (kind: "outdoor" | "interior", id: string, position: { xPct: number; yPct: number }) => {
    setBusyPlacement(true);
    const placementKind = content.placements.find(p => p.id === id)?.kind;
    const endpoint = kind === "interior" ? "interior-items" : placementKind === "enemy" ? "enemy-placements" : placementKind === "quest_item" ? "quest-items" : "placements";
    try {
      await apiRequest("PATCH", `/api/admin/world-editor/${worldId}/${endpoint}/${id}`, position);
      await cache.invalidateQueries({ queryKey: sceneQueryKey });
    } catch (error) {
      toast({ title: "Placement not saved", description: String(error), variant: "destructive" });
      await cache.invalidateQueries({ queryKey: sceneQueryKey });
    } finally {
      setObjectPreview(null);
      setBusyPlacement(false);
    }
  };
  // Selection and movement are separate gestures. A first tap on real art
  // selects it; a subsequent drag starting on that same selected art moves it.
  // Empty/transparent pixels always go to the camera instead.
  const startObject = (event: ReactPointerEvent<HTMLElement>,
    item: WorldScenePlacement | WorldSceneInteriorItem,
    kind: "outdoor" | "interior", selectedImage?: HTMLImageElement | null): boolean => {
    if (!event.isPrimary || (event.button !== 0 && event.pointerType === "mouse") ||
        busyPlacement || paintMode || objectDrag.current) return false;
    const image = selectedImage === undefined ? event.currentTarget.querySelector("img") : selectedImage;
    if (kind === "interior" && item.kind === "mini_pet") {
      // Check every authored visible layer, just as on the outdoor map.
      // The first image may be transparent padding or a hidden eye frame.
      if (image && !Array.from(event.currentTarget.querySelectorAll<HTMLImageElement>("img")).some(part =>
        getComputedStyle(part).opacity !== "0" && parkImageHitAt(part, event.clientX, event.clientY, item.flipped))) return false;
    } else if (image && !parkImageHitAt(image, event.clientX, event.clientY, item.flipped, item.rotation)) return false;
    if (kind === "outdoor" && selectedId !== item.id) return false;
    if (kind === "interior") {
      if (!roomArtworkReady || interiorDrag.current) return false;
      if (selectedInteriorId !== item.id && !roomToolsHidden) {
        // As on the outdoor map, select only after a completed tap. A swipe
        // beginning on unselected artwork belongs to the room camera.
        pendingObjectTap.current = { pointerId: event.pointerId, id: item.id, x: event.clientX, y: event.clientY };
        return false;
      }
    }

    // Hidden tools are a placement-only mode: the drag already tracks the
    // moved item by ID. Do not change the selection (and therefore which
    // toolbar reappears) merely because an unselected object was moved.
    event.stopPropagation();
    const start = kind === "outdoor" ? viewportPoint(event.clientX, event.clientY) : {
      xPct: event.clientX, yPct: event.clientY,
    };
    objectDrag.current = {
      kind, id: event.pointerId, itemId: item.id,
      startX: start.xPct, startY: start.yPct,
      clientX: event.clientX, clientY: event.clientY, startedAt: event.timeStamp,
      xPct: item.xPct, yPct: item.yPct, latest: { xPct: item.xPct, yPct: item.yPct }, moved: false,
    };
    if (kind === "outdoor") {
      // Remember the first finger so a second finger can cancel movement
      // and initiate the existing pinch-to-zoom instead of moving scenery.
      touchPoints.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    safeSetPointerCapture(event.currentTarget, event.pointerId);
    return true;
  };
  const moveObject = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = objectDrag.current;
    if (!drag || drag.id !== event.pointerId) return;
    event.stopPropagation();
    if (pinch.current) return;
    if (drag.kind === "outdoor")
      touchPoints.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // Tapping/slightly shifting an object must not save a new placement.
    if (Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) < 7) return;
    selectedPageTap.current = null;
    const relative = drag.kind === "outdoor" ? viewportPoint(event.clientX, event.clientY) : {
      xPct: drag.startX + (event.clientX - drag.startX) / Math.max(1, interiorRef.current?.getBoundingClientRect().width ?? interiorW),
      yPct: drag.startY + (event.clientY - drag.startY) / Math.max(1, interiorRef.current?.getBoundingClientRect().height ?? interiorH),
    };
    const next = {
      xPct: Math.max(0, Math.min(1, drag.xPct + relative.xPct - drag.startX)),
      yPct: Math.max(0, Math.min(1, drag.yPct + relative.yPct - drag.startY)),
    };
    drag.latest = next;
    if (Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) >= 7)
      drag.moved = true;
    setObjectPreview({ id: drag.itemId, ...next });
  };
  const finishObject = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = objectDrag.current;
    if (!drag || drag.id !== event.pointerId) return;
    event.stopPropagation();
    objectDrag.current = null;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Safari may implicitly release capture before pointerup arrives.
    }
    if (drag.moved) {
      void updatePosition(drag.kind, drag.itemId, drag.latest);
    } else setObjectPreview(null);
  };
  const cancelObject = () => { selectedPageTap.current = null; objectDrag.current = null; setObjectPreview(null); };

  const endTouch = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (trailTap.current?.id === event.pointerId) trailTap.current = null;
    if (editingAreas && !buttonMode && !bankerMode) return;
    if (activeBuilding) {
      if (interiorDrag.current?.id === event.pointerId) interiorDrag.current = null;
      const tap = pendingObjectTap.current;
      if (tap?.pointerId === event.pointerId) {
        pendingObjectTap.current = null;
        if (event.type === "pointerup" &&
            Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 7) {
          setSelectedInteriorId(tap.id);
        }
      }
      return;
    }
    touchPoints.current.delete(event.pointerId);
    if (pendingObjectTap.current?.pointerId === event.pointerId)
      pendingObjectTap.current = null;
    if (cameraDrag.current?.id === event.pointerId) cameraDrag.current = null;
    if (objectDrag.current?.id === event.pointerId) cancelObject();
    if (touchPoints.current.size < 2) {
      pinch.current = null;
      if (touchPoints.current.size === 1) {
        const [id, remaining] = [...touchPoints.current.entries()][0];
        // One finger can continue panning after a two-finger zoom ends.
        cameraDrag.current = {
          id, x: remaining.x, y: remaining.y,
          panX: (queuedCamera.current?.pan ?? actualPan).x,
          panY: (queuedCamera.current?.pan ?? actualPan).y,
        };
      }
    }
  };
  const startCamera = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (editingAreas || paintMode || activeBuilding || (event.button !== 0 && event.pointerType === "mouse")) return;
    selectedPageTap.current = null;
    if (objectDrag.current && objectDrag.current.id !== event.pointerId) {
      // Starting a second finger means pinch/pan, never an object movement.
      cancelObject();
    }
    touchPoints.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touchPoints.current.size === 2) {
      const [a, b] = [...touchPoints.current.values()];
      pinch.current = { distance: Math.hypot(b.x - a.x, b.y - a.y), zoom,
        pan: actualPan, midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      cameraDrag.current = null;
    } else if (touchPoints.current.size === 1) {
      cameraDrag.current = {
        id: event.pointerId, x: event.clientX, y: event.clientY,
        panX: actualPan.x, panY: actualPan.y,
      };
    }
    safeSetPointerCapture(event.currentTarget, event.pointerId);
  };
  const moveCamera = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!touchPoints.current.has(event.pointerId) || paintMode || activeBuilding) return;
    touchPoints.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && touchPoints.current.size >= 2) {
      const [a, b] = [...touchPoints.current.values()];
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const nextZoom = worldEditorClampZoom(pinch.current.zoom *
        Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, pinch.current.distance),
        size.width, size.height, groundLevel);
      const startCamera = worldEditorCameraGeometry(size.width, size.height, groundLevel, pinch.current.zoom);
      const nextCamera = worldEditorCameraGeometry(size.width, size.height, groundLevel, nextZoom);
      const rect = viewportRef.current?.getBoundingClientRect();
      const ratioX = size.width / Math.max(1, rect?.width ?? size.width);
      const ratioY = size.height / Math.max(1, rect?.height ?? size.height);
      const mid = { x: (center.x - (rect?.left ?? 0)) * ratioX, y: (center.y - (rect?.top ?? 0)) * ratioY };
      const originalMid = {
        x: (pinch.current.midpoint.x - (rect?.left ?? 0)) * ratioX,
        y: (pinch.current.midpoint.y - (rect?.top ?? 0)) * ratioY,
      };
      const nextPan = worldEditorZoomAnchorPan(
        pinch.current.pan, startCamera.scale, nextCamera.scale, originalMid, nextCamera, size);
      queueCameraUpdate(worldEditorClampCamera({
        x: nextPan.x + mid.x - originalMid.x,
        y: nextPan.y + mid.y - originalMid.y,
      }, nextCamera, size), nextZoom);
    } else if (cameraDrag.current?.id === event.pointerId) {
      const rect = viewportRef.current?.getBoundingClientRect();
      const dx = (event.clientX - cameraDrag.current.x) * size.width / Math.max(1, rect?.width ?? size.width);
      const dy = (event.clientY - cameraDrag.current.y) * size.height / Math.max(1, rect?.height ?? size.height);
      queueCameraUpdate(worldEditorClampCamera({
        x: cameraDrag.current.panX + dx, y: cameraDrag.current.panY + dy,
      }, camera, size));
    }
  };

  // Room-only background gestures never update authored placements or the
  // exterior camera. Selected artwork and shop merchandise own their drags.
  const startRoomPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!roomArtworkReady || !event.isPrimary || objectDrag.current || interiorDrag.current ||
        (event.pointerType === "mouse" && event.button !== 0)) return;
    const target = event.target as HTMLElement;
    if (target.closest("button") && !target.closest('[data-testid^="world-interior-item-"]')) return;
    interiorDrag.current = { id: event.pointerId, x: event.clientX, panX: roomCamera.pan.x };
    safeSetPointerCapture(event.currentTarget, event.pointerId);
  };
  const moveRoomPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = interiorDrag.current;
    if (drag?.id !== event.pointerId) return;
    const tap = pendingObjectTap.current;
    if (tap?.pointerId === event.pointerId &&
        Math.hypot(event.clientX - tap.x, event.clientY - tap.y) >= 7) {
      pendingObjectTap.current = null;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const requestedPanX = drag.panX + (event.clientX - drag.x) * size.width / Math.max(1, rect.width);
    const next = worldEditorInteriorCamera(size, interiorRatio,
      interiorCameraCenterX(size.width, roomCamera.width, requestedPanX));
    setInteriorCenterX(next.center.x);
  };

  const dirtPatches = useMemo(() => content.placements.filter(p => p.kind === "terrain" && isParkSoftPath(p.effectType))
    .map(p => ({ xPct: p.xPct, yPct: p.yPct, size: p.size, effectType: p.effectType })), [content.placements]);
  const stonePatches = useMemo(() => content.placements.filter(p => p.kind === "terrain" && isParkStonePath(p.effectType))
    .map(p => ({ xPct: p.xPct, yPct: p.yPct, size: p.size, effectType: p.effectType })), [content.placements]);
  const waterPatches = useMemo(() => content.placements.filter(p => p.kind === "terrain" && isParkWaterPath(p.effectType))
    .map(p => ({ xPct: p.xPct, yPct: p.yPct, size: p.size, effectType: p.effectType })), [content.placements]);

  if (!world || !initial) return (
    <div className="w-full h-full flex items-center justify-center bg-[#101b16] text-[#e8d8ac]">
      <button type="button" onClick={() => navigate(backPath)}>Unknown world — return to map</button>
    </div>
  );

  const entryMarkerEvent = (event: ReactPointerEvent<HTMLElement>) =>
    event.target instanceof Element && !!event.target.closest("[data-world-entry-marker]");
  const objectPosition = (item: { id: string; xPct: number; yPct: number }) =>
    objectPreview?.id === item.id ? objectPreview : item;
  const outdoorSleepSpots = worldSleepSpots(content.placements).map(spot => ({ ...spot, ...objectPosition(spot) }));
  const roomSleepSpots = worldSleepSpots(roomItems).map(spot => ({ ...spot, ...objectPosition(spot) }));
  const groundBackdrop = (worldGroundPalette(groundTheme) ??
    PARK_GROUND_PALETTES[worldGroundRenderTheme(groundTheme)]).base;
  return <div className="relative w-full h-full overflow-hidden text-[#f3e5c5]"
    style={{ backgroundColor: groundBackdrop }}
    data-testid="world-scene-editor" data-world-water-style={worldWaterStyle(worldId)}
    onPointerDownCapture={event => {
      roomEntryClickPending.current = false;
      if (event.target instanceof Node && !viewportRef.current?.contains(event.target)) resetPageGesture();
    }}
    onKeyDownCapture={() => { roomEntryClickPending.current = false; }}
    onMouseDownCapture={event => {
      if (!roomEntryClickPending.current) return;
      event.preventDefault();
      event.stopPropagation();
    }}
    onClickCapture={event => {
      if (!roomEntryClickPending.current || event.detail === 0) return;
      roomEntryClickPending.current = false;
      event.preventDefault();
      event.stopPropagation();
    }}>
    <SceneCharacterMotionStyles />
    {/* Use clipping, not a scroll container: browser focus must not scroll
        the artwork independently of the authored camera. */}
    <div ref={viewportRef} data-testid="world-scene-draft-viewport"
      className="absolute inset-0 overflow-clip" style={{ touchAction: "none", cursor: trailMode === "set" ? "crosshair" : "grab" }}
      onPointerDownCapture={event => {
        if (trailMode) {
          event.stopPropagation();
          if (trailMode === "move") { startCamera(event); return; }
          if (!event.isPrimary) { trailTap.current = null; return; }
          if (saveTrail.isPending || !trailBuildingId || (event.pointerType === "mouse" && event.button !== 0)) return;
          trailTap.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          safeSetPointerCapture(event.currentTarget, event.pointerId);
          return;
        }
        if (entryMarkerEvent(event)) return;
        if (editingAreas || paintMode || activeBuilding || beauWheel.isOpening || beauWheel.state || !event.isPrimary ||
            (event.button !== 0 && event.pointerType === "mouse")) return;
        if (legacyOpening.current) resetPageGesture();
        const art = viewportRef.current?.querySelector("[data-world-editor-artwork]");
        const hit = art && pickParkAdminArtwork(art, event.clientX, event.clientY, (_kind, id) =>
          content.placements.find(item => item.id === id) ?? null);
        const item = hit ? content.placements.find(placement => placement.id === hit.id) : null;
        if (item && startObject(event, item, "outdoor", hit?.image)) {
          pendingObjectTap.current = null;
          return;
        }
        // A tap on visible art selects. A swipe beginning there pans, without
        // accidentally editing or moving the underlying world placement.
        pendingObjectTap.current = item ? {
          pointerId: event.pointerId, id: item.id, x: event.clientX, y: event.clientY,
        } : null;
        startCamera(event);
        event.stopPropagation();
      }}
      onPointerMoveCapture={event => {
        if (trailMode) {
          if (trailMode === "move") moveCamera(event);
          else if (trailTap.current?.id === event.pointerId &&
            Math.hypot(event.clientX - trailTap.current.x, event.clientY - trailTap.current.y) >= 10) trailTap.current = null;
          event.stopPropagation(); return;
        }
        if (entryMarkerEvent(event) || editingAreas) return;
        if (paintMode || activeBuilding) return;
        const pending = pendingObjectTap.current;
        if (pending?.pointerId === event.pointerId &&
            Math.hypot(event.clientX - pending.x, event.clientY - pending.y) >= 7)
          pendingObjectTap.current = null;
        if (objectDrag.current?.id === event.pointerId) moveObject(event);
      }}
      onPointerUpCapture={event => {
        if (trailMode) {
          if (trailMode === "move") endTouch(event);
          else {
            const tap = trailTap.current;
            trailTap.current = null;
            if (tap?.id === event.pointerId && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 10 && !saveTrail.isPending) {
              const point = viewportPoint(event.clientX, event.clientY);
              setTrailPoints(previous => {
                const last = previous.at(-1);
                if (previous.length >= WORLD_BUILDING_TRAIL_MAX_POINTS || (last &&
                  Math.hypot((last.xPct - point.xPct) * camera.worldWidth, (last.yPct - point.yPct) * camera.worldHeight) < 6)) return previous;
                return [...previous, point];
              });
            }
          }
          event.stopPropagation(); return;
        }
        // Interior objects and the terrain brush own their pointer events.
        // Only intercept ordinary outdoor placement gestures here.
        if (entryMarkerEvent(event) || editingAreas) return;
        if (paintMode || activeBuilding) return;
        if (objectDrag.current?.id === event.pointerId) {
          const drag = objectDrag.current;
          const item = content.placements.find(placement => placement.id === drag.itemId);
          const eligible = drag.kind === "outdoor" && !drag.moved && !pinch.current &&
            touchPoints.current.size === 1 && event.isPrimary &&
            Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) < 7 &&
            event.timeStamp - drag.startedAt <= 450 && item?.id === selectedId &&
            !!worldEditorAttachedPage(worldId, item ?? null, assetFor(item?.assetId ?? null));
          finishObject(event);
          endTouch(event);
          if (eligible && item) {
            const tap: WorldEditorTap = { itemId: item.id, pointerType: event.pointerType,
              x: event.clientX, y: event.clientY, time: event.timeStamp };
            if (isWorldEditorDoubleTap(selectedPageTap.current, tap)) {
              selectedPageTap.current = null;
              void openSelectedPage(item);
            } else selectedPageTap.current = tap;
          } else selectedPageTap.current = null;
          event.stopPropagation();
          return;
        }
        const tap = pendingObjectTap.current;
        if (tap?.pointerId === event.pointerId) {
          pendingObjectTap.current = null;
          if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 7)
            setSelectedId(tap.id);
        }
        endTouch(event);
        event.stopPropagation();
      }}
      onPointerCancelCapture={event => {
        if (trailMode) {
          trailTap.current = null;
          endTouch(event);
          event.stopPropagation(); return;
        }
        if (entryMarkerEvent(event) || editingAreas) return;
        if (paintMode || activeBuilding) return;
        selectedPageTap.current = null;
        if (pendingObjectTap.current?.pointerId === event.pointerId)
          pendingObjectTap.current = null;
        if (objectDrag.current?.id === event.pointerId) cancelObject();
        endTouch(event);
        event.stopPropagation();
      }}
      onPointerDown={editingAreas && !buttonMode && !bankerMode ? undefined : activeBuilding ? startRoomPan : startCamera}
      onPointerMove={editingAreas && !buttonMode && !bankerMode ? undefined : activeBuilding ? moveRoomPan : moveCamera}
      onPointerUp={endTouch} onPointerCancel={endTouch}
      onLostPointerCapture={endTouch}
      onWheel={event => {
        // Preserve outdoor zoom, but a room is always a full-height scene.
        // Neither a wheel nor a pinch should turn it into a floating picture.
        event.preventDefault();
        if (editingAreas) return;
        if (activeBuilding) return;
        const rect = event.currentTarget.getBoundingClientRect();
        changeZoom(zoom * (event.deltaY > 0 ? 0.94 : 1.06), {
          x: (event.clientX - rect.left) * size.width / Math.max(1, rect.width),
          y: (event.clientY - rect.top) * size.height / Math.max(1, rect.height),
        });
      }}>
      {!activeBuilding ? <>
        <PetParkTerrain groundTheme={worldGroundRenderTheme(groundTheme)}
          groundPalette={worldGroundPalette(groundTheme)}
          waterStyle={worldWaterStyle(worldId)}
          viewportWidth={size.width} viewportHeight={size.height}
          worldWidth={camera.worldWidth} worldHeight={camera.worldHeight}
          scale={camera.scale} panX={actualPan.x} panY={actualPan.y}
          dirtPatches={dirtPatches} stonePatches={stonePatches} waterPatches={waterPatches} />
        <div data-world-editor-artwork className="pointer-events-none absolute left-0 top-0 z-0 isolate"
          style={{ width: camera.sceneWidth, height: camera.sceneHeight,
            transform: `translate(${actualPan.x}px, ${actualPan.y}px)` }}>
          <WorldSwimFish areas={content.swimAreas} fish={content.swimFish} buildingId={null} groundLevel={groundLevel} sleeping={worldLighting.animalsSleeping}
            width={camera.sceneWidth} height={camera.sceneHeight} scale={camera.scale} panX={actualPan.x} panY={actualPan.y}
            viewportWidth={size.width} viewportHeight={size.height} />
          {!roamMode&&<SceneRoamArtwork scope="world" sceneId={worldId} admin sleeping={worldLighting.animalsSleeping} />}
          {trailMode && <BuildingTrailArtwork editor points={trailPoints}
            worldWidth={camera.worldWidth} worldHeight={camera.worldHeight}/>}
          {content.placements.map(p => {
            if (worldDoorTarget(p)) return null;
            const position = objectPosition(p);
            // Only mount visible sprites. Large worlds may contain thousands of
            // authored items; invisible images/effects must not animate on iOS.
            const left = actualPan.x + position.xPct * camera.sceneWidth;
            const top = actualPan.y + position.yPct * camera.sceneHeight;
            const margin = p.size * camera.scale;
            if (left < -margin || left > size.width + margin ||
                top < -margin || top > size.height + margin) return null;
            const asset = assetFor(p.assetId);
            const npc = p.kind === "npc" && p.npcId ? npcById.get(p.npcId) : undefined;
            if (p.kind === "npc" && !npc) return null;
            const miniPet = p.kind === "mini_pet" && p.miniPetId ? miniPetsById.get(p.miniPetId) : undefined;
            if (p.kind === "mini_pet" && !miniPet) return null;
            const sleepingOnSpot = !!miniPet && worldMiniPetSleeping({ ...p, ...position }, outdoorSleepSpots, camera.worldWidth, camera.worldHeight);
            const sleeping = !!miniPet && (sleepingOnSpot || worldLighting.animalsSleeping);
            const enemy = p.kind === "enemy" && p.enemyId ? enemiesById.get(p.enemyId) : undefined;
            const artworkUrl = asset?.imageUrl ?? npc?.imageUrl ?? p.questItem?.imageUrl;
            const connected = p.kind === "terrain" && isParkConnectedPath(p.effectType);
            // Connected paths are painted on the camera canvas. Do not create
            // thousands of transparent hit targets that block panning.
            if (connected) return null;
            const garden = p.kind === "terrain" && p.effectType === "garden_plot";
            const height = p.size * camera.scale * (p.kind === "terrain" ? parkTerrainHeightRatio(p.effectType) : 1);
            return <button key={p.id} type="button"
              data-testid={`world-scene-placement-${p.id}`}
              data-world-editor-placement={p.id}
              data-decor-role={p.kind === "decor" ? decorRole(p) : undefined}
              data-park-draggable data-park-object-kind={p.kind === "building" ? "building" : "item"}
              data-park-object-id={p.id}
              className="pointer-events-auto absolute touch-none rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
              style={{
                left: position.xPct * camera.sceneWidth, top: position.yPct * camera.sceneHeight,
                width: p.size * camera.scale, height,
                zIndex: sleepingOnSpot ? 12_000_001 : p.kind === "effect" ? 12_000_000 : p.kind === "terrain" ? 1 : decorDrawDepth(p, parkDepthIndex({
                  kind: p.kind === "building" ? "building" : "item",
                  yPct: position.yPct, worldHeight: camera.worldHeight, size: p.size,
                  contact: 0.9,
                }), 2),
                pointerEvents: p.kind === "terrain" ? "none" : undefined,
                transform: `translate(-50%, -50%)${worldSceneRotationCss(p.rotation)}`,

              }}
              aria-label={asset?.name ?? npc?.name ?? miniPet?.name ?? enemy?.name ?? p.effectType ?? p.kind}
              onClick={event => {
                // Pointer selection is handled at pointer-up on opaque art.
                // Ignore rectangular button clicks in transparent PNG padding.
                if (event.detail === 0) { resetPageGesture(); setSelectedId(p.id); }
                event.stopPropagation();
              }}>
              <span className="absolute inset-0 pointer-events-none" style={{ transform: p.flipped ? "scaleX(-1)" : undefined }}>
                {(miniPet || p.kind === "enemy") && <WorldSceneRoamingArtwork id={p.id}
                  xPct={position.xPct} yPct={position.yPct} size={p.size} worldWidth={camera.worldWidth} worldHeight={camera.worldHeight}
                  flipped={p.flipped} enemy={p.kind === "enemy"} naturalFacing={enemy?.naturalFacing} animated={selectedId !== p.id && !sleeping}>
                  {miniPet ? <MiniPetArtwork pet={miniPet} scene worldRoam sleeping={sleeping} placementId={p.id} idleAnimation={p.idleAnimation}
                    animated={selectedId !== p.id || sleeping} style={selectedId === p.id ? { filter: "drop-shadow(0 0 4px #e7ba70)" } : undefined} />
                    : enemy?.parts?.length ? <EnemyPartArtwork parts={enemy.parts} naturalFacing={enemy.naturalFacing} roaming animated={selectedId !== p.id}
                        style={selectedId === p.id ? { filter: "drop-shadow(0 0 4px #e7ba70)" } : undefined} />
                    : enemy ? <img src={enemy.imageUrl} alt="" draggable={false} loading="lazy"
                        className="absolute inset-0 h-full w-full object-contain enemy-roam-fallback"
                        style={selectedId === p.id ? { filter: "drop-shadow(0 0 4px #e7ba70)" } : undefined} />
                      : <span className="absolute inset-0 flex items-center justify-center rounded border border-amber-200/60 bg-black/50 text-xs">Missing enemy</span>}
                </WorldSceneRoamingArtwork>}
                {artworkUrl && <img src={artworkUrl} alt="" draggable={false}
                  className={`absolute inset-0 h-full w-full object-contain ${npc ? sceneNpcIdleClass(p.idleAnimation, selectedId !== p.id) : ""}`}
                  style={selectedId === p.id && (p.kind === "building" || p.kind === "decor" || p.kind === "npc" || p.kind === "quest_item")
                    ? { filter: "drop-shadow(1px 0 0 #efca79) drop-shadow(-1px 0 0 #efca79) drop-shadow(0 0 4px #e7ba70)" }
                    : undefined} />}
                {p.questItem && <span className="absolute bottom-0 left-1/2 -translate-x-1/2 rounded bg-[#10291d]/90 px-1 py-0.5 text-[10px] text-amber-100 whitespace-nowrap">{p.questItem.questKey ? "Quest pickup" : p.questItem.pickup ? "Pickup" : "Admin only"}{!artworkUrl ? " · "+p.questItem.name : ""}</span>}
                {p.kind === "decor" && asset && <SceneRoamArtwork scope="decor-world" sceneId={asset.id} admin sleeping={worldLighting.animalsSleeping} />}
                {p.kind === "decor" && asset?.decorSwim && <DecorSwimFish scene={asset.decorSwim} size={p.size * camera.scale} sleeping={worldLighting.animalsSleeping} />}
                {((p.kind === "decor" || p.kind === "building") && asset || p.kind === "quest_item") &&
                  <WorldDecorEffects effects={p.decorEffects}
                    sunlightStrength={worldLighting.daylightStrength}
                    nightStrength={worldLighting.nightStrength} fireflyStrength={worldLighting.fireflyStrength}
                     lampStrength={worldLighting.lampStrength} reducedMotion={false} />}
                {p.kind === "building" && selectedId === p.id && content.placements.filter(door => worldDoorTarget(door) === p.id).map(door => {
                  const fit = buildingWorldDoorFit(door, p, { width: camera.worldWidth, height: camera.worldHeight });
                  return <span key={door.id} data-testid="world-editor-door-area" className="absolute grid place-items-center rounded border-2 border-dashed border-[#e7bb61] bg-[#173e27]/35"
                    style={{ left: fit.xPct * 100 + "%", top: fit.yPct * 100 + "%", width: fit.size / 10 + "%", height: fit.size / 10 + "%", transform: "translate(-50%, -50%)" }}>
                    <span className="rounded bg-[#10291d]/90 px-1 text-[10px] text-[#ffe1a2]">Door</span>
                  </span>;
                })}
                {p.kind === "effect" && p.effectType && <span className="absolute inset-0"
                  style={{ opacity: parkOutdoorEffectOpacity(p.effectType, worldLighting.nightStrength, worldLighting.fireflyStrength, worldLighting.lampStrength),
                    transition: "opacity 1200ms linear" }}>
                  <ParkEffectVisual type={p.effectType as ParkEffectType} color={p.effectColor ?? undefined}
                    reducedMotion={false} adminPreview fireflyStrength={worldLighting.fireflyStrength} sceneFireflies />
                </span>}
                {garden && <PetParkTerrainDetail type="garden_plot" />}
                {p.kind === "terrain" && !connected && !garden && isParkTerrainDetail(p.effectType) &&
                  <PetParkTerrainDetail type={p.effectType} />}
              </span>
            </button>;
          })}
        </div>
        <div data-testid="world-editor-auto-day-night" data-world-lighting-mode={fixedLighting?"fixed":previewManual?"preview":"auto"} data-world-night-strength={worldLighting.nightStrength}
          className="pointer-events-none absolute inset-0 z-[14] overflow-hidden">
          <HomeOutdoorAtmosphereLayer parkLampFalloff darkness={parkSceneDarkness(worldLighting.nightStrength)}
            nightStrength={worldLighting.nightStrength} lampStrength={worldLighting.lampStrength} effects={exteriorLights}
            fireflies={exteriorFireflies} fireflyStrength={worldLighting.fireflyStrength}
            panX={actualPan.x} panY={actualPan.y}
            imgWidth={camera.sceneWidth} sceneHeight={camera.sceneHeight}
            transitionMs={worldLighting.transitionMs} zIndex={2}/>
        </div>
        {!editingAreas && !paintMode && <WorldEntryMarker key={worldId} point={entryPoint}
          editing={editingEntry} readOnly={!!trailMode} saving={saveEntry.isPending || saveDraft.isPending} width={camera.sceneWidth} height={camera.sceneHeight}
          panX={actualPan.x} panY={actualPan.y} worldWidth={camera.worldWidth} worldHeight={camera.worldHeight}
          onSelect={() => {
            resetPageGesture();
            setSelectedId(null);
            setEditingEntry(true);
          }}
          onSave={point => saveEntry.mutate(point)} />}
      </> : interiorImageUrl ? <div
        ref={interiorRef} data-testid="world-editor-interior"
        className="absolute top-0 overflow-hidden isolate"
        style={{
          left: roomCamera.pan.x, top: 0,
          width: interiorW, height: interiorH,
        }}>
        <img key={interiorImageUrl} src={interiorImageUrl} alt={(linkedLegacyPage?.name ?? interiorAsset?.name ?? "World building") + " interior"}
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill" draggable={false}
          style={{ visibility: roomArtworkReady ? "visible" : "hidden" }}
          onLoad={event => {
            const img = event.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setInteriorArtworkError(null);
              setInteriorArtwork({ url: interiorImageUrl, aspect: img.naturalWidth / img.naturalHeight });
            }
          }}
          onError={() => setInteriorArtworkError(interiorImageUrl)} />
        {roomArtworkReady && <>
        {!linkedLegacyPage && interiorAsset?.nightInteriorImageUrl && <WorldInteriorNightArtwork
          imageUrl={interiorAsset.nightInteriorImageUrl} visible={previewNightInteriorArtworkActive}
          width={interiorW} height={interiorH} effects={interiorLights}
          testId="world-editor-night-interior-image" />}
        <WorldSwimFish areas={content.swimAreas} fish={content.swimFish} buildingId={activeBuilding.id} groundLevel={groundLevel} sleeping={worldLighting.animalsSleeping}
          width={interiorW} height={interiorH} scale={interiorW / 850} panX={roomCamera.pan.x} panY={0}
          viewportWidth={size.width} viewportHeight={size.height} />
        {!roamMode&&<SceneRoamArtwork scope="world" sceneId={worldId+"-"+activeBuilding.id} admin sleeping={worldLighting.animalsSleeping} />}
        <HomeInteriorDarknessLayer
          darkness={interiorDarkness}
          effects={interiorLights}
          panX={0} imgWidth={interiorW} sceneHeight={interiorH}
          sunlightStrength={previewSunlightStrength} keepMaskMounted transitionMs={0} zIndex={2} worldRoomCutouts/>
        {/* As in Pet Park: darken the room and decor together, then draw the
            visible effects above the mask. Depth sorting stays within each layer. */}
        {(["decor", "effect"] as const).map(kind => <div key={kind}
          className="absolute inset-0 pointer-events-none" style={{ zIndex: kind === "decor" ? 1 : 3 }}>
          {kind === "decor" && !bankerMode && roomBanker && <WorldBankerArtwork banker={roomBanker}
            position={roomBank.data?.bankerPlacement ?? layoutOwner ?? hatcheryNpc?.position ?? DEFAULT_BANKER_PLACEMENT} width={interiorW} height={interiorH} editor
            dragProps={directLayout && costumeConfig && layoutOwner ? {...roomLayout.handlers,onPointerDown:event=>{
              const image=event.currentTarget.querySelector("img");
              if(image && !parkImageHitAt(image,event.clientX,event.clientY,layoutOwner.flipped)) return;
              const {width,height}=sceneDragScale(), start=layoutOwner;
              startLayoutDrag(event,(dx,dy)=>({kind:"owner",position:{...start,xPct:Math.max(0,Math.min(1,start.xPct+dx/width)),yPct:Math.max(0,Math.min(1,start.yPct+dy/height))}}));
            }} : undefined}/>}
          {roomItems.filter(item => kind === "decor" ? item.kind === "decor" || item.kind === "mini_pet" || item.effectType === "sleep" : item.kind === "effect" && item.effectType !== "sleep").map(item => {
            const pos = objectPosition(item);
            const asset = item.kind === "decor" ? assetFor(item.assetId) : undefined;
            const miniPet = item.kind === "mini_pet" ? miniPetsById.get(item.assetId ?? "") : undefined;
            const sleepingOnSpot = !!miniPet && worldMiniPetSleeping({ ...item, ...pos }, roomSleepSpots, interiorW, interiorH, interiorW / 850);
            const sleeping = !!miniPet && (sleepingOnSpot || worldLighting.animalsSleeping);
            const px = item.size * interiorW / 850;
            const roomDoor = isRoomDoor(item);
            return <button key={item.id} type="button"
              data-testid={`world-interior-item-${item.id}`}
              className="pointer-events-auto absolute touch-none rounded border border-transparent focus-visible:border-[#f5ce73]"
              style={{
                left: pos.xPct * interiorW, top: pos.yPct * interiorH, width: px, height: px,
                pointerEvents:buttonMode || bankerMode ? "none" : undefined,
                transform: `translate(-50%, -50%)${worldSceneRotationCss(item.rotation)}`, zIndex: roomDoor ? 20002 : sleepingOnSpot ? 20001 : item.effectType === "sleep" ? 20000 : Math.round(pos.yPct * 10000),

              }}
              aria-label={roomDoor ? "Room Door" : asset?.name ?? miniPet?.name ?? item.effectType ?? item.kind}
              onPointerDown={event => startObject(event, item, "interior")}
              onPointerMove={moveObject} onPointerUp={finishObject}
              onPointerCancel={cancelObject} onLostPointerCapture={cancelObject}
              onClick={event => {
                if (!roomToolsHidden && event.detail === 0) setSelectedInteriorId(item.id);
                event.stopPropagation();
              }}>
              <span className="pointer-events-none absolute inset-0"
                style={{ transform: item.flipped ? "scaleX(-1)" : undefined }}>
                {asset && <img src={asset.imageUrl} alt="" className="h-full w-full object-contain"
                  style={selectedInteriorId === item.id && !roomToolsHidden ? {
                    filter: "drop-shadow(1px 0 0 #efca79) drop-shadow(-1px 0 0 #efca79) drop-shadow(0 0 4px #e7ba70)",
                  } : undefined} draggable={false} />}
                {miniPet && <MiniPetArtwork pet={miniPet} scene placementId={item.id} sleeping={sleeping}
                  animated={selectedInteriorId !== item.id || sleeping} />}
                {item.kind === "decor" && asset && <SceneRoamArtwork scope="decor-world" sceneId={asset.id} admin sleeping={worldLighting.animalsSleeping} />}
                {item.kind === "decor" && asset?.decorSwim && <DecorSwimFish scene={asset.decorSwim} size={px} sleeping={worldLighting.animalsSleeping} />}
                {roomDoor && <span data-testid="world-editor-room-door" className={"absolute inset-0 grid place-items-center rounded-md border-2 border-dashed " +
                  (selectedInteriorId === item.id ? "border-[#f8e4a0] bg-[#376f4e]/50" : "border-[#e7bb61] bg-[#173e27]/35")}>
                  <span className="rounded bg-[#10291d]/90 px-1 text-[10px] text-[#ffe1a2]">{roomDoorImage(item) ? "Room Door" : "Upload Room"}</span>
                </span>}
                {item.kind === "effect" && item.effectType && !roomDoor &&
                  <span className="absolute inset-0" style={{
                    opacity: item.effectType === "warm_glow" ? previewSunlightStrength : 1,
                    transition: "opacity 1200ms linear",
                  }}>
                    <ParkEffectVisual type={item.effectType as ParkEffectType} color={item.effectColor ?? undefined} reducedMotion={false} adminPreview interior />
                  </span>}
              </span>
            </button>;
          })}
        </div>)}
        {!buttonMode && roomCostume.query.data && hatcherySpots(roomCostume.query.data).map(spot=><div key={spot.id} className="pointer-events-none absolute z-10 rounded-full border border-dashed border-amber-200/75 bg-[#12291a]/40 grid place-items-center text-xs text-amber-100" style={{left:spot.x*100+"%",top:spot.y*100+"%",width:spot.width*100+"%",height:spot.height*100+"%"}}>Hatching Spot</div>)}
        {layoutBed && !buttonMode && !bankerMode && <WorldCostumeBedArtwork bed={layoutBed} width={interiorW} height={interiorH} editor
          dragProps={directLayout ? {...roomLayout.handlers,onPointerDown:event=>{
            const image=event.currentTarget.querySelector("img");
            if(image && !parkImageHitAt(image,event.clientX,event.clientY,false)) return;
            const {width,height}=sceneDragScale(), start=layoutBed;
            startLayoutDrag(event,(dx,dy)=>({kind:"bed",bed:{...start,position:{...start.position,
              xPct:Math.max(0,Math.min(1,start.position.xPct+dx/width)),yPct:Math.max(0,Math.min(1,start.position.yPct+dy/height))}}}));
          }} : undefined}/>}
        {layoutCircle && !buttonMode && <div data-testid="world-editor-costume-circle" role={directLayout?"img":undefined} aria-label="Select Pet circle"
          className={"absolute z-10 rounded-full " + (directLayout ? "pointer-events-auto cursor-move touch-none" : "pointer-events-none")}
          style={{left: layoutCircle.x * 100 + "%", top: layoutCircle.y * 100 + "%", width: layoutCircle.width * 100 + "%", height: layoutCircle.height * 100 + "%"}}
          {...(directLayout ? {...roomLayout.handlers,onPointerDown:(event:ReactPointerEvent<HTMLDivElement>)=>{
            const {width,height}=sceneDragScale(), start=layoutCircle;
            startLayoutDrag(event,(dx,dy)=>({kind:"circle",button:positionRoomButton(start,start.x+dx/width,start.y+dy/height)}));
          }} : {})}><WorldSelectPetCircle/></div>}
        {activeBuilding.isShop && !buttonMode && <WorldShopShelf key={activeBuilding.id} worldId={worldId} building={activeBuilding}
          roomWidth={interiorW} roomHeight={interiorH} roomPoint={roomPoint}
          visibleRoomWidth={Math.min(1, size.width / interiorW)}
          visibleRoomHeight={Math.min(1, size.height / interiorH)}
          onChanged={(shopItemIds, shopItemPlacements) => {
            cache.setQueryData<WorldSceneContent>(sceneQueryKey, current => current ? {
              ...current, placements: current.placements.map(placement => placement.id === activeBuilding.id
                ? { ...placement, shopItemIds, shopItemPlacements } : placement),
            } : current);
            void cache.invalidateQueries({ queryKey: sceneQueryKey });
          }}
          decorSelected={selectedInteriorId !== null} onSelectionChange={onShopSelectionChange} />}
        </>}
      </div> : <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-[#decba0]">
        This building has no interior artwork yet. Choose Add Old World Page or upload a room image.
      </div>}

      {activeBuilding && roomArtworkReady && layoutBar && <WorldCostumeBarHud editor config={layoutBar}
        dragProps={directLayout ? {...roomLayout.handlers,onPointerDown:event=>{
          const frame=event.currentTarget.getBoundingClientRect(), bounds=event.currentTarget.parentElement?.getBoundingClientRect();
          if(!bounds)return;
          const start=layoutBar, position=start.position??DEFAULT_COSTUME_BAR_POSITION;
          startLayoutDrag(event,(dx,dy)=>({kind:"bar",bar:{...start,position:moveCostumeBar(position,dx,dy,bounds.width-frame.width,bounds.height-frame.height)}}));
        }} : undefined}/>}
      {activeBuilding && interiorImageUrl && !roomArtworkReady && <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-[#decba0]"
        role={interiorArtworkError === interiorImageUrl ? "alert" : "status"}>
        {interiorArtworkError === interiorImageUrl ? "Room artwork could not be loaded. Exit and reopen the room." : "Loading room artwork…"}
      </div>}

      {bankerMode && activeBuilding && roomArtworkReady && (
        roomBank.data && roomBanker ? <WorldBankerPlacementEditor key={worldId + ":" + activeBuilding.id + ":" + roomBanker.id}
          worldId={worldId} buildingId={activeBuilding.id} config={{ ...roomBank.data, bankerPlacement: roomBank.data.bankerPlacement ?? DEFAULT_BANKER_PLACEMENT }}
          banker={roomBanker} width={interiorW} height={interiorH} panX={roomCamera.pan.x} onClose={() => setBankerMode(false)}/>
        : costumeConfig && roomBanker && roomCostume.query.data ? <WorldBankerPlacementEditor key={"owner:" + worldId + ":" + activeBuilding.id + ":" + roomBanker.id}
          worldId={worldId} buildingId={activeBuilding.id} role="shop owner" config={{ revision: roomCostume.query.data.revision, bankerPlacement: {...costumeConfig.ownerPosition, revision: 0} }}
          banker={roomBanker} width={interiorW} height={interiorH} panX={roomCamera.pan.x} onClose={() => setBankerMode(false)}
          saveOwner={(position, revision, npcId) => {
            const base = roomCostume.query.data;
            if (base?.revision !== revision || base.costumeShop?.ownerNpcId !== npcId) return Promise.resolve(false);
            return roomCostume.save({...base.costumeShop, ownerPosition: position}, base);
          }}/>
        : hatcheryNpc && roomBanker && roomHatchery.query.data ? <WorldBankerPlacementEditor key={"hatchery:" + worldId + ":" + activeBuilding.id + ":" + roomBanker.id}
          worldId={worldId} buildingId={activeBuilding.id} role="hatchery NPC" config={{revision:roomHatchery.query.data.revision,bankerPlacement:{...hatcheryNpc.position,revision:0}}}
          banker={roomBanker} width={interiorW} height={interiorH} panX={roomCamera.pan.x} onClose={()=>setBankerMode(false)}
          saveOwner={(position,revision,npcId)=>{
            const base=roomHatchery.query.data;
            if(base?.revision!==revision || base.hatcheryNpc?.npcId!==npcId)return Promise.resolve(false);
            return roomHatchery.save({...base.hatcheryNpc,position},base);
          }}/>
        : <button type="button" className="absolute bottom-3 inset-x-3 z-30 rounded-lg bg-[#10291d] p-3 text-amber-100" onClick={() => setBankerMode(false)}>NPC unavailable · Return to tools</button>
      )}
      {buttonMode && activeBuilding && roomArtworkReady && <WorldRoomButtonEditor key={worldId+":"+activeBuilding.id}
        worldId={worldId} buildingId={activeBuilding.id} width={interiorW} height={interiorH} panX={roomCamera.pan.x}
        viewportWidth={size.width} center={roomPoint} selectPet={!!costumeConfig} hatchery={roomCostume.query.data?.roomPurpose==="hatchery"} onClose={()=>setButtonMode(false)}/>}
      {roamMode && (!activeBuilding || roomArtworkReady) && <SceneRoamEditor
        key={worldId+":"+(activeBuilding?.id??"outdoors")+":"+roamMode} scope="world"
        sceneId={activeBuilding?worldId+"-"+activeBuilding.id:worldId} initialMode={roamMode} sleeping={worldLighting.animalsSleeping}
        worldView={{width:activeBuilding?interiorW:camera.sceneWidth,height:activeBuilding?interiorH:camera.sceneHeight,
          x:activeBuilding?roomCamera.pan.x:actualPan.x,y:activeBuilding?0:actualPan.y,onClose:()=>setRoamMode(null)}} />}
      {fishMode && (!activeBuilding || roomArtworkReady) && <WorldFishEditor
        key={worldId + ":" + (activeBuilding?.id ?? "outdoors")}
        worldId={worldId} worldName={attraction ? "Attraction" : world.defaultName} buildingId={activeBuilding?.id ?? null} groundLevel={groundLevel}
        areas={content.swimAreas ?? []} swimFish={content.swimFish} width={activeBuilding ? interiorW : camera.sceneWidth} height={activeBuilding ? interiorH : camera.sceneHeight}
        panX={activeBuilding ? roomCamera.pan.x : actualPan.x} panY={activeBuilding ? 0 : actualPan.y}
        viewportWidth={size.width} viewportHeight={size.height} onClose={() => setFishMode(false)}
        onSaved={saved => {
          cache.setQueryData<WorldSceneContent>(sceneQueryKey, old => old ? {...old, ...saved} : old);
          void cache.invalidateQueries({queryKey: ["/api/worlds", worldId, "player-scene"]});
        }} />}
      {paintMode && !activeBuilding && <WorldTerrainBrush
        worldId={worldId} raised viewportWidth={size.width} viewportHeight={size.height}
        sceneWidth={camera.sceneWidth} sceneHeight={camera.sceneHeight}
        worldWidth={camera.worldWidth} worldHeight={camera.worldHeight}
        panX={actualPan.x} panY={actualPan.y} scale={camera.scale}
        groundTheme={groundTheme} onExit={() => setPaintMode(false)}
        zoom={zoom} minZoom={minZoom} onZoom={value => changeZoom(value)}
        hasTerrain={content.placements.some(p => p.kind === "terrain")}
        onSaved={() => void cache.invalidateQueries({ queryKey: sceneQueryKey })}
        onGroundTheme={async (theme: WorldGroundTheme) => {
          const response = await apiRequest("PUT", `/api/admin/world-editor/${worldId}/draft`,
            { groundLevel, groundTheme: theme });
          cache.setQueryData(queryKey, await response.json());
          setEdited(null);
        }} />}
    </div>

    {!trailMode && <header className="pointer-events-none absolute inset-x-0 top-0 z-30 px-3 pt-[max(12px,env(safe-area-inset-top))] font-fantasy">
      <div className="flex items-center justify-between gap-2">
        <button type="button" data-testid="button-world-draft-back" onClick={() => navigate(backPath)}
          className="pointer-events-auto shrink-0 rounded-full border border-amber-500/30 bg-black/75 px-3 py-2 text-sm text-[#f5cf64]">
          ← Back
        </button>
        <h1 className="min-w-0 truncate rounded-full bg-black/65 px-3 py-2 text-center text-sm font-semibold tracking-wider text-[#f5cf64]">
          {attraction ? "Attraction" : world.defaultName}
        </h1>
        {activeBuilding ? <button type="button"
          className="pointer-events-auto shrink-0 rounded-full border border-amber-500/30 bg-black/75 px-3 py-2 text-xs text-[#f5cf64]"
          onClick={() => { setActiveBuildingId(null); setSelectedInteriorId(null); }}>Exit Room</button> :
          <button type="button" aria-label="Expand Ground"
            disabled={editingAreas || paintMode || editingEntry || saveEntry.isPending || saveDraft.isPending || groundLevel >= maxGroundLevel}
            onClick={() => changeLevel(groundLevel + 1)}
            className="pointer-events-auto shrink-0 rounded-full border border-amber-500/30 bg-black/75 px-3 py-2 text-sm text-[#f5cf64] disabled:opacity-50">
            {saveDraft.isPending ? "Expanding…" : groundLevel >= maxGroundLevel ? "Full" : "⛶ Expand"}
          </button>}
      </div>
      {!activeBuilding && !editingAreas && !paintMode && <div className="mt-2 flex flex-wrap items-center gap-2 justify-start">
        <button type="button" data-testid="world-entry-point-toggle" aria-pressed={editingEntry}
          disabled={saveEntry.isPending || saveDraft.isPending}
          className="pointer-events-auto rounded-full border border-amber-500/30 bg-black/75 px-3 py-2 text-xs text-[#f5cf64] disabled:opacity-50"
          onClick={() => {
            setEditingEntry(!editingEntry);
            if (!editingEntry) {
              setSelectedId(null);
              setPan(worldEditorClampCamera({ x: size.width / 2 - entryPoint.xPct * camera.sceneWidth,
                y: size.height / 2 - entryPoint.yPct * camera.sceneHeight }, camera, size));
            }
          }}>{editingEntry ? "Done moving entry" : "Move player entry"}</button>
        <button type="button" data-testid="world-add-building-trail" disabled={draft.isLoading || scene.isLoading || saveDraft.isPending || saveEntry.isPending || editingEntry || busyPlacement}
          className="pointer-events-auto rounded-full border border-amber-500/30 bg-black/75 px-3 py-2 text-xs text-[#f5cf64] disabled:opacity-50"
          onClick={openTrail}>Add Building Trail</button>
        {attraction && <>
          <HolidayEventAdminControls key={worldId} worldId={worldId}/>
          <button type="button" data-testid="attraction-scene-dimmer" aria-expanded={dimmerOpen} disabled={saveSceneDimmer.isPending}
            className="pointer-events-auto rounded-lg border border-amber-500/40 bg-black/75 px-3 py-2 text-xs text-[#f5cf64]"
            onClick={()=>{setDimmerOpen(!dimmerOpen);setDimmerDraft(null);}}>Scene Dimmer</button>
        </>}
      </div>}
      {attraction && !activeBuilding && !editingAreas && !paintMode && dimmerOpen && <div className="pointer-events-auto mt-2 max-w-sm space-y-2 rounded-lg border border-amber-500/50 bg-[#10291d]/95 p-3 text-xs text-amber-100">
        <label htmlFor="attraction-dimmer-range" className="flex justify-between font-semibold">Scene lighting <span>{dimmer}% dim</span></label>
        <input id="attraction-dimmer-range" aria-label="Scene dimmer" data-testid="attraction-dimmer-range" type="range" min={0} max={100} step={1}
          value={dimmer} disabled={saveSceneDimmer.isPending} onChange={e=>setDimmerDraft(Number(e.target.value))} className="w-full accent-amber-400"/>
        <div className="flex items-center justify-between gap-2">
          <p className="flex-1 leading-snug">{fixedLighting?"Holiday events keep this lighting at all times.":"Preview the base lighting. Regular attractions still follow day and night."}</p>
          <button type="button" className="rounded-md border border-amber-500/60 px-3 py-2 font-semibold disabled:opacity-40" disabled={saveSceneDimmer.isPending||dimmer===savedDimmer} onClick={()=>saveSceneDimmer.mutate(dimmer)}>Save Scene Lighting</button>
        </div>
      </div>}
      {/* Tools float over the scene; hide them temporarily to reach the floor
          without ever moving the room up/down or changing its scale. */}
      {activeBuilding && roomArtworkReady && !editingAreas && <div className="mt-2 flex justify-end gap-2">
        {!editingShopItem && <button type="button" data-testid="button-world-room-toggle-tools" aria-expanded={!roomToolsHidden}
          aria-label={roomToolsHidden ? "Show room tools" : "Hide room tools"}
          className="pointer-events-auto rounded-full border border-amber-500/30 bg-black/75 px-3 py-2 text-xs text-[#f5cf64]"
          onClick={() => setRoomToolsHidden(hidden => !hidden)}>
          {roomToolsHidden ? "Show tools" : "Hide tools"}
        </button>}
      </div>}
    </header>}
    {trailMode && <WorldBuildingTrailEditor mode={trailMode} hidden={trailHidden}
      buildingId={trailBuildingId} buildings={trailBuildings} trails={savedTrails} pointCount={trailPoints.length} busy={saveTrail.isPending}
      onMode={mode => { trailTap.current = null; setTrailMode(mode); }}
      onHidden={setTrailHidden} onChoose={chooseTrail} onUndo={() => setTrailPoints(points => points.slice(0, -1))}
      onClear={() => setTrailPoints([])} onSave={() => saveTrail.mutate(trailPoints)}
      onRemove={() => { if (window.confirm("Remove this building's saved trail?")) saveTrail.mutate(null); }}
      onClose={closeTrail}/>}
    {!trailMode && !editingAreas && !paintMode && !activeBuilding && <div className="pointer-events-none absolute inset-x-3 z-10 flex justify-center"
      style={{ bottom: "max(8px, env(safe-area-inset-bottom, 0px))" }}>
      <span className="rounded-lg bg-black/70 px-3 py-1.5 text-[11px] text-amber-200">
        Saved edits update the player world when unlocked
      </span>
    </div>}

    {(draft.isLoading || scene.isLoading || draft.isError || scene.isError) ?
      <div className="absolute z-40 inset-0 flex items-center justify-center bg-[#0d1f17]/90 p-5 text-center text-sm">
        {draft.isError || scene.isError ? "Saved world could not be loaded. Return to map and retry." : "Loading world editor…"}
      </div> : !trailMode && !editingAreas && !paintMode && <WorldSceneControls
        worldId={worldId} scene={content} worldSize={{ width: camera.worldWidth, height: camera.worldHeight }} selected={selected} selectedInterior={selectedInterior}
        activeBuilding={activeBuilding} shopItemEditing={editingShopItem} placementPoint={createPoint}
        roomToolsHidden={!!activeBuilding && roomToolsHidden}
        interiorDarkness={interiorDarkness}
        interiorPreviewClock={interiorPreviewClock} onInteriorPreviewClockChange={setInteriorPreviewClock}
        darknessSaving={darknessSaving}
        onInteriorDarknessChange={changeInteriorDarkness} onInteriorDarknessCommit={() => void saveInteriorDarkness()}
        onChanged={() => void cache.invalidateQueries({ queryKey: sceneQueryKey })}
        onSelect={id => { resetPageGesture(); setSelectedId(id); }} onSelectInterior={setSelectedInteriorId}
        selectedPageAvailable={!!selectedPage}
        onEnter={id => { const item = content.placements.find(p => p.id === id && p.kind === "building"); if(item) enterBuilding(item); }}
        onPaint={() => { setEditingEntry(false); setPaintMode(true); }}
        onMoveBanker={()=>{if(activeBuilding&&roomArtworkReady){setSelectedInteriorId(null);setBankerMode(true);}}}
        onMoveShopOwner={()=>{if(activeBuilding&&roomArtworkReady){setSelectedInteriorId(null);setBankerMode(true);}}}
        hatcheryRoom={roomCostume.query.data?.roomPurpose==="hatchery"}
        onRoomButtons={()=>{if(activeBuilding&&roomArtworkReady){setSelectedInteriorId(null);setButtonMode(true);}}}
        onRoam={mode=>{if(!activeBuilding||roomArtworkReady){setEditingEntry(false);setSelectedId(null);setSelectedInteriorId(null);setRoamMode(mode);}}}
        onFish={() => { if (!activeBuilding || roomArtworkReady) { setEditingEntry(false); setSelectedId(null); setSelectedInteriorId(null); setFishMode(true); } }}
        />}
    {beauWheel.notice && <div role="status" className="pointer-events-none absolute inset-x-5 top-20 z-50 rounded-xl border border-[#b99952] bg-[#122a20]/95 p-3 text-center text-sm text-[#f6da97]">
      {beauWheel.notice}
    </div>}
    {beauWheel.state && <BeauPrizeWheelDialog state={beauWheel.state} onClose={beauWheel.close} onStateChange={beauWheel.onStateChange} />}
  </div>;
}
