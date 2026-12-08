import { WorldWalkPerformance } from "@/lib/worldWalkPerformance";
import WorldWalkPerformancePanel from "@/components/world/WorldWalkPerformancePanel";
import { flushSync } from "react-dom";
import { worldProximityIndex, worldProximityBounds } from "@/lib/worldProximityIndex";
import { applyAttractionDimmer } from "@/lib/homeOutdoorLighting";
import HolidayEventHud, { useHolidayEvent } from "@/components/world/HolidayEventHud";
import { entranceStatus, HOLIDAY_ENDED_MESSAGE } from "@shared/worlds/holidayEvent";
import { useWelcomeQuestContext } from "@/hooks/useWelcomeQuest";
import { WelcomeQuestDialogue, WelcomeChoice, WelcomeWatcherPortrait } from "@/components/WelcomeQuestGuide";
import { attractionSceneId, parseAttractionSceneId } from "@shared/worlds/worldAttractions";
import WorldHatchery from "@/components/world/WorldHatchery";
import { PlayerBuildingTrailArtwork } from "@/components/world/WorldHatchery.Trail";
import "@/components/world/WorldHatchery.Trail.css";
import WorldPetAccessoryPanel from "@/components/world/WorldPetAccessoryPanel";
import { worldDoorAreas, worldDoorEntered, worldDoorTarget, isRoomDoor, roomDoorImage } from "@shared/worlds/worldDoors";
import WorldCostumeBedArtwork from "@/components/world/WorldCostumeBedArtwork";
import WorldCostumeMiniPetPicker from "@/components/world/WorldCostumeMiniPetPicker";
import { costumeDisplayPets, costumePetName } from "@/lib/costumeShopPets";
import WorldCostumeBarHud from "@/components/world/WorldCostumeBarHud";
import WorldSelectPetCircle from "@/components/world/WorldSelectPetCircle";
import PetCostumeEquipmentSection from "@/components/PetCostumeEquipmentSection";
import { DEFAULT_COSTUME_BAR } from "@shared/worlds/worldCostumeShop";
import WorldCostumePetPicker, { type CostumeDisplayPet } from "@/components/world/WorldCostumePetPicker";
import PetParkPetPortrait from "@/components/PetParkPetPortrait";
import { bankButtonAction, playerBankUrl, type BankAction } from "@shared/worlds/worldBanks";
import { usePlayerWorldBank } from "@/lib/worldBankApi";
import { lockBoxTileBounds } from "@shared/worlds/worldBankLockBoxes";
import { usePlayerLockBoxes } from "@/lib/worldBankApi";
import WorldInteriorSparkle from "@/components/world/WorldInteriorSparkle";
import WorldBankerArtwork from "@/components/world/WorldBankerArtwork";
import { DEFAULT_BANKER_PLACEMENT } from "@shared/worlds/worldBanks";
import { LonelleDialogue, LonelleLockedDialog, type LonelleRun } from "@/components/world/LonelleQuestDialog";
import LonelleShopTour from "@/components/world/LonelleShopTour";
import { isLonelleNpc, type LonelleQuestView } from "@shared/worlds/lonelleQuest";
import WorldBankDialog, { BankerGuideFigure, GuideChoice } from "@/components/world/WorldBankDialog";
import WorldBankLockBoxPanel, { lockBoxLabel } from "@/components/world/WorldBankLockBoxPanel";
import WorldBankPanel from "@/components/world/WorldBankPanel";
import { worldQuestItemPlacementView, WORLD_PICKUP_RADIUS, nearestWorldPickup, pickupReachable, type WorldQuestItemView, type WorldQuestItemScene } from "@shared/worlds/worldQuestItems";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import DecorSwimFish from "@/components/DecorSwimFish";
import EnemyPartArtwork from "@/components/EnemyPartArtwork";
import WorldSceneRoamingArtwork from "@/components/WorldSceneRoamingArtwork";
import { worldEnemyPlacementView, type WorldEnemyCatalogEntry } from "@shared/worlds/worldEnemyPlacements";
import WorldSwimFish from "@/components/WorldSwimFish";
import SceneRoamArtwork from "@/components/SceneRoamArtwork";
import type { WorldSwimScene } from "@shared/worlds/worldSwimAreas";
import { MiniPetArtwork, SceneCharacterMotionStyles, sceneNpcIdleClass } from "@/components/MiniPetRenderer";
import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type SyntheticEvent, type MutableRefObject } from "react";
import { useLocation, useSearch } from "wouter";
import armorIcon from "@assets/accessory_swamp_armor.png";
import ClearingEquipmentModal from "@/components/ClearingEquipmentModal";
import { ClearingInventoryPanel } from "@/components/ClearingEquipmentPanels";
import { useClearingEquipment } from "@/hooks/useClearingEquipment";
import worldBagIcon from "@assets/generated_images/icon_powerup_bag.png";
import elysianArmorIcon from "@assets/uploads/ElysianArmorEquipIcon.png";
import elysianAttackIcon from "@assets/uploads/ElysianAttackButton.png";
import openHandIcon from "@assets/uploads/OpenHand.png";
import closedHandIcon from "@assets/uploads/ClosedHand.png";
import elysianBagIcon from "@assets/uploads/ElysianInventoryIcon.png";
import { isWorldBagItems, sampleWorldFollowerTrail, type WorldBagItem } from "@shared/worlds/worldBag";
import { WORLD_PARTY_PET_SCALE, WORLD_PARTY_TRAIL_SPACING, WORLD_PARTY_EXIT_RADIUS, worldEnemyFeet, worldPartyNearEnemies, WORLD_CHEST_OPEN_RADIUS, WORLD_WEAPON_REQUIRED_MESSAGE, worldDistance, type WorldCombatChest, type WorldCombatEnemy, orderWorldBag, moveWorldBagItem, nearestWorldEnemy, nearbyWorldLoot } from "@shared/worlds/worldExplorationCombat";
import { usePlayerPetTeam } from "@/hooks/usePlayerPetTeam";
import { eligiblePetIds } from "@/lib/playerPetTeam";
import { useWorldExplorationCombat } from "@/hooks/useWorldExplorationCombat";
import WorldExplorationLoot from "@/components/world/WorldExplorationLoot";
import WorldExploreBag from "@/components/world/WorldExploreBag";
import { Sword } from "lucide-react";
import { REALM_NAV_BOOK_SIZE, REALM_NAV_BOOK_BOTTOM } from "@/lib/realmNavCorner";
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
import PlayerPetParkShopShelf from "@/components/PetParkShopShelf.player";
import { gardenCropArtPhase, gardenCropProgress, gardenItemNeedsRefill, gardenPlotIsTilled, type GardenPlayerState } from "@shared/garden";
import { HomeInteriorDarknessLayer } from "@/components/HomeInteriorEffect";
import WorldInteriorNightArtwork from "@/components/world/WorldInteriorNightArtwork";
import { parkDepthIndex } from "@/lib/petParkDepth";
import { decorDrawDepth } from "@shared/decorSurface";
import { worldInteriorLights } from "@/lib/worldInteriorLighting";
import type { ParkEffectType } from "@shared/petParkEffects";
import { chooseNpcMessage, getNpcQuestAssociations, parseNpcMetadata } from "@/lib/npcMetadata";
import { ParkEffectVisual } from "@/components/ParkEffectVisual";
import WorldDecorEffects from "@/components/world-editor/WorldDecorEffects";
import { useHomeOutdoorLighting } from "@/components/HomeOutdoorAtmosphere";
import { WORLD_NPC_AWAY_MESSAGE, worldNpcsAvailableAt } from "@shared/worlds/worldNpcAvailability";
import { detectedPlayerTimeZone } from "@shared/playerTimeZone";
import OutdoorAtmosphere from "@/components/WorldOutdoorAtmosphere";
import { parkOutdoorLightEffects, parkOutdoorFireflyFields } from "@shared/petParkAtmosphere";
import { parkOutdoorEffectOpacity, parkSceneDarkness } from "@/lib/parkSceneLighting";
import { worldGroundPalette, worldGroundRenderTheme } from "@/lib/worldGroundPalette";
import { isParkSoftPath, isParkStonePath, isParkWaterPath, isParkConnectedPath, isParkTerrainDetail, parkTerrainHeightRatio } from "@shared/petParkTerrainDetails";
import {
  worldEditorCameraGeometry, worldEditorClampCamera, worldEditorMinZoom,
} from "@/lib/worldEditorCamera";
import { clampPlayerWorldZoom } from "@shared/worlds/worldScenePublication";
import { worldSceneRotationCss, worldSceneRotatedSquareExtent, worldSleepSpots, worldMiniPetSleeping } from "@shared/worlds/worldSceneContent";
import type { SceneMiniPet } from "@shared/miniPet";
import type { WorldSceneAsset, WorldSceneInteriorItem, WorldScenePlacement } from "@shared/worlds/worldSceneContent";
import { isRetiredBayouLocationId, ELYSIAN_BAYOU_WORLD_ID, ELYSIAN_MIXING_TREE_HREF } from "@shared/worlds/elysianBayou";
import { buildingMiniGameActivity, resolveWorldSceneAction, resolveWorldSceneInteriorAction, type WorldSceneAction, type WorldSceneFishingAction } from "@shared/worlds/worldSceneActions";
import WorldSceneArtwork from "@/components/world/WorldSceneArtwork";
import { HOME_TOUCH_SURFACE_STYLE, homeCameraPointerDelta, observeHomeViewport, safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { playerWorldSceneQuery, playerWorldArtworkVisibility, playerWorldPlacementIndex, playerWorldCullOrigin, PLAYER_WORLD_CULL_CELL, PLAYER_WORLD_CAMERA_PADDING, playerWorldCameraNeedsCommit, playerWorldCameraPreview, playerWorldCameraPreviewCoversViewport, playerWorldStableActorDepth, PLAYER_WORLD_INITIAL_ZOOM, playerWorldRoomCamera, type PlayerScene } from "@/lib/playerWorldScene";
import BeauPrizeWheelDialog from "@/components/world/BeauPrizeWheelDialog";
import { useWorldSceneBeauWheel } from "@/components/world/useWorldSceneBeauWheel";

import { FLOATING_WALK_JOYSTICK_SIZE, FLOATING_WALK_JOYSTICK_EDGE_GAP } from "@/components/FloatingWalkJoystick";
import { WorldJoystick, WorldWalkRig, type WorldJoystickHandle, type WorldWalkRigHandle } from "@/components/world/WorldWalkVisuals";
import { WorldArtworkQueue } from "@/lib/worldArtworkQueue";
import { fetchPlayerAvatar, playerAvatarQueryKey, wardrobeLayers, type PlayerAvatarState } from "@/lib/playerAvatarWardrobe";
import { usePetWalkController } from "@/hooks/usePetWalkController";
import { playClick } from "@/lib/sounds";
import { showClickSparkles } from "@/lib/interactionEffects";
import { bindWorldPointerInput, worldGestureViewportInvalidated, WORLD_JOYSTICK_HOLD_MS, worldWalkDeflected, worldIntentionalWalk, worldJoystickCenter, worldTapSlop, worldShortTap, worldPlacementLocal, worldTerrainHitIndex } from "@/lib/worldSceneInput";
import { useWorldArtworkMasks } from "@/hooks/useWorldArtworkMasks";
import { useWorldEntryReady } from "@/hooks/useWorldEntryReady";
import { worldArtworkUrl, worldRoomPreviewUrl } from "@shared/worlds/worldArtworkSize";
import WorldRoomTransition from "@/components/world/WorldRoomTransition";
import NewWorldLoadingOverlay from "@/components/world/NewWorldLoadingOverlay";
import { WORLD_AVATAR_SIZE, WORLD_WALK_SPAWN, worldWalkBounds, worldWalkBarrierHint, worldWalkArtworkAffectsTraversal, worldWalkCameraPan, worldWalkCollision, worldWalkPlacementDepth, worldWalkPlacementDepthAt, worldWalkSpawn, createWorldWalkResolver } from "@/lib/worldSceneWalk";

import { advanceWorldWalkGait, REST_WORLD_GAIT, worldRearFacing } from "@/lib/worldWalkGait";

const WorldSceneSoulExchange = lazy(() => import("@/components/world/WorldSceneSoulExchange"));
const WorldSceneFishingDialog = lazy(() => import("@/components/world/WorldSceneFishingDialog"));
const SellFishPage = lazy(() => import("@/pages/SellFishPage"));

type Point = { x: number; y: number };
const WalkingCharacter = memo(WorldWalkRig);
const PetParkTerrain = memo(PetParkTerrainComponent);
const WorldOutdoorAtmosphereLayer = memo(OutdoorAtmosphere);
const WorldRoamLayer = memo(SceneRoamArtwork);

/** A camera-cell refresh changes visibility at its edges, not the artwork
 * of every still-visible placement. Memoize each subtree (including its
 * image, roam queries, effects and button) and preserve its DOM registration.
 * Loading priority is refreshed when a placement enters a new visibility band. */
const PlayerScenePlacementArtwork = memo(function PlayerScenePlacementArtwork({
  p, asset, npc, miniPet, enemy, action, visible, nearby, effectsNearby, sleeping,
  sceneWidth, sceneHeight, worldWidth, worldHeight, size, height, normalDepth,
  isInteractive, disabled, tilled, localLegacyId, worldId,
  animalsSleeping, daylightStrength, nightStrength, fireflyStrength, lampStrength,
  hatcheryMarker, lonelleMarker, beauMarker, combatEnemy, placementNodes, activateLatest, artworkQueue,
  queueArtworkMask, readDistance,
}: {
  p: WorldScenePlacement; asset: WorldSceneAsset | null | undefined; npc: PlayerScene["npcs"][number] | null | undefined;
  miniPet?: SceneMiniPet; enemy?: WorldEnemyCatalogEntry; action?: WorldSceneAction;
  visible: boolean; nearby: boolean; effectsNearby: boolean; sleeping: boolean;
  sceneWidth: number; sceneHeight: number; worldWidth: number; worldHeight: number;
  size: number; height: number; normalDepth: number; isInteractive: boolean; disabled: boolean;
  tilled: boolean; localLegacyId: string | null; worldId: string;
  animalsSleeping: boolean; daylightStrength: number; nightStrength: number; fireflyStrength: number; lampStrength: number;
  hatcheryMarker: boolean; lonelleMarker: boolean; beauMarker: boolean; combatEnemy?: WorldCombatEnemy;
  placementNodes: MutableRefObject<Map<string, HTMLDivElement>>;
  activateLatest: MutableRefObject<(p: WorldScenePlacement) => void>;
  artworkQueue: WorldArtworkQueue;
  queueArtworkMask: ReturnType<typeof useWorldArtworkMasks>["queue"];
  readDistance: (p: WorldScenePlacement) => number;
}) {
  const registerNode = useCallback((node: HTMLDivElement | null) => {
    if (node) placementNodes.current.set(p.id, node); else placementNodes.current.delete(p.id);
  }, [p.id, placementNodes]);
  const art = asset?.imageUrl ?? npc?.imageUrl ?? p.questItem?.imageUrl ?? null;
  const isGardenPlot = p.kind === "terrain" && p.effectType === "garden_plot";
  const isWaterSource = p.kind === "decor" && p.isWaterSource;
  const affectsTraversal = worldWalkArtworkAffectsTraversal(p);
  const importantMask = isInteractive || affectsTraversal;
  const needsMask = importantMask || (p.kind === "decor" && p.decorSurface === "grass");
  const Surface = isInteractive ? "button" : "div";
  const loadPriority = (visible ? (importantMask ? 0 : 1) : (importantMask ? 2 : 3)) * 10_000 + readDistance(p);
  return <div ref={registerNode}
    data-testid={localLegacyId ? `location-${localLegacyId}` : undefined}
    data-new-world-npc={localLegacyId && p.kind === "npc" ? "true" : undefined}
    data-new-world-janson={worldId === ELYSIAN_BAYOU_WORLD_ID && p.kind === "npc" && isJansonNpc(npc?.name) ? "true" : undefined}
    data-world-scene-action={action}
    data-world-enemy={enemy ? p.id : undefined}
    className="absolute pointer-events-none"
    style={{
      left: p.xPct * sceneWidth, top: p.yPct * sceneHeight, width: size, height,
      transform: `translate(-50%,-50%)${worldSceneRotationCss(p.rotation)}`,
      zIndex: p.kind === "effect" ? 12_000_000 : p.kind === "terrain" ? 1 : decorDrawDepth(p, normalDepth, 2),
      pointerEvents: "none",
    }}>
    <Surface type={isInteractive ? "button" : undefined}
      data-testid={`player-new-world-object-${p.id}`}
      disabled={disabled || undefined}
      data-player-world-placement={isInteractive ? p.id : undefined}
      data-no-click-sound={isInteractive ? "" : undefined}
      data-no-click-sparkle={isInteractive ? "" : undefined}
      data-world-static-art={!isInteractive || undefined}
      onClick={isInteractive ? event => {
        event.stopPropagation();
        if (event.detail === 0) activateLatest.current(p);
      } : undefined}
      aria-label={!isInteractive ? undefined : isGardenPlot ? "Open Garden Plot" : isWaterSource ? "Water Source" : action === "fishing-spot" ? (worldId === ELYSIAN_BAYOU_WORLD_ID ? "Open Elysian Bayou fishing spot" : "Open Haunted Woods fishing spot") : p.questItem ? "Pickup "+p.questItem.name : asset?.name ?? npc?.name ?? miniPet?.name ?? enemy?.name ?? p.kind}
      className="absolute inset-0 h-full w-full border-0 bg-transparent p-0"
      style={{ pointerEvents: isInteractive ? "auto" : "none", touchAction: "none",
        clipPath: isGardenPlot ? "polygon(50% 0%,100% 50%,50% 100%,0% 50%)" : undefined }}>
    <span className="pointer-events-none absolute inset-0" style={{
      transform: p.flipped ? "scaleX(-1)" : undefined,
    }}>
      {nearby && (miniPet || enemy) && <WorldSceneRoamingArtwork id={p.id}
        xPct={p.xPct} yPct={p.yPct} size={p.size} worldWidth={worldWidth} worldHeight={worldHeight}
        flipped={p.flipped} enemy={!!enemy} naturalFacing={enemy?.naturalFacing} animated={visible && !sleeping}>
        {miniPet ? <MiniPetArtwork pet={miniPet} scene worldRoam sleeping={sleeping} placementId={p.id} idleAnimation={p.idleAnimation} animated={visible} />
          : enemy?.parts?.length ? <EnemyPartArtwork parts={enemy.parts} naturalFacing={enemy.naturalFacing} animated={visible} roaming />
          : enemy && <WorldSceneArtwork imageUrl={enemy.imageUrl} cssSize={size} alt="" loading="eager" queue={artworkQueue} loadPriority={loadPriority}
            className="absolute inset-0 h-full w-full object-contain enemy-roam-fallback" draggable={false} />}
      </WorldSceneRoamingArtwork>}
      {nearby && art && <WorldSceneArtwork imageUrl={art} cssSize={size} alt=""
        loading="eager" fetchPriority={visible ? (importantMask ? "high" : "auto") : "low"} queue={artworkQueue} loadPriority={loadPriority}
        data-world-collision-art={needsMask ? p.id : undefined}
        onLoad={event => {
          if (!needsMask) return;
          // Keep masks for placed artwork across camera culling. Evicting
          // an in-use mask would suddenly remove a real collision footprint.
          // Never retain decoded images or read canvas in a frame.
          queueArtworkMask(art, event.currentTarget, affectsTraversal, readDistance(p));
        }}
        className={`absolute inset-0 w-full h-full object-contain ${npc ? sceneNpcIdleClass(p.idleAnimation, visible) : ""}`} draggable={false} />}
      {nearby && p.questItem && !art && <span className="absolute inset-0 grid place-items-center rounded-lg bg-[#10291d]/90 text-center text-xs text-amber-100">{p.questItem.name}</span>}
      {nearby && p.questItem && !p.questItem.collectible && <span className="absolute bottom-0 rounded bg-[#10291d] px-1 text-[10px] text-amber-100">Admin only</span>}
      {visible && p.kind === "decor" && asset && asset.decorRoam !== null &&
        <SceneRoamArtwork scope="decor-world" sceneId={asset.id} data={asset.decorRoam} sleeping={animalsSleeping} />}
      {visible && p.kind === "decor" && asset?.decorSwim && <DecorSwimFish scene={asset.decorSwim} size={size} sleeping={animalsSleeping} />}
      {effectsNearby && p.decorEffects.length > 0 && (p.kind === "decor" || p.kind === "building" || p.kind === "quest_item") && <WorldDecorEffects effects={p.decorEffects}
        sunlightStrength={daylightStrength}
        nightStrength={nightStrength} fireflyStrength={fireflyStrength}
        lampStrength={lampStrength} reducedMotion={false} />}
      {effectsNearby && p.kind === "effect" && p.effectType && <span className="absolute inset-0" style={{
        opacity: parkOutdoorEffectOpacity(p.effectType, nightStrength, fireflyStrength, lampStrength),
      }}><ParkEffectVisual type={p.effectType as ParkEffectType} color={p.effectColor ?? undefined}
        reducedMotion={false} fireflyStrength={fireflyStrength} sceneFireflies /></span>}
      {nearby && p.kind === "terrain" && isParkTerrainDetail(p.effectType) &&
        <PetParkTerrainDetail type={p.effectType} tilled={tilled} />}
    </span>
  </Surface>
  {hatcheryMarker && <span
    className="beau-free-spin-indicator" data-testid="welcome-hatchery-marker" aria-label="Elysian Hatchery — Welcome Quest"><span aria-hidden="true">!</span></span>}
  {lonelleMarker && <span
    className="beau-free-spin-indicator" data-testid="lonelle-quest-marker" aria-label="Lost Scarf available"><span aria-hidden="true">!</span></span>}
  {nearby && enemy && combatEnemy && <div aria-label={enemy.name+" health"} role="progressbar"
    aria-valuemin={0} aria-valuemax={enemy.health} aria-valuenow={combatEnemy.health}
    className="absolute left-[20%] right-[20%] bottom-[5%] h-1.5 overflow-hidden rounded-full border border-amber-200/60 bg-black/75">
    <div className="h-full bg-red-500 transition-[width]" style={{width:Math.max(0,Math.min(100,combatEnemy.health/Math.max(1,enemy.health)*100))+"%"}}/>
  </div>}
  {beauMarker && <span
    className="beau-free-spin-indicator" data-testid="haunted-spin-free-indicator"
    aria-label="Beau has a free spin available"><span aria-hidden="true">!</span></span>}
  </div>;

});

/** Player runtime, separate from admin editing. Garden actions use private player state.
 * All coordinates and terrain painting use the SAME ground/camera system as
 * World Editor. Legacy game locations retain their original stable IDs.
 */
export default function WorldScenePlayerPage({
  worldId, userId, focusJanson = false, onContentReady,
}: { worldId: string; userId?: string; focusJanson?: boolean; onContentReady?: () => void }) {
  const isElysianBayou = worldId === ELYSIAN_BAYOU_WORLD_ID;
  const welcomeQuest = useWelcomeQuestContext();
  const welcomeActive = !!welcomeQuest?.active && isElysianBayou;
  const welcomeStage = welcomeQuest?.view?.progress?.stage;
  const welcomeHatcheryId = welcomeQuest?.view?.hatcheryId;
  const welcomeTravel = welcomeActive && (welcomeStage === "travel" || welcomeStage === "hatchery");
  const [welcomeBayouIntro,setWelcomeBayouIntro] = useState(false);
  const welcomeEntering = useRef(false);
  const attraction = parseAttractionSceneId(worldId);
  const attractionExit = attraction ? `/world/${attraction.parentWorldId}?returnAttraction=${attraction.buildingId}` : "/map";
  const [, navigate] = useLocation();
  const search = useSearch();
  const walkPerformance = useMemo(() => new URLSearchParams(search).get("walkPerf") === "1" ? new WorldWalkPerformance() : null, [search, worldId]);
  const queryClient = useQueryClient();
  const {toast}=useToast();
  const questCollecting=useRef(new Set<string>());
  const [pickupTarget,setPickupTarget]=useState<string|null>(null);
  const pickupTargetRef=useRef<string|null>(null);
  const [pickupPending,setPickupPending]=useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const artworkRef = useRef<HTMLDivElement>(null);
  const terrainMotionRef = useRef<HTMLDivElement>(null);
  const sceneMaskRef = useRef<HTMLDivElement>(null);
  const actorRef = useRef<HTMLDivElement>(null);
  const placementNodes = useRef(new Map<string, HTMLDivElement>());
  const localDepthOverrides = useRef(new Map<string, HTMLDivElement>());
  const localDepthCandidates = useRef<{ index: unknown; cellX: number; cellY: number; items: { p: WorldScenePlacement; left: number; right: number; top: number; bottom: number }[] } | null>(null);
  const joystickVisual = useRef<WorldJoystickHandle>(null);
  const movingRig = useRef<WorldWalkRigHandle>(null);
  const artworkQueue = useMemo(() => new WorldArtworkQueue(), [worldId]);
  // One authoritative world-space feet position. Walking never drives a
  // React render for each position sample; party pets consume the
  // same resolved, collision-safe positions (rather than screen coordinates).
  const actorPosition = useRef<Point>(WORLD_WALK_SPAWN);
  const [bagOpen, setBagOpen] = useState(false);
  const [weaponHint, setWeaponHint] = useState(0);
  const showWeaponHint = () => setWeaponHint(value => value + 1);
  useEffect(() => {
    if (!weaponHint) return;
    const timer = window.setTimeout(() => setWeaponHint(0), 2200);
    return () => window.clearTimeout(timer);
  }, [weaponHint]);
  useEffect(() => setWeaponHint(0), [userId,worldId]);
  const [visitEpoch,setVisitEpoch]=useState(0);
  useEffect(()=>{
    const resume=(event:PageTransitionEvent)=>{if(event.persisted)setVisitEpoch(n=>n+1);};
    window.addEventListener("pageshow",resume);
    return ()=>window.removeEventListener("pageshow",resume);
  },[]);
  const visitId = useMemo(() => crypto.randomUUID(), [userId,worldId,visitEpoch]);
  const [bagOrder,setBagOrder] = useState<string[]>([]);
  const [armorOpen, setArmorOpen] = useState(false);
  const [armorInventoryOpen, setArmorInventoryOpen] = useState(false);
  const equipment = useClearingEquipment(userId, armorOpen || armorInventoryOpen);
  const armorPending = equipment.equip.isPending || equipment.unequip.isPending;
  const armorLoading = equipment.inventory.isPending || equipment.loadout.isPending;
  const armorError = equipment.inventory.isError || equipment.loadout.isError;
  const changeArmor = async (action: () => Promise<unknown>) => {
    try { await action(); toast({title:"Armor saved"}); }
    catch (error) {
      toast({title:"Could not update armor",description:error instanceof Error ? error.message : undefined, variant:"destructive"});
      throw error;
    }
  };
  const bag = useQuery<WorldBagItem[]>({
    queryKey: ["world-exploration-bag", userId, worldId, visitId], enabled: !!userId, refetchInterval: query=>!welcomeActive&&query.state.data?.length?8_000:false,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/worlds/" + encodeURIComponent(worldId) + "/exploration-bag?visit="+encodeURIComponent(visitId),
        { credentials: "include", signal, cache: "no-store" });
      if (!response.ok) throw new Error("Could not load world rewards");
      const data: unknown = await response.json();
      if (!isWorldBagItems(data)) throw new Error("Invalid world rewards");
      return data;
    },
  });
  const groundUrl="/api/worlds/"+encodeURIComponent(worldId)+"/exploration-bag/ground";
  const groundQueryKey=["world-bag-ground",userId,worldId,visitId];
  const ground=useQuery<WorldQuestItemView[]>({
    queryKey:groundQueryKey,enabled:!!userId,staleTime:Infinity,
    queryFn:async({signal})=>{
      const response=await fetch(groundUrl+"?visit="+encodeURIComponent(visitId),{credentials:"include",cache:"no-store",signal});
      if(!response.ok)throw new Error("Could not load dropped items");
      const data=await response.json();
      return Array.isArray(data)?data:[];
    },
  });
  const groundVisit=useMemo(()=>({used:false}),[userId,worldId,visitId]);
  useEffect(()=>{
    if(!userId)return;
    const leave=()=>{
      if(!groundVisit.used)return;
      void fetch(groundUrl,{method:"POST",credentials:"include",keepalive:true,
        headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"leave",visitId})}).catch(()=>{});
    };
    window.addEventListener("pagehide",leave);
    return ()=>{window.removeEventListener("pagehide",leave);leave();};
  },[groundVisit,groundUrl,userId,visitId]);
  const [placing,setPlacing]=useState(false);
  const groundBusy=useRef(false);
  const orderedBag = useMemo(()=>orderWorldBag(bag.data??[],bagOrder),[bag.data,bagOrder]);
  const {selectedPetIds}=usePlayerPetTeam(userId);
  const teamInventory=useQuery<CostumeDisplayPet[]>({queryKey:["/api/inventory"],enabled:!!userId&&!welcomeActive&&selectedPetIds.length>0,staleTime:0});
  const partyPets=useMemo(()=>{
    const inventory=Array.isArray(teamInventory.data)?teamInventory.data:[];
    const eligible=new Set(eligiblePetIds(inventory));
    return selectedPetIds.filter(id=>eligible.has(id)).flatMap(id=>inventory.find(p=>p.inventoryId===id)??[]);
  },[selectedPetIds,teamInventory.data]);
  const [partyNearby,setPartyNearby]=useState(false);
  const partyNearbyRef=useRef(false);
  const trailNodes = useRef<HTMLDivElement>(null);
  const trail = useRef<Point[]>([]);
  useLayoutEffect(() => { trail.current = []; partyNearbyRef.current=false; setPartyNearby(false); setBagOpen(false); setArmorOpen(false); setArmorInventoryOpen(false); setBagOrder([]); }, [userId, worldId]);
  const gait = useRef(REST_WORLD_GAIT);
  const rearFacing = useRef(false);
  const notified = useRef(false);
  // Start unmeasured instead of flashing a legacy phone-sized scene on
  // tablets; actual viewport dimensions come from this page's ResizeObserver.
  const [viewport, setViewport] = useState({ width: 1, height: 1 });
  const [pan, setPan] = useState<Point | null>(null);
  const points = useRef(new Map<number, Point>());
  const press = useRef<{ id: number; x: number; y: number; walk: boolean; tapCandidate: boolean; startedAt: number; receivedAt: number } | null>(null);
  const holdTimer = useRef<number | null>(null);
  const latestCamera = useRef<{ pan: Point; zoom: number }>({ pan: {x: 0, y: 0}, zoom: PLAYER_WORLD_INITIAL_ZOOM });
  const displayedCamera = useRef(latestCamera.current);
  const requestedCamera = useRef<typeof latestCamera.current | null>(null);
  const gestureRect = useRef<DOMRect | null>(null);
  const moved = useRef(false);
  const touchTapPending = useRef(false);
  const joystickCenterRef = useRef<Point | null>(null);
  const setJoystick = useCallback((center: Point | null) => {
    joystickCenterRef.current = center;
    joystickVisual.current?.show(center);
  }, []);
  const cancelHold = useCallback(() => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  }, []);
  const clearGesture = useCallback(() => {
    points.current.clear();
    artworkQueue.setInputActive(false);
    cancelHold();
    press.current = null;
    gestureRect.current = null;
    setJoystick(null);
    moved.current = true;
  }, [artworkQueue, cancelHold, setJoystick]);
  const joystickInset = FLOATING_WALK_JOYSTICK_SIZE / 2 + FLOATING_WALK_JOYSTICK_EDGE_GAP;
  const [lonelleOpen,setLonelleOpen]=useState(false);
  const [lonelleLocked,setLonelleLocked]=useState(false);
  const [lonelleBusy,setLonelleBusy]=useState(false);
  const lonellePending=useRef(false);
  const [lonelleError,setLonelleError]=useState<string|null>(null);
  const [selectedNpc, setSelectedNpc] = useState<{ name: string; message: string } | null>(null);
  const { masks: artworkMasks, queue: queueArtworkMask, prune: pruneArtworkMasks, forTap: artworkMaskForTap, revision: maskRevision, collisionRevision, isSettled: artworkMaskSettled, depthSettled: artworkDepthSettled } = useWorldArtworkMasks(() => points.current.size > 0);
  const [inside, setInside] = useState<string | null>(null);
  const [subRoomId, setSubRoomId] = useState<string | null>(null);
  const doorArrival = useRef<string | null>(null);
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
    ...playerWorldSceneQuery(worldId,userId),
    // Refresh saved admin changes while the player stays in the scene.
    refetchOnMount: attraction ? "always" : true,
    refetchOnWindowFocus: true, refetchInterval: 20_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    cameraNeedsReset.current = true;
    setPan(null); setInside(null); doorArrival.current = null;
    setFishingAction(null); setFishMarketOpen(false);
    setSelectedGardenPlotId(null); setWateringGardenPlotId(null); setSelectedWaterSourceId(null);
    clearGesture(); notified.current = false;
    setJoystick(null);
  }, [worldId, clearGesture, setJoystick]);
  useEffect(() => () => cancelHold(), [cancelHold]);
  useEffect(() => {
    const target = viewportRef.current;
    if (!target) return;
    const resize = () => {
      // The page portal scales during its entrance animation. Measure the
      // layout box so the next toolbar resize cannot look like a rotation.
      const { clientWidth: width, clientHeight: height } = target;
      if (width < 1 || height < 1) return;
      setViewport(old => old.width === width && old.height === height ? old : { width, height });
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
  const groundLevel = scene.data?.groundLevel ?? 1;
  const groundTheme = scene.data?.groundTheme ?? "grass";
  const minimum = worldEditorMinZoom(viewport.width, viewport.height, groundLevel);
  // Player exploration has one fixed scale per viewport/world. The admin
  // editor retains its independent zoom controls. Never rebuild player
  // terrain or request new artwork variants because of a pinch or wheel.
  const safeZoom = clampPlayerWorldZoom(PLAYER_WORLD_INITIAL_ZOOM, minimum);
  const camera = useMemo(() => worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, safeZoom),
    [viewport.width, viewport.height, groundLevel, safeZoom]);
  const initial = { x: -camera.limitX / 2, y: -camera.limitY / 2 };
  const actualPan = worldEditorClampCamera(pan ?? initial, camera, viewport);
  const cameraLayoutKey = `${worldId}:${viewport.width}:${viewport.height}:${groundLevel}`;
  const lastCameraLayout = useRef(cameraLayoutKey);
  const cameraNeedsReset = useRef(true);
  const renderedCamera = useRef({ pan: actualPan, zoom: safeZoom, geometry: camera, maskX: 0, maskY: 0 });
  // Reproject every world-space surface together while walking. Only an
  // exhausted overscan window or a real viewport resize needs new rasters.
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
  function commitCamera(next: { pan: Point; zoom: number }, walking: boolean) {
    // The pending React anchor is not necessarily the one on screen. If a
    // slow commit runs out of the *rendered* overscan, keep the camera and
    // feet together in this frame instead of freezing the camera and then
    // jumping forward. Only the movement RAF may force this rare handoff;
    // spawn/reset callbacks can originate in React effects.
    if (walking && !playerWorldCameraPreviewCoversViewport(renderedCamera.current, next, viewport)) {
      requestedCamera.current = next;
      flushSync(() => setPan(next.pan));
      return;
    }
    paintCamera(next);
    const anchor = requestedCamera.current ?? renderedCamera.current;
    if (playerWorldCameraNeedsCommit(anchor, next, viewport, false)) {
      requestedCamera.current = next;
      setPan(next.pan);
    }
  }
  function paintActor(position: Point) {
    const node = actorRef.current;
    if (!node) return;
    const geometry = renderedCamera.current.geometry;
    node.style.transform = `translate3d(${position.x * geometry.sceneWidth}px,${position.y * geometry.sceneHeight}px,0) translate(-50%, calc(-1 * var(--world-foot-anchor, 94%)))`;
    const nearEnemies=!welcomeActive&&partyPets.length>0&&worldPartyNearEnemies(position,nearbyEnemies(position),worldSize,partyNearbyRef.current);
    if(nearEnemies!==partyNearbyRef.current){partyNearbyRef.current=nearEnemies;setPartyNearby(nearEnemies);}
    const followers = trailNodes.current?.children;
    const followerPositions = welcomeActive ? [] : sampleWorldFollowerTrail(trail.current, position, worldSize, nearEnemies?followers?.length??0:0,WORLD_PARTY_TRAIL_SPACING);
    for (let i = 0; followers && i < followers.length; i++) {
      const icon = followers[i] as HTMLElement;
      // At a spawn beside an enemy there may be no walk history yet. Place
      // companions around the feet on nearby passable ground until they can
      // follow the resolved path, instead of hiding them until a long walk.
      let point = followerPositions[i];
      if(nearEnemies&&!point){
        for(let attempt=0;attempt<8;attempt++){
          const angle=Math.PI/2+(i-2)*Math.PI/4+attempt*Math.PI/4;
          const distance=75+Math.floor(i/3)*55;
          const candidate={x:position.x+Math.cos(angle)*distance/worldSize.width,y:position.y+Math.sin(angle)*distance/worldSize.height};
          if(candidate.x>=bounds.xMin && candidate.x<=bounds.xMax && candidate.y>=bounds.yMin && candidate.y<=bounds.yMax && !blocked(candidate)){point=candidate;break;}
        }
      }
      icon.style.visibility = point ? "visible" : "hidden";
      if (!point) continue;
      icon.style.transform = `translate3d(${point.x * geometry.sceneWidth}px,${point.y * geometry.sceneHeight}px,0) translate(-50%,-100%)`;
      icon.style.zIndex = String(playerWorldStableActorDepth(parkDepthIndex({
        yPct: point.y, worldHeight: geometry.worldHeight, kind: "pet", size: 0,
      }), sceneDepths));
    }
    const pose = gait.current;
    // A planted leg and a stationary pose retain their exact values.
    // Avoid invalidating inherited styles in every avatar layer for no-op writes.
    const setPose = (property: string, value: string) => {
      if (node.style.getPropertyValue(property) !== value) node.style.setProperty(property, value);
    };
    setPose("--world-body-squash", String(pose.squash));
    setPose("--world-head-inverse", String(1 / pose.squash));
    setPose("--world-head-lean", pose.headLean + "deg");
    setPose("--world-left-scale", String(pose.leftScale));
    setPose("--world-right-scale", String(pose.rightScale));
    setPose("--world-left-inward", pose.leftInward + "deg");
    setPose("--world-right-inward", pose.rightInward + "deg");
    const depth = String(playerWorldStableActorDepth(parkDepthIndex({
      yPct: position.y, worldHeight: geometry.worldHeight, kind: "pet", size: 0,
    }), sceneDepths));
    if (node.style.zIndex !== depth) node.style.zIndex = depth;
    // Only objects that can overlap the avatar need actor-relative depth.
    // Spatial candidates are reused as the feet move within an authored cell;
    // never query layout, sort every object, or update React in a walk frame.
    const px = position.x * worldSize.width, py = position.y * worldSize.height;
    const cell = WORLD_AVATAR_SIZE;
    const cellX = Math.floor(px / cell), cellY = Math.floor(py / cell);
    let candidates = localDepthCandidates.current;
    if (!candidates || candidates.index !== placementIndex || candidates.cellX !== cellX || candidates.cellY !== cellY) {
      candidates = { index: placementIndex, cellX, cellY, items: placementIndex({
        left: (cellX - 1) * cell, right: (cellX + 2) * cell,
        top: (cellY - 1) * cell, bottom: (cellY + 2) * cell,
      }).filter(p => (p.kind === "decor" || p.kind === "building") && decorDrawDepth(p, 1, 0) !== 0).map(p => {
        // Project the authored square once per spatial cell. Do not repeat
        // rotation/trigonometry for every nearby prop at 60 frames/second.
        const radius = worldSceneRotatedSquareExtent(p.size, p.rotation) / 2;
        const x = p.xPct * worldSize.width, y = p.yPct * worldSize.height;
        return { p, left: x - radius, right: x + radius, top: y - radius, bottom: y + radius };
      }) };
      localDepthCandidates.current = candidates;
    }
    const nextOverrides = new Map<string, HTMLDivElement>();
    // The feet anchor is the collision point, but the rig has a visible
    // width. In a transparent column, consult nearby real artwork instead
    // of using the far corner of the enclosing square for the draw order.
    const overlap = WORLD_AVATAR_SIZE * .28;
    const feetDepth = parkDepthIndex({yPct: position.y, worldHeight: worldSize.height, kind: "pet", size: 0});
    for (const { p, left, right, top, bottom } of candidates.items) {
      if (px + overlap < left || px - overlap > right || py < top || py - WORLD_AVATAR_SIZE > bottom) continue;
      const element = placementNodes.current.get(p.id);
      if (!element) continue;
      const url = assetsById.get(p.assetId ?? "")?.imageUrl;
      if (!url) continue;
      const contact = worldWalkPlacementDepthAt(p, worldSize, position.x, artworkMasks.current.get(url), overlap, obstacleHints.get(p.assetId ?? ""));
      const normalDepth = placementDepths.get(p.id);
      if (contact === undefined || normalDepth === undefined) continue;
      const actorInFront = feetDepth >= contact;
      const normalInFront = Number(depth) >= normalDepth;
      if (actorInFront === normalInFront) continue;
      const value = String(Number(depth) + (actorInFront ? -1 : 1));
      if (element.style.zIndex !== value) element.style.zIndex = value;
      nextOverrides.set(p.id, element);
    }
    for (const [id, element] of localDepthOverrides.current) {
      if (nextOverrides.has(id)) continue;
      const normal = placementDepths.get(id);
      if (normal !== undefined && element.style.zIndex !== String(normal)) element.style.zIndex = String(normal);
    }
    localDepthOverrides.current = nextOverrides;
  }
  function paintThumb(offset: Point) {
    joystickVisual.current?.paintThumb(offset);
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
  const { data: clockAccount } = useQuery<{ timeZone?: string | null; coins?: number; isAdmin?: boolean; emailVerified?: boolean }>({
    queryKey: ["/api/auth/me"], enabled: !!userId, staleTime: 60_000,
  });
  // The account's unfinished Welcome Quest is a player-local daylight override.
  // Use the existing lighting mode for every scene effect and room artwork;
  // animals also remain awake. Do not change the saved clock or other players.
  const sceneContent = scene.data;
  const fixedLighting=!!attraction&&!!sceneContent?.holidayEvent;
  const scheduledLighting = useHomeOutdoorLighting(welcomeActive || fixedLighting ? "day" : "auto", clockAccount?.timeZone);
  const baseLighting = welcomeActive ? {...scheduledLighting, animalsSleeping:false} : scheduledLighting;
  const lighting = attraction ? applyAttractionDimmer(baseLighting,sceneContent?.attractionDimmer??0,fixedLighting) : baseLighting;
  const npcsAvailable = !lighting.nightInteriorArtworkActive;
  const eventLive = sceneContent?.holidayEvent === "live";
  const eventQuery = useHolidayEvent(worldId,userId,eventLive);
  const event = eventLive ? eventQuery.data : null;
  const [holidayModal,setHolidayModal]=useState<"welcome"|"shop"|"ended"|null>(null);
  const [endedEntrance,setEndedEntrance]=useState(false);
  const welcomedRun=useRef<string|null>(null);
  useEffect(()=>{
    welcomedRun.current=null;setHolidayModal(null);setEndedEntrance(false);
  },[worldId]);
  useEffect(()=>{
    if(event&&welcomedRun.current!==event.runId&&!eventQuery.isFetching){
      welcomedRun.current=event.runId;setHolidayModal("welcome");
    }
  },[event?.runId,eventQuery.isFetching]);
  const eventEnded=useCallback(()=>setHolidayModal("ended"),[]);
  const lonelleQuest=sceneContent?.lonelleQuest;
  const runLonelle:LonelleRun=async(action,petInventoryId)=>{
    if (!worldNpcsAvailableAt(new Date(), clockAccount?.timeZone)) {
      setLonelleError(WORLD_NPC_AWAY_MESSAGE);
      return false;
    }
    if(lonellePending.current)return false;
    lonellePending.current=true;setLonelleBusy(true);setLonelleError(null);
    try{
      const result:LonelleQuestView=await (await apiRequest("POST","/api/quests/lonelle-lost-scarf/"+action,{petInventoryId,npcTimeZone:detectedPlayerTimeZone()})).json();
      queryClient.setQueryData<PlayerScene>(playerWorldSceneQuery(worldId,userId).queryKey,old=>old?{...old,lonelleQuest:{...result,guide:old.lonelleQuest?.guide??null}}:old);
      await Promise.all([
        queryClient.invalidateQueries({queryKey:playerWorldSceneQuery(worldId,userId).queryKey}),
        queryClient.invalidateQueries({queryKey:["/api/inventory"]}),
        queryClient.invalidateQueries({queryKey:["world-exploration-bag",userId,worldId]}),
        queryClient.invalidateQueries({queryKey:["/api/quests/lonelle-lost-scarf"]}),
      ]);
      return true;
    }catch(error){setLonelleError(error instanceof Error?error.message:"Try again.");return false;}
    finally{lonellePending.current=false;setLonelleBusy(false);}
  };
  const carriedPickup=sceneContent?.carriedPickup??null;
  const retiredNpcIds = useMemo(() => new Set((sceneContent?.npcs ?? []).filter(n => isRetiredWorldNpc(n.name)).map(n => n.id)), [sceneContent?.npcs]);
  const placements = useMemo(() => [
    ...(sceneContent?.placements ?? []).filter(p => {
      if (p.kind === "npc") return npcsAvailable && !retiredNpcIds.has(p.npcId ?? "");
      return p.kind !== "mini_pet" || npcsAvailable;
    }),
    ...(sceneContent?.enemyPlacements ?? []).map(p => worldEnemyPlacementView(p, worldId, groundLevel)),
    ...(sceneContent?.questItems ?? []).map(p => worldQuestItemPlacementView(p,worldId,groundLevel)),
    ...(ground.data??[]).map(p=>worldQuestItemPlacementView(p,worldId,groundLevel)),
  ], [sceneContent?.placements, retiredNpcIds, npcsAvailable, sceneContent?.enemyPlacements, sceneContent?.questItems, ground.data, worldId, groundLevel]);
  const enemiesById = useMemo(() => new Map((sceneContent?.enemies ?? []).map(enemy => [enemy.id, enemy])), [sceneContent?.enemies]);
  const combat = useWorldExplorationCombat(worldId,userId,visitId,!!sceneContent&&!scene.isError,!welcomeActive,eventLive);
  const combatView = combat.view;
  const combatPlacements = useMemo(()=>placements.filter(p=>p.kind==="enemy"&&p.enemyId&&enemiesById.has(p.enemyId)),[placements,enemiesById]);
  const renderPlacements = useMemo(() => placements.filter(p =>
    !worldDoorTarget(p) && (p.kind !== "terrain" || !isParkConnectedPath(p.effectType))), [placements]);
  const assetsById = useMemo(() => new Map((sceneContent?.assets ?? []).map(a => [a.id, a])),
    [sceneContent?.assets]);
  const obstacleHints = useMemo(() => new Map([...assetsById].map(([id, asset]) => [id, worldWalkBarrierHint(asset.name)])), [assetsById]);
  const sceneActions = useMemo(() => new Map(placements.flatMap(p => {
    const asset = assetsById.get(p.assetId ?? "");
    const action = p.worldId === worldId
      ? buildingMiniGameActivity(worldId, p) ?? resolveWorldSceneAction(worldId, p.kind, asset?.imageUrl ? asset : null, p.effectType, p.legacyLocationId) : null;
    return action ? [[p.id, action] as const] : [];
  })), [worldId, placements, assetsById]);
  const hasHauntedSpin = [...sceneActions.values()].includes("beau-prize-wheel");
  const beauWheel = useWorldSceneBeauWheel(hasHauntedSpin);
  const miniPetsById = useMemo(() => new Map((sceneContent?.miniPets ?? []).map(pet => [pet.shopItemId, pet])), [sceneContent?.miniPets]);
  const npcsById = useMemo(() => new Map((sceneContent?.npcs ?? []).map(n => [n.id, n])),
    [sceneContent?.npcs]);
  const linkedById = useMemo(() => new Map((sceneContent?.linkedPages ?? []).filter(p => !isRetiredBayouLocationId(p.id)).map(p => [p.id, p])),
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
  const activeBuilding = placements.find(item => item.id === inside && item.kind === "building" && !item.costumeShopLocked) ?? null;
  const activeAsset = activeBuilding?.assetId ? assetsById.get(activeBuilding.assetId) : null;
  const activeBuildingId = activeBuilding?.id;
  const roomExteriorUrl = useMemo(() => {
    if (!activeAsset || !activeBuildingId) return;
    // Reuse the already decoded outdoor sprite when opening from the scene.
    const image = placementNodes.current.get(activeBuildingId)?.querySelector<HTMLImageElement>('img[data-world-artwork-status="ready"]');
    return image?.currentSrc || worldArtworkUrl(activeAsset.imageUrl, 256);
  }, [activeAsset, activeBuildingId]);
  const linkedPage = activeBuilding?.legacyLocationId ? linkedById.get(activeBuilding.legacyLocationId) : null;
  // Preserve authored room art and its day/night pair; linked art is a fallback.
  const interiorUrl = activeAsset?.interiorImageUrl ?? linkedPage?.bgUrl ?? null;
  const subRoom = roomDoorImage(sceneContent?.interiorItems.find(item => item.id === subRoomId && item.buildingId === activeBuilding?.id));
  useEffect(() => { setSubRoomId(null); }, [inside]);

  const terrain = useMemo(() => {
    const paths = { dirt: [] as WorldScenePlacement[], stone: [] as WorldScenePlacement[], water: [] as WorldScenePlacement[] };
    for (const p of sceneContent?.placements ?? []) {
      if (p.kind !== "terrain") continue;
      if (isParkSoftPath(p.effectType)) paths.dirt.push(p);
      if (isParkStonePath(p.effectType)) paths.stone.push(p);
      if (isParkWaterPath(p.effectType)) paths.water.push(p);
    }
    return paths;
  }, [sceneContent?.placements]);
  const worldSize = useMemo(() => ({ width: camera.worldWidth, height: camera.worldHeight }),
    [camera.worldWidth, camera.worldHeight]);
  const bounds = useMemo(() => worldWalkBounds(worldSize), [worldSize]);
  const nearbyEnemies = useMemo(() => worldProximityIndex(combatPlacements, worldSize, p =>
    worldProximityBounds(worldEnemyFeet(p, worldSize), WORLD_PARTY_EXIT_RADIUS + Math.min(80, p.size * .25), worldSize)),
    [combatPlacements, worldSize]);
  const placementsById = useMemo(() => new Map(placements.map(p => [p.id, p])), [placements]);
  const doorPassages = useMemo(() => worldDoorAreas(placements, worldSize,
    new Set(placements.filter(p => p.kind === "building").map(p => p.id))), [placements, worldSize]);
  const doors = useMemo(() => doorPassages.filter(door => {
    const building = placementsById.get(door.buildingId);
    return building && building.holidayEntrance?.status !== "locked" && (building.roomPurpose === "attraction" || buildingMiniGameActivity(worldId, building) || assetsById.get(building.assetId ?? "")?.interiorImageUrl ||
      linkedById.get(building.legacyLocationId ?? "")?.bgUrl);
  }), [doorPassages, placementsById, assetsById, linkedById, worldId]);
  const nearbyDoors = useMemo(() => worldProximityIndex(doors, worldSize, door => door), [doors, worldSize]);
  const welcomeTrail = useMemo(() => welcomeTravel ? sceneContent?.buildingTrails?.find(trail => trail.buildingId === welcomeHatcheryId) : undefined,
    [welcomeTravel, sceneContent?.buildingTrails, welcomeHatcheryId]);
  const sleepingMiniPets = useMemo(() => {
    const spots = worldSleepSpots(renderPlacements);
    return new Set(renderPlacements.filter(p => worldMiniPetSleeping(p, spots, worldSize.width, worldSize.height)).map(p => p.id));
  }, [renderPlacements, worldSize]);
  const placementIndex = useMemo(() => playerWorldPlacementIndex(renderPlacements,worldSize), [renderPlacements,worldSize]);
  const placementDepths = useMemo(() => new Map(renderPlacements.map(p => {
    const url = assetsById.get(p.assetId ?? "")?.imageUrl ?? npcsById.get(p.npcId ?? "")?.imageUrl;
    return [p.id, worldWalkPlacementDepth(p, worldSize.height, url ? artworkMasks.current.get(url) : undefined, obstacleHints.get(p.assetId ?? ""))];
  })), [renderPlacements, worldSize.height, assetsById, npcsById, artworkMasks, maskRevision, obstacleHints]);
  const sceneDepths = useMemo(() => [...new Set(renderPlacements.flatMap(p => {
    if (p.kind === "effect" || p.kind === "terrain" || decorDrawDepth(p, 1, 0) === 0) return [];
    return [placementDepths.get(p.id)!];
  }))].sort((a, b) => a - b), [renderPlacements, placementDepths]);
  const terrainHit = useMemo(() => worldTerrainHitIndex(placements, worldSize), [placements, worldSize]);
  const blocked = useMemo(() => worldWalkCollision(placements, worldSize, p => {
    const url = assetsById.get(p.assetId ?? "")?.imageUrl;
    return url ? artworkMasks.current.get(url) : undefined;
  }, () => collisionRevision.current, p => obstacleHints.get(p.assetId ?? ""), doorPassages), [placements, worldSize, assetsById, collisionRevision, obstacleHints, doorPassages]);
  const resolveWorldStep = useMemo(() => createWorldWalkResolver(worldSize, blocked, () => collisionRevision.current,
    doors.length ? (from, to) => {
      const door = worldDoorEntered(nearbyDoors(to), from, to);
      if (!door || (welcomeActive && (!welcomeTravel || door.buildingId!==welcomeHatcheryId))) return false;
      doorArrival.current = door.buildingId;
      return true;
    } : undefined), [worldId, userId, worldSize, blocked, collisionRevision, doors, nearbyDoors, welcomeActive, welcomeTravel, welcomeHatcheryId]);
  const entryReady = useWorldEntryReady(viewportRef, JSON.stringify([worldId, userId]),
    !!(sceneContent && viewportReady && (!userId || !avatarQuery.isPending)), root => {
      const terrainSurface = root.querySelector<HTMLElement>('[data-testid="pet-park-painterly-terrain"]');
      if (!terrainSurface || !terrainSurface.dataset.parkCameraPreview || terrainSurface.dataset.entryWaterReady !== "true") return false;
      if (!artworkDepthSettled()) return false;
      // The roam data brings its own layered bird/insect images. Wait for
      // currently mounted world/decor fetches before declaring the scene ready.
      if (queryClient.isFetching({ predicate: query => {
        const key = query.queryKey[0];
        return query.getObserversCount() > 0 && typeof key === "string" &&
          (key === `/api/scene-roam/world/${worldId}` || key.startsWith("/api/scene-roam/decor-world/"));
      } })) return false;
      for (const image of root.querySelectorAll<HTMLImageElement>('img[data-world-collision-art]')) {
        if (!image.naturalWidth) continue;
        const p = placementsById.get(image.dataset.worldCollisionArt ?? "");
        const url = p && (assetsById.get(p.assetId ?? "")?.imageUrl ?? npcsById.get(p.npcId ?? "")?.imageUrl);
        if (url && p && worldWalkArtworkAffectsTraversal(p) && !artworkMaskSettled(url)) return false;
      }
      // A provisional spawn can be settled before masks arrive. Correct it
      // before showing the player rather than snapping them on their first step.
      if (avatar && blocked(actorPosition.current)) {
        const safe = worldWalkSpawn(worldSize, blocked, actorPosition.current);
        if (safe !== actorPosition.current && !blocked(safe)) {
          resetWalk.current(safe);
          trail.current = [];
          const current = latestCamera.current;
          const geometry = worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, current.zoom);
          const next = { pan: worldWalkCameraPan(safe, geometry, viewport), zoom: current.zoom };
          latestCamera.current = next;
          setPan(next.pan);
          return false;
        }
      }
      return true;
    });
  useEffect(() => {
    if (notified.current || (!entryReady && !(scene.isError && !scene.data))) return;
    notified.current = true;
    readyCallback.current?.();
  }, [entryReady, scene.isError, scene.data]);
  const walkEnabled = !!(entryReady && (!eventLive||!!event&&welcomedRun.current===event.runId&&!holidayModal) && !endedEntrance && !bagOpen && !armorOpen && !armorInventoryOpen && avatar && sceneContent && viewportReady && !activeBuilding &&
    !selectedGardenPlotId && !selectedWaterSourceId && !selectedNpc && !lonelleOpen && !lonelleLocked && !fishingAction && !fishMarketOpen &&
    !beauWheel.state && !beauWheel.isOpening);
  // Loot checks consume resolved actor feet, never joystick or screen
  // coordinates. No React state update or network request per walking frame.
  useEffect(()=>{
    if(welcomeActive||!walkEnabled||!combatView.chests.length)return;
    const collect=()=>{
      const command=nearbyWorldLoot(combatView.chests,actorPosition.current,worldSize,Date.now());
      if(command)void combat.execute(command).catch(()=>{});
    };
    const timer=window.setInterval(collect,180);
    return()=>window.clearInterval(timer);
  },[welcomeActive,walkEnabled,combatView.chests,worldSize,combat.execute]);
  const openLootChest=(chest:WorldCombatChest)=>{
    if(welcomeActive||!walkEnabled||chest.openedAt!==null)return;
    if(worldDistance(actorPosition.current,chest.position,worldSize)>WORLD_CHEST_OPEN_RADIUS){
      toast({title:"Walk closer to the chest"});return;
    }
    void combat.execute({action:"open",chestId:chest.id,position:actorPosition.current}).catch(error=>{
      toast({title:"Could not open treasure",description:error instanceof Error?error.message:undefined,variant:"destructive"});
    });
  };
  const pickups=useMemo(()=>placements.flatMap(p=>p.questItem ? [p.questItem] : []),[placements]);
  const nearbyPickups = useMemo(() => worldProximityIndex(pickups.filter(p=>p.collectible), worldSize, p =>
    worldProximityBounds({x:p.xPct,y:p.yPct}, WORLD_PICKUP_RADIUS + Math.min(60,p.size*.25), worldSize)), [pickups,worldSize]);
  const updatePickupTarget=(position:Point)=>{
    const target=nearestWorldPickup(position,nearbyPickups(position),worldSize)?.id??null;
    if(target!==pickupTargetRef.current){pickupTargetRef.current=target;setPickupTarget(target);}
  };
  useEffect(()=>{updatePickupTarget(actorPosition.current);},[pickups,worldSize]);
  useEffect(()=>{questCollecting.current.clear();setPickupPending(false);},[userId,worldId]);
  const visitScope=useRef("");
  visitScope.current=worldId+":"+userId;
  async function changePickup(action:"collect"|"store"|"drop",item:WorldQuestItemView,holdId?:string){
    if(!walkEnabled || questCollecting.current.size)return;
    if(action==="collect" && (carriedPickup || !item.collectible || !pickupReachable(actorPosition.current,item,worldSize)))return;
    const claimUser=userId, claimWorld=worldId, scope=visitScope.current;
    const queryKey=playerWorldSceneQuery(claimWorld,claimUser).queryKey;
    questCollecting.current.add(item.id);setPickupPending(true);
    try{
      await queryClient.cancelQueries({queryKey});
      const result=await(await apiRequest("POST",`/api/worlds/${encodeURIComponent(claimWorld)}/quest-items/${encodeURIComponent(item.id)}/${action}`,
        action==="collect"?{position:actorPosition.current}:{holdId})).json() as WorldQuestItemScene;
      queryClient.setQueryData<PlayerScene>(queryKey,prev=>prev?{...prev,...result}:prev);
      if(action==="store"){
        for(const key of ["/api/inventory","/api/pet-house/decor/inventory","/api/fishing/inventory"])
          void queryClient.invalidateQueries({queryKey:[key]});
        void queryClient.invalidateQueries({queryKey:["world-exploration-bag",claimUser,claimWorld]});
      }
    }catch(error){
      if(visitScope.current===scope)toast({title:"Could not update pickup",description:error instanceof Error?error.message:String(error),variant:"destructive"});
    }finally{
      if(visitScope.current===scope){questCollecting.current.delete(item.id);setPickupPending(false);}
      void queryClient.invalidateQueries({queryKey});
    }
  }
  function releasePickup(action:"store"|"drop"){
    if(!carriedPickup || pickupPending)return;
    walk.stopMovement();clearGesture();
    void changePickup(action,carriedPickup,carriedPickup.holdId);
  }
  async function moveBagGround(action:{action:"place";key:string;position:Point;actionId:string}|{action:"collect";id:string;position:Point}){
    if(groundBusy.current)return;
    groundBusy.current=true;setPlacing(true);groundVisit.used=true;
    const scope=visitScope.current;
    try{
      await queryClient.cancelQueries({queryKey:groundQueryKey});
      const result=await(await apiRequest("POST",groundUrl,{...action,visitId})).json() as {ground:WorldQuestItemView[];returned:boolean};
      queryClient.setQueryData(groundQueryKey,result.ground);
      void bag.refetch();
      for(const key of ["/api/inventory","/api/pet-house/decor/inventory","/api/fishing/inventory"])
        void queryClient.invalidateQueries({queryKey:[key]});
      if(result.returned) await queryClient.invalidateQueries({queryKey:playerWorldSceneQuery(worldId,userId).queryKey});
    }catch(error){
      if(visitScope.current===scope)toast({title:"Could not move item",description:error instanceof Error?error.message:String(error),variant:"destructive"});
      void bag.refetch();
    }finally{groundBusy.current=false;setPlacing(false);}
  }
  function placeBagItem(item:WorldBagItem,screen?:Point){
    if(!item.canDrop||groundBusy.current||!viewportRef.current)return;
    const position=screen?worldPointAt(screen.x,screen.y,viewportRef.current):actorPosition.current;
    if(!Number.isFinite(position.x)||!Number.isFinite(position.y)||position.x<0||position.x>1||position.y<0||position.y>1){
      toast({title:"Drop the item inside the world"});return;
    }
    setBagOpen(false);walk.stopMovement();clearGesture();
    void moveBagGround({action:"place",key:item.key,actionId:crypto.randomUUID(),position});
  }
  const attackMonster=()=>{
    if(!walkEnabled||questCollecting.current.size||groundBusy.current)return;
    if(carriedPickup){releasePickup("drop");return;}
    const pickup=nearestWorldPickup(actorPosition.current,nearbyPickups(actorPosition.current),worldSize);
    if(pickup){walk.stopMovement();clearGesture();
      if(pickup.temporary)void moveBagGround({action:"collect",id:pickup.id,position:actorPosition.current});
      else void changePickup("collect",pickup);return;}
    // Holding/dropping remains available in the tutorial, but an empty
    // hand must never fall through to the weapon/combat action.
    if(welcomeActive)return;
    if(!avatar?.equippedArmor?.some(item=>item.slot==="weapon")){
      showWeaponHint();
      return;
    }
    const arm=equippedLayers.find(layer=>layer.armorSlot==="weapon")?.segments
      .map(piece=>piece.partType).find(part=>part==="left_arm"||part==="right_arm") ?? "right_arm";
    if(!movingRig.current?.playAttack(arm))return;
    setWeaponHint(0);
    walk.stopMovement();
    clearGesture();
    // Armed players can swing in empty space; only a reachable monster
    // receives a combat command. No proximity toast on an ordinary swing.
    const target=nearestWorldEnemy(actorPosition.current,combatPlacements,combatView.enemies,worldSize);
    if(!target)return;
    void combat.execute({action:"attack",placementId:target.id,position:actorPosition.current}).catch(error=>{
      if(error instanceof Error && error.message.includes(WORLD_WEAPON_REQUIRED_MESSAGE)){
        showWeaponHint();
        void avatarQuery.refetch();
        return;
      }
      toast({title:"Could not attack",description:error instanceof Error?error.message:undefined,variant:"destructive"});
    });
  };
  const walk = usePetWalkController({
    bounds, spawn: WORLD_WALK_SPAWN, speed: 1, enabled: walkEnabled, keyboardEnabled: false,
    renderMotion: false, externalPointerLifecycle: true, onJoystickOffsetChange: paintThumb,
    onFrameSample: walkPerformance?.record,
    onMovingChange: moving => {
      if (!moving) { gait.current = REST_WORLD_GAIT; rearFacing.current = false; movingRig.current?.setRearFacing(false); paintActor(actorPosition.current); }
      movingRig.current?.setMoving(moving);
    },
    resolveStep: resolveWorldStep,
    onPositionChange: (position, source) => {
      const previous = actorPosition.current;
      const dx = (position.x - previous.x) * worldSize.width, dy = (position.y - previous.y) * worldSize.height;
      gait.current = advanceWorldWalkGait(gait.current, dx, dy);
      const rear = Math.hypot(dx,dy) <= 32 && worldRearFacing(dx,dy,rearFacing.current);
      if (rear !== rearFacing.current) {
        rearFacing.current = rear;
        movingRig.current?.setRearFacing(rear);
      }
      actorPosition.current = position;
      updatePickupTarget(position);
      paintActor(position);
      if (doorArrival.current) {
        const destination = doorArrival.current;
        doorArrival.current = null;
        touchTapPending.current = true;
        walk.stopMovement();
        clearGesture();
        const building = placementsById.get(destination);
        if(building?.costumeShopLocked && !welcomeActive)setLonelleLocked(true);
        else if (building) enterBuilding(building);
      }
      const current = latestCamera.current;
      const geometry = current.zoom === renderedCamera.current.zoom ? renderedCamera.current.geometry
        : worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, current.zoom);
      const next = worldWalkCameraPan(position, geometry, viewport);
      if (next.x === current.pan.x && next.y === current.pan.y) return;
      // Same animation tick as the character: don't queue a second camera RAF.
      latestCamera.current = { pan: next, zoom: current.zoom };
      commitCamera(latestCamera.current, source === "walk");
    },
  });
  useEffect(() => { walk.stopMovement(); }, [worldId, walk.stopMovement]);
  const focusedJanson = useRef(false);
  const resetWalk = useRef(walk.resetPosition);
  resetWalk.current = walk.resetPosition;
  // Spawn once per account/world/ground size, not after live scene refetches.
  const spawnReady = !!(avatar && sceneContent && viewportReady);
  // Don't mount images/terrain at the fallback center while the wardrobe or
  // authored spawn is still resolving. In a dense world that starts a whole
  // extra batch of downloads, masks and raster paints at the wrong position.
  const spawnKey = JSON.stringify([worldId, userId, worldSize.width, worldSize.height]);
  const [positionedSpawn, setPositionedSpawn] = useState<string | null>(null);
  const mountWorldArt = !!(sceneContent && viewportReady && (!userId || !avatarQuery.isPending) &&
    (!avatar || positionedSpawn === spawnKey));
  useEffect(() => {
    if (!spawnReady) return;
    const entry = sceneContent?.entryPoint;
    const returned = new URLSearchParams(search).get("returnAttraction");
    const entrance = returned && sceneContent?.placements.find(p => p.id === returned && p.kind === "building" && p.roomPurpose === "attraction");
    const spawn = entrance
      ? worldWalkSpawn(worldSize, blocked, { x: entrance.xPct, y: entrance.yPct + (entrance.size * .55 + 25) / worldSize.height })
      : worldWalkSpawn(worldSize, blocked, entry ? { x: entry.xPct, y: entry.yPct } : WORLD_WALK_SPAWN);
    clearGesture();
    resetWalk.current(spawn);
    trail.current = [];
    paintActor(actorPosition.current);
    const current = latestCamera.current;
    const geometry = worldEditorCameraGeometry(viewport.width, viewport.height, groundLevel, current.zoom);
    const next = { pan: worldWalkCameraPan(spawn, geometry, viewport), zoom: current.zoom };
    latestCamera.current = next;
    setPan(next.pan);
    setPositionedSpawn(spawnKey);
    // The collision callback reads the latest loaded masks, but a live edit
    // must not teleport a player who is already in the world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId, userId, worldSize, spawnReady, spawnKey]);
  // Hub fishing opens the published map centered on the authored NPC, once
  // per entry. Wait for the normal avatar spawn so it cannot override this
  // camera position; do not recenter during movement or live scene refreshes.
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
    // With outdoor exploration drag removed, arrive near Janson rather than
    // leaving the walking character offscreen at the normal spawn.
    if (avatar) {
      const nearby = worldWalkSpawn(worldSize, blocked, {
        x: Math.max(bounds.xMin, Math.min(bounds.xMax, janson.xPct + (janson.size * .22 + 20) / worldSize.width)),
        y: Math.max(bounds.yMin, Math.min(bounds.yMax, janson.yPct + (janson.size * .45 + 20) / worldSize.height)),
      });
      resetWalk.current(nearby);
      trail.current = [];
      paintActor(actorPosition.current);
    }
    const next = { pan: worldEditorClampCamera({
      x: viewport.width / 2 - janson.xPct * geometry.sceneWidth,
      y: viewport.height / 2 - janson.yPct * geometry.sceneHeight,
    }, geometry, viewport), zoom: current.zoom };
    latestCamera.current = next;
    setPan(next.pan);
  }, [focusJanson, worldId, viewportReady, sceneContent, userId, avatarQuery.isPending,
    placements, npcsById, viewport, groundLevel, avatar, bounds, blocked, worldSize]);
  useEffect(() => {
    if (!walkEnabled) {
      walk.stopMovement();
      clearGesture();
    }
  }, [walkEnabled, clearGesture, walk.stopMovement]);
  const cancelInput = useRef(() => {});
  cancelInput.current = () => {
    walk.stopMovement();
    clearGesture();
  };
  useEffect(() => {
    const clear = () => cancelInput.current();
    const visibility = () => { if (document.hidden) clear(); };
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("blur", clear); document.removeEventListener("visibilitychange", visibility); clear(); };
  }, [worldId]);
  const previousViewport = useRef(viewport);
  useEffect(() => {
    if (points.current.size && worldGestureViewportInvalidated(previousViewport.current, viewport)) cancelInput.current();
    previousViewport.current = viewport;
  }, [viewport]);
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
  // As with other world artwork, keep distant chest/drop art out of the
  // DOM. The server still retains rewards and collection uses world points.
  const visibleChests = useMemo(()=>{
    const margin=PLAYER_WORLD_CULL_CELL+PLAYER_WORLD_CAMERA_PADDING+160*camera.scale;
    return combatView.chests.filter(chest=>{
      const x=chest.position.x*camera.sceneWidth+cullX,y=chest.position.y*camera.sceneHeight+cullY;
      return x>=-margin&&x<=viewport.width+margin&&y>=-margin&&y<=viewport.height+margin;
    });
  },[combatView.chests,camera.sceneWidth,camera.sceneHeight,camera.scale,cullX,cullY,viewport.width,viewport.height]);
  const sceneWindow = useMemo(() => ({
    x: -cullX - PLAYER_WORLD_CULL_CELL - PLAYER_WORLD_CAMERA_PADDING,
    y: -cullY - PLAYER_WORLD_CULL_CELL - PLAYER_WORLD_CAMERA_PADDING,
    width: viewport.width + 2 * (PLAYER_WORLD_CULL_CELL + PLAYER_WORLD_CAMERA_PADDING),
    height: viewport.height + 2 * (PLAYER_WORLD_CULL_CELL + PLAYER_WORLD_CAMERA_PADDING),
  }), [cullX, cullY, viewport.width, viewport.height]);
  const roomPreview = useMemo(() => {
    if (!entryReady || activeBuilding || !camera.scale) return;
    const centerX = (viewport.width / 2 - cullX - PLAYER_WORLD_CULL_CELL / 2) / camera.scale;
    const centerY = (viewport.height / 2 - cullY - PLAYER_WORLD_CULL_CELL / 2) / camera.scale;
    const radius = Math.min(420, Math.min(viewport.width, viewport.height) / (2 * camera.scale));
    let closest = radius;
    let preview: string | undefined;
    const nearby = placementIndex({ left: centerX - radius, right: centerX + radius, top: centerY - radius, bottom: centerY + radius });
    for (const p of nearby) {
      if (p.kind !== "building" || p.costumeShopLocked) continue;
      const distance = Math.hypot(p.xPct * worldSize.width - centerX, p.yPct * worldSize.height - centerY);
      if (distance >= closest) continue;
      const asset = assetsById.get(p.assetId ?? "");
      const day = asset?.interiorImageUrl ?? linkedById.get(p.legacyLocationId ?? "")?.bgUrl;
      const night = day && lighting.nightInteriorArtworkActive ? asset?.nightInteriorImageUrl : null;
      const source = night || day;
      const url = source ? worldRoomPreviewUrl(source) : undefined;
      if (url) { closest = distance; preview = url; }
    }
    return preview;
  }, [entryReady, activeBuilding, camera.scale, viewport, cullX, cullY, placementIndex, worldSize, assetsById, linkedById, lighting.nightInteriorArtworkActive]);
  const lastRoomPreview = useRef<string>();
  useEffect(() => {
    if (!roomPreview || lastRoomPreview.current === roomPreview) return;
    let timer: number;
    const warm = () => {
      if (document.hidden) return;
      if (points.current.size) { timer = window.setTimeout(warm, 450); return; }
      const preview = new Image();
      preview.fetchPriority = "low";
      preview.decoding = "async";
      lastRoomPreview.current = roomPreview;
      preview.onerror = () => {
        if (lastRoomPreview.current === roomPreview) lastRoomPreview.current = undefined;
      };
      preview.src = roomPreview;
    };
    timer = window.setTimeout(warm, 450);
    return () => window.clearTimeout(timer);
  }, [roomPreview]);
  const roamWindow = useMemo(() => ({ ...sceneWindow, sceneWidth: camera.sceneWidth, sceneHeight: camera.sceneHeight }),
    [sceneWindow, camera.sceneWidth, camera.sceneHeight]);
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
    }
    if (requestedCamera.current?.zoom === safeZoom &&
        requestedCamera.current.pan.x === actualPan.x && requestedCamera.current.pan.y === actualPan.y)
      requestedCamera.current = null;
    displayedCamera.current = { pan: actualPan, zoom: safeZoom };
    paintCamera(latestCamera.current);
    paintActor(actorPosition.current);
  });
  const readCarriedLamps=useCallback(()=>{
    const effects=carriedPickup?.decorEffects?.filter(effect=>effect.type==="lamp_light")??[];
    const art=artworkRef.current,actor=actorRef.current;
    if(!art||!actor||!effects.length||!carriedPickup)return [];
    const rect=art.getBoundingClientRect(),geometry=renderedCamera.current.geometry;
    if(!rect.width||!rect.height)return [];
    return effects.flatMap(effect=>{
      const node=actor.querySelector(`[data-testid="world-editor-decor-effect-${effect.id}"]`);
      if(!node)return [];
      const box=node.getBoundingClientRect();
      return [{id:effect.id,type:"lamp_light" as const,
        x:(box.left+box.width/2-rect.left)/rect.width,y:(box.top+box.height/2-rect.top)/rect.height,
        size:WORLD_AVATAR_SIZE*geometry.scale*carriedPickup.fit.widthPct/100*effect.size/geometry.sceneHeight}];
    });
  },[carriedPickup]);
  const atmosphereShape = useMemo(() => ({
    width: camera.sceneWidth, height: camera.sceneHeight, scale: camera.scale,
  }), [camera.sceneWidth, camera.sceneHeight, camera.scale]);
  // Lamps must cover the overscanned mask, so their list is stable within a
  // camera cell. Fireflies retain the existing cap, sampled at the cell center.
  const lights = useMemo(() => lighting.nightStrength>0 ? parkOutdoorLightEffects(atmospherePlacements, atmosphereShape,
    { x: -sceneWindow.x, y: -sceneWindow.y }, sceneWindow) : [],
    [atmospherePlacements, atmosphereShape, sceneWindow, lighting.nightStrength>0]);
  const fireflies = useMemo(() => lighting.fireflyStrength>0 ? parkOutdoorFireflyFields(atmospherePlacements, atmosphereShape,
    { x: cullX + PLAYER_WORLD_CULL_CELL / 2, y: cullY + PLAYER_WORLD_CULL_CELL / 2 }, viewport) : [],
    [atmospherePlacements, atmosphereShape, cullX, cullY, viewport, lighting.fireflyStrength>0]);

  const local = (event: PointerEvent, target: HTMLDivElement) => {
    const rect = gestureRect.current ?? target.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  function showJoystick(origin: NonNullable<typeof press.current>) {
    cancelHold();
    setJoystick(worldJoystickCenter(origin, viewport, joystickInset));
  }
  function onDown(event: PointerEvent, target: HTMLDivElement) {
    if (!(event.target instanceof Node) || !target.contains(event.target)) return;
    // Quest overlays can portal their own Talk/Market buttons INSIDE the
    // artwork layer. They own their own gestures; viewport capture must
    // not steal them before their existing stopPropagation/click handlers.
    const control = event.target instanceof Element
      ? event.target.closest("button, a, input, select, textarea, [data-interactive], [role=button], [role=dialog]")
      : null;
    if (control && target.contains(control) && !control.hasAttribute("data-player-world-placement")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // Recover from a missed primary release. Nothing survives a new press.
    if (event.isPrimary && points.current.size) {
      walk.stopMovement();
      clearGesture();
    }
    if (points.current.size >= 2 || points.current.has(event.pointerId)) return;
    if (!points.current.size) {
      moved.current = false;
      // A new viewport press always takes a clean movement reservation,
      // even if the browser failed to deliver the preceding release.
      walk.stopMovement();
      artworkQueue.setInputActive(true);
      gestureRect.current = target.getBoundingClientRect();
    }
    const point = local(event, target);
    points.current.set(event.pointerId, point);
    safeSetPointerCapture(target, event.pointerId);
    if (points.current.size === 1) {
      // Reserve the pointer immediately, but do not move until deflected.
      // A quick tap still resolves an NPC, building, garden, or other action.
      const canWalk = walkEnabled && walk.beginJoystickPointer(event.pointerId, { x: event.clientX, y: event.clientY });
      // Do not run DOM/alpha hit testing or read a canvas on pointerdown.
      // Empty ground can show the visual joystick now; only potential
      // actions need a short tap/hold arbitration window.
      const tapCandidate = (event.target instanceof Element && !!event.target.closest("[data-player-world-placement]")) ||
        !!terrainHit(worldPointAt(event.clientX, event.clientY, target));
      const origin = { id: event.pointerId, ...point, walk: canWalk, tapCandidate,
        startedAt: event.timeStamp, receivedAt: performance.now() };
      press.current = origin;
      if (canWalk && !tapCandidate) {
        showJoystick(origin);
      } else if (canWalk) {
        const pointerType = event.pointerType;
        holdTimer.current = window.setTimeout(() => {
          if (press.current !== origin || points.current.size !== 1) return;
          showJoystick(origin);
          // The pointer may already have moved a little during the hold.
          // Consume its last sample immediately even if it now stays still.
          const held = points.current.get(origin.id);
          const rect = gestureRect.current;
          if (held && rect && worldWalkDeflected(Math.hypot(held.x - origin.x, held.y - origin.y), pointerType, true, false)) {
            moved.current = true;
            walk.updateJoystickPointer(origin.id, held.x + rect.left, held.y + rect.top);
          }
        }, WORLD_JOYSTICK_HOLD_MS);
      }
    } else {
      cancelHold();
      walk.stopMovement();
      setJoystick(null);
      press.current = null;
      // A second finger cancels walking and taps, but cannot change the scale.
      event.preventDefault();
      moved.current = true;
    }
  }
  function onMove(event: PointerEvent, target: HTMLDivElement) {
    if (!points.current.has(event.pointerId)) return;
    // Mouse release outside the browser can be missed. Never keep walking
    // on a subsequent hover with no buttons held.
    if (event.pointerType === "mouse" && !event.buttons) { cancelInput.current(); return; }
    const point = local(event, target);
    points.current.set(event.pointerId, point);
    if (points.current.size === 2) {
      event.preventDefault();
    } else if (points.current.size === 1 && press.current?.id === event.pointerId) {
      const origin = press.current;
      const distance = Math.hypot(point.x - origin.x, point.y - origin.y);
      const visible = joystickCenterRef.current !== null;
      if (!(origin.walk ? worldIntentionalWalk(distance, event.pointerType, visible, moved.current) : worldWalkDeflected(distance, event.pointerType, visible, moved.current))) return;
      moved.current = true;
      cancelHold();
      if (origin.walk && walkEnabled) {
        if (!visible) showJoystick(origin);
        walk.updateJoystickPointer(event.pointerId, event.clientX, event.clientY);
      }
      event.preventDefault();
    }
  }
  function onEnd(event: PointerEvent, target: HTMLDivElement) {
    if (!points.current.delete(event.pointerId)) return;
    const release = local(event, target);
    const rect = gestureRect.current ?? target.getBoundingClientRect();
    const origin = press.current;
    const tap = !moved.current && event.type === "pointerup" &&
      points.current.size === 0 && origin?.id === event.pointerId &&
      Math.hypot(release.x - origin.x, release.y - origin.y) < worldTapSlop(event.pointerType);
    cancelHold();
    walk.stopMovement();
    setJoystick(null);
    press.current = null;
    // Every finger must lift after multi-touch before walking can resume.
    if (!points.current.size) { gestureRect.current = null; artworkQueue.setInputActive(false); }
    if (event.type === "pointerup") {
      touchTapPending.current = true;
      if (tap && origin?.tapCandidate && worldShortTap(origin.startedAt, event.timeStamp, performance.now() - origin.receivedAt,
        origin.walk ? WORLD_JOYSTICK_HOLD_MS : undefined)) {
        event.preventDefault();
        const hit = sceneHitAt(event.clientX, event.clientY, target);
        const startHit = Math.hypot(release.x - origin.x, release.y - origin.y) < 1
          ? hit : sceneHitAt(rect.left + origin.x, rect.top + origin.y, target);
        if (hit.placement && hit.placement.id === startHit.placement?.id) {
          playClick();
          showClickSparkles(event.clientX, event.clientY);
          activate(hit.placement);
        }
      }
    }
  }
  // One stable native listener set, with fresh render data via refs. Camera
  // commits and moving artwork cannot swap the handlers during a gesture.
  const pointerHandlers = useRef({down: onDown, move: onMove, end: onEnd});
  pointerHandlers.current = {down: onDown, move: onMove, end: onEnd};
  const noViewport = scene.isError && !scene.data;
  useLayoutEffect(() => {
    const target = viewportRef.current;
    if (!target) return;
    return bindWorldPointerInput(target, {
      down: (event, surface) => pointerHandlers.current.down(event, surface),
      move: (event, surface) => pointerHandlers.current.move(event, surface),
      end: (event, surface) => pointerHandlers.current.end(event, surface),
    });
  }, [worldId, noViewport]);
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
    // rather than accidentally opening a room.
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
        const url = assetsById.get(placement.assetId ?? "")?.imageUrl ?? npcsById.get(placement.npcId ?? "")?.imageUrl ?? placement.questItem?.imageUrl;
        const image = button.querySelector("img");
        // Invisible/unloaded art is not an interactive rectangle.
        if (url && (!image?.complete || !image.naturalWidth)) continue;
        const mask = url && image ? artworkMasks.current.get(url) ?? artworkMaskForTap(url, image, worldWalkArtworkAffectsTraversal(placement)) : undefined;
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
  function enterBuilding(building: WorldScenePlacement) {
    if (welcomeActive) {
      if (!welcomeTravel || building.id !== welcomeHatcheryId || welcomeEntering.current) return;
      if (welcomeStage === "travel") {
        welcomeEntering.current=true;
        walk.stopMovement();clearGesture();
        void welcomeQuest!.advance("enter",{buildingId:building.id}).then(()=>setInside(building.id))
          .catch(e=>toast({title:"Could not enter the hatchery",description:e instanceof Error?e.message:"Try again.",variant:"destructive"}))
          .finally(()=>{welcomeEntering.current=false;});
        return;
      }
    }
    if(building.holidayEntrance&&!clockAccount?.isAdmin){
      const status=entranceStatus(building.holidayEntrance);
      if(status==="locked")return;
      if(status==="ended"){walk.stopMovement();clearGesture();setEndedEntrance(true);return;}
    }
    const activity = buildingMiniGameActivity(worldId, building);
    if (activity) { openSceneAction(activity); return; }
    const miniWorld = building.roomPurpose === "attraction" ? attractionSceneId(worldId, building.id) : null;
    if (miniWorld) {
      walk.stopMovement(); clearGesture();
      navigate(`/world/${miniWorld}`);
    } else setInside(building.id);
  }
  function openSceneAction(action: WorldSceneAction) {
    walk.stopMovement(); clearGesture();
    if (action === "mixing-tree") navigate(ELYSIAN_MIXING_TREE_HREF);
    else if (action === "molten-blocks") navigate("/games/molten-blocks");
    else if (action === "lava-crawl") navigate("/games/lava-crawl");
    else if (action === "beau-prize-wheel") void beauWheel.open();
    else setFishingAction(action);
  }
  function activate(item: WorldScenePlacement) {
    if (welcomeActive) {
      if (welcomeTravel && item.kind==="building" && item.id===welcomeHatcheryId) enterBuilding(item);
      return;
    }
    // Pickups use the contextual hand action, not a remote artwork tap.
    if (item.questItem) {
      if(item.questItem.collectible) toast({title:pickupReachable(actorPosition.current,item.questItem,worldSize)
        ? "Use the hand to pick this up" : "Move closer to pick this up",description:item.questItem.name});
      return;
    }
    if (item.kind === "terrain" && item.effectType === "garden_plot") {
      setSelectedWaterSourceId(null);
      setSelectedGardenPlotId(item.id);
      return;
    }
    if ((item.kind === "decor" && item.isWaterSource) ||
        (item.kind === "terrain" && isParkWaterPath(item.effectType))) {
      setSelectedGardenPlotId(null);
      setSelectedWaterSourceId(item.id);
      return;
    }
    setSelectedGardenPlotId(null);
    if(item.kind==="building" && item.costumeShopLocked){
      setLonelleLocked(true);walk.stopMovement();clearGesture();return;
    }
    // Explicit building types take precedence over inferred legacy actions.
    if (item.kind === "building" && (item.roomPurpose === "attraction" || buildingMiniGameActivity(worldId, item))) { enterBuilding(item); return; }
    const action = sceneActions.get(item.id);
    if (action) { openSceneAction(action); return; }
    if (item.kind === "building") enterBuilding(item);
    if (item.kind === "npc") {
      if (!npcsAvailable) return;
      const npc = item.npcId ? npcsById.get(item.npcId) : null;
      if (!npc || isRetiredWorldNpc(npc.name)) return;
      if (worldId === ELYSIAN_BAYOU_WORLD_ID && isJansonNpc(npc.name)) {
        window.dispatchEvent(new Event("para:talk-janson"));
        return;
      }
      if(worldId===ELYSIAN_BAYOU_WORLD_ID&&lonelleQuest&&isLonelleNpc(npc.name)){
        setLonelleError(null);setLonelleOpen(true);walk.stopMovement();clearGesture();return;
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
  useEffect(() => {setSelectedNpc(null);setLonelleOpen(false);setLonelleLocked(false);}, [worldId]);
  useEffect(() => {
    if (!npcsAvailable) { setSelectedNpc(null); setLonelleOpen(false); }
  }, [npcsAvailable]);

  // The actual camera moves the single artwork layer every frame. Rebuild
  // its immutable children only when the overscanned camera cell, zoom,
  // authored data, or live interaction/effect state changes.
  const activateLatest = useRef(activate);
  activateLatest.current = activate;
  const readPlacementDistance = useCallback((p: WorldScenePlacement) => {
    const { geometry, pan } = renderedCamera.current;
    return Math.hypot(p.xPct * geometry.sceneWidth + pan.x - viewport.width / 2,
      p.yPct * geometry.sceneHeight + pan.y - viewport.height / 2);
  }, [viewport.width, viewport.height]);
  const placementArtwork = useMemo(() => {
    const cullViewport = { width: viewport.width + 2 * PLAYER_WORLD_CULL_CELL,
      height: viewport.height + 2 * PLAYER_WORLD_CULL_CELL };
    // Query only the overscanned portion of the authored scene plus stable
    // quest anchors. The collision index still knows every authored object.
    const margin = PLAYER_WORLD_CULL_CELL + PLAYER_WORLD_CAMERA_PADDING;
    const candidates = placementIndex({
      left:(-cullX-margin)/camera.scale,top:(-cullY-margin)/camera.scale,
      right:(viewport.width-cullX+margin)/camera.scale,bottom:(viewport.height-cullY+margin)/camera.scale,
    });
    return candidates.map(p => {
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
      // Sleeping spots are an invisible authoring region, not a player effect or obstacle.
      if (p.kind === "effect" && p.effectType === "sleep") return null;
      const sleeping = sleepingMiniPets.has(p.id);
      const asset = p.assetId ? assetsById.get(p.assetId) : null;
      const npc = p.npcId ? npcsById.get(p.npcId) : null;
      const miniPet = p.kind === "mini_pet" && p.miniPetId ? miniPetsById.get(p.miniPetId) : undefined;
      const enemy = p.kind === "enemy" && p.enemyId ? enemiesById.get(p.enemyId) : undefined;
      if (p.kind === "enemy" && (!enemy || combatView.enemies[p.id]?.defeated)) return null;
      const action = sceneActions.get(p.id);
      const isGardenPlot = p.kind === "terrain" && p.effectType === "garden_plot";
      const savedPlot = isGardenPlot ? savedPlots.get(p.id) : undefined;
      const isWaterSource = p.kind === "decor" && p.isWaterSource;
      const isInteractive = (p.holidayEntrance?.status !== "locked" || !!clockAccount?.isAdmin) && (p.kind === "building" || p.kind === "npc" || !!p.questItem?.collectible || !!action || isGardenPlot || isWaterSource);
      const legacyId = p.kind === "npc" ? npc?.legacyLocationId : p.legacyLocationId;
      const localLegacyId = legacyId && legacyMounts.get(legacyId) === p.id ? legacyId : null;
      return <PlayerScenePlacementArtwork key={p.id} p={p} asset={asset} npc={npc} miniPet={miniPet} enemy={enemy} action={action}
        visible={visible} nearby={nearby} effectsNearby={effectsNearby} sleeping={sleeping}
        sceneWidth={camera.sceneWidth} sceneHeight={camera.sceneHeight} worldWidth={camera.worldWidth} worldHeight={camera.worldHeight}
        size={size} height={height} normalDepth={placementDepths.get(p.id)!} isInteractive={isInteractive}
        disabled={isInteractive && welcomeActive && (!welcomeTravel || p.id!==welcomeHatcheryId)}
        tilled={isGardenPlot && !!savedPlot && gardenPlotIsTilled(savedPlot)} localLegacyId={localLegacyId} worldId={worldId}
        animalsSleeping={lighting.animalsSleeping} daylightStrength={lighting.daylightStrength}
        nightStrength={lighting.nightStrength} fireflyStrength={lighting.fireflyStrength} lampStrength={lighting.lampStrength}
        hatcheryMarker={nearby && welcomeTravel && p.id===welcomeHatcheryId}
        lonelleMarker={nearby && !welcomeActive && p.kind==="npc" && isLonelleNpc(npc?.name) && lonelleQuest?.stage==="available"}
        beauMarker={nearby && action === "beau-prize-wheel" && beauWheel.freeSpinAvailable}
        combatEnemy={combatView.enemies[p.id]} placementNodes={placementNodes} activateLatest={activateLatest}
        artworkQueue={artworkQueue} queueArtworkMask={queueArtworkMask} readDistance={readPlacementDistance}/>;
    });
  }, [placementIndex, artworkQueue, placementDepths, assetsById, npcsById, miniPetsById, enemiesById, sleepingMiniPets, sceneActions, legacyMounts, savedPlots,
    cullX, cullY, viewport.width, viewport.height, camera.sceneWidth, camera.sceneHeight,
    camera.worldHeight, camera.worldWidth, camera.scale, !!avatar, lighting.daylightStrength, lighting.nightStrength,
    lighting.fireflyStrength, lighting.lampStrength, lighting.animalsSleeping, beauWheel.freeSpinAvailable, combatView.enemies, lonelleQuest?.stage, welcomeActive, welcomeTravel, welcomeHatcheryId, clockAccount?.isAdmin, worldId, readPlacementDistance, queueArtworkMask]);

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
        queueArtworkMask(url, image, !!placement && worldWalkArtworkAffectsTraversal(placement), placement ? Math.hypot((actorPosition.current.x-placement.xPct)*worldSize.width,(actorPosition.current.y-placement.yPct)*worldSize.height) : Infinity);
      }
    }
  }, [avatar, assetsById, npcsById, placements, placementsById, pruneArtworkMasks, queueArtworkMask, worldSize]);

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

  if(holidayModal==="ended"||(scene.isError&&scene.error instanceof Error&&scene.error.message===HOLIDAY_ENDED_MESSAGE)) return <div className="absolute inset-0 bg-[#101b17]">
    <ViewportModalPortal><WorldBankPanel title="Holiday Event" onClose={()=>navigate(attractionExit)}>
      <p className="py-4 text-center font-semibold">{HOLIDAY_ENDED_MESSAGE}</p>
      <WelcomeChoice onClick={()=>navigate(attractionExit)}>Return to World</WelcomeChoice>
    </WorldBankPanel></ViewportModalPortal>
  </div>;
  if (scene.isError && (!scene.data || attraction)) return <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#101b17] text-[#f5d78f] px-6 text-center pointer-events-auto"
    data-testid="player-new-world-error" role="alert">
    <p>{scene.error instanceof Error ? scene.error.message : "Could not load this world."}</p>
    <button onClick={() => navigate(attractionExit)} className="border border-amber-600 rounded-lg px-4 py-2">{attraction ? "Back to parent world" : "Back to Map"}</button>
  </div>;

  return <div data-testid="player-new-world" data-world-lighting-mode={fixedLighting?"fixed":lighting.mode} data-world-night-strength={lighting.nightStrength} data-world-water-style={worldWaterStyle(worldId)} data-has-haunted-spin={hasHauntedSpin ? "true" : undefined} className="relative w-full h-full overflow-hidden bg-[#08140d] pointer-events-auto"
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
    {walkPerformance && <WorldWalkPerformancePanel stats={walkPerformance} />}
    <div ref={viewportRef} data-testid="player-new-world-viewport" data-quest-guide-pan-surface
      data-gameplay-touch-gesture="true"
      className="absolute inset-0 z-0 isolate overflow-hidden touch-none pointer-events-auto"
      style={{ ...HOME_TOUCH_SURFACE_STYLE, visibility: entryReady ? "visible" : "hidden" }}
      aria-hidden={!entryReady || undefined}
      onContextMenu={event => event.preventDefault()}>
      {mountWorldArt && <>
        <div ref={terrainMotionRef} className="absolute pointer-events-none" style={{
          visibility: activeBuilding ? "hidden" : undefined,
          left: -PLAYER_WORLD_CAMERA_PADDING, top: -PLAYER_WORLD_CAMERA_PADDING, transformOrigin: "0 0",
          width: viewport.width + 2 * PLAYER_WORLD_CAMERA_PADDING, height: viewport.height + 2 * PLAYER_WORLD_CAMERA_PADDING }}>
        <PetParkTerrain cacheRasterTiles key={worldId} suspended={!!activeBuilding} rasterPixelRatioCap={1.25}
          groundTheme={worldGroundRenderTheme(groundTheme)}
          groundPalette={worldGroundPalette(groundTheme)}
          waterStyle={worldWaterStyle(worldId)} waterNightStrength={lighting.nightStrength}
          viewportWidth={viewport.width + 2 * PLAYER_WORLD_CAMERA_PADDING} viewportHeight={viewport.height + 2 * PLAYER_WORLD_CAMERA_PADDING}
          worldWidth={camera.worldWidth} worldHeight={camera.worldHeight}
          scale={camera.scale} panX={actualPan.x + PLAYER_WORLD_CAMERA_PADDING} panY={actualPan.y + PLAYER_WORLD_CAMERA_PADDING}
          dirtPatches={terrain.dirt} stonePatches={terrain.stone} waterPatches={terrain.water} />
        </div>
        {!activeBuilding && <>
        <div ref={artworkRef} data-testid="player-new-world-art" className="pointer-events-none absolute left-0 top-0 z-0"
          style={{ width: camera.sceneWidth, height: camera.sceneHeight, transformOrigin: "0 0", transform: `translate3d(${actualPan.x}px,${actualPan.y}px,0)` }}>
        <WorldSwimFish areas={sceneContent?.swimAreas} fish={sceneContent?.swimFish} buildingId={null} groundLevel={groundLevel} sleeping={lighting.animalsSleeping}
          width={camera.sceneWidth} height={camera.sceneHeight} scale={camera.scale}
          panX={actualPan.x + PLAYER_WORLD_CAMERA_PADDING} panY={actualPan.y + PLAYER_WORLD_CAMERA_PADDING}
          viewportWidth={viewport.width + 2 * PLAYER_WORLD_CAMERA_PADDING} viewportHeight={viewport.height + 2 * PLAYER_WORLD_CAMERA_PADDING} />
        <WorldRoamLayer scope="world" sceneId={worldId} worldWindow={roamWindow} sleeping={lighting.animalsSleeping} />
        {entryReady && welcomeTravel && welcomeBayouIntro && welcomeTrail && <PlayerBuildingTrailArtwork
          key={welcomeTrail.buildingId}
          points={welcomeTrail.points} worldWidth={worldSize.width} worldHeight={worldSize.height}
          scale={camera.scale}/>}
        {placementArtwork}
        <WorldExplorationLoot onOpen={openLootChest} chests={visibleChests} width={camera.sceneWidth} height={camera.sceneHeight} scale={camera.scale}
          depthAt={point=>playerWorldStableActorDepth(parkDepthIndex({yPct:point.y,worldHeight:camera.worldHeight,kind:"pet",size:0}),sceneDepths)}/>
        <div ref={trailNodes} className="contents" aria-hidden="true">{partyNearby && !activeBuilding && partyPets.map(pet=>
          <div key={pet.inventoryId} data-testid="world-party-follower" data-pet-id={pet.inventoryId}
            className="invisible pointer-events-none absolute left-0 top-0" style={{width:WORLD_AVATAR_SIZE*camera.scale*WORLD_PARTY_PET_SCALE,height:WORLD_AVATAR_SIZE*camera.scale*WORLD_PARTY_PET_SCALE}}>
            <PetParkPetPortrait petInventoryId={pet.inventoryId} petTemplateId={pet.petTemplateId}
              hatchedImageUrl={pet.hatchedImageUrl} mode="idle" grounded size={WORLD_AVATAR_SIZE*camera.scale*WORLD_PARTY_PET_SCALE}/>
          </div>)}</div>
        {avatar?.base && <div ref={actorRef} data-testid="player-world-avatar" className="world-scene-player-avatar absolute pointer-events-none"
          style={{ left: 0, top: 0,
            width: WORLD_AVATAR_SIZE * camera.scale, height: WORLD_AVATAR_SIZE * camera.scale,
            transform: `translate3d(${actorPosition.current.x * camera.sceneWidth}px,${actorPosition.current.y * camera.sceneHeight}px,0) translate(-50%, calc(-1 * var(--world-foot-anchor, 94%)))`, zIndex: playerWorldStableActorDepth(parkDepthIndex({
              yPct: actorPosition.current.y, worldHeight: camera.worldHeight, kind: "pet", size: 0,
            }), sceneDepths) }}>
          <WalkingCharacter ref={movingRig} parts={avatar.base.parts} clothingLayers={equippedLayers}
            skinTone={avatar.skinTone} topTucked={avatar.topTucked} carriedPickup={carriedPickup} pickupLampStrength={lighting.lampStrength} ariaLabel="Your player character" />
        </div>}
        {cropArtwork}
        </div>
        <div className="absolute inset-0 z-[14] pointer-events-none" data-testid="player-new-world-atmosphere">
          <WorldOutdoorAtmosphereLayer darkness={parkSceneDarkness(lighting.nightStrength)}
            nightStrength={lighting.nightStrength} lampStrength={lighting.lampStrength}
            effects={lights} fireflies={fireflies}
            readMovingLamps={carriedPickup?.decorEffects?.some(e=>e.type==="lamp_light")?readCarriedLamps:undefined}
            sceneWindow={sceneWindow} sceneMaskRef={sceneMaskRef}
            fireflyStrength={lighting.fireflyStrength}
            panX={actualPan.x} panY={actualPan.y}
            imgWidth={camera.sceneWidth} sceneHeight={camera.sceneHeight}
            transitionMs={lighting.transitionMs} zIndex={2} />
        </div>
        {/* Shared contrast strip behind the world bag and the portaled navigation
            book, above scenery but below the joystick. Never intercept world input. */}
        {entryReady && userId && !activeBuilding && <div data-testid="world-bottom-hud-backing" aria-hidden="true"
          className="absolute inset-x-0 bottom-0 z-[19] pointer-events-none"
          style={{
            height: "max(84px, calc(env(safe-area-inset-bottom, 0px) + 72px))",
            background: "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,.32) 20%, rgba(0,0,0,.62) 40%, rgba(0,0,0,.68) 100%)",
          }} />}
        {walkEnabled && <WorldJoystick ref={joystickVisual} worldId={worldId} />}
        </>}
      </>}
    </div>
    {entryReady && welcomeTravel && !activeBuilding && !welcomeBayouIntro && <WelcomeQuestDialogue title="Find the Elysian Hatchery" portrait={<WelcomeWatcherPortrait view={welcomeQuest?.view}/>}
      intro={<p>Welcome to Elysian Bayou, Keeper! {welcomeTrail ? "Follow the golden trail on the ground toward the hatchery." : "Look for the golden exclamation mark over the hatchery."} That is where your egg will begin its transformation.</p>}>
      {welcomeHatcheryId?<WelcomeChoice onClick={()=>setWelcomeBayouIntro(true)}>Find the Hatchery</WelcomeChoice>:
        <WelcomeChoice onClick={()=>void welcomeQuest?.refresh()}>Hatchery unavailable — retry</WelcomeChoice>}
    </WelcomeQuestDialogue>}
    {entryReady && welcomeTravel && !activeBuilding && <button type="button" data-welcome-recovery className="welcome-quest-recovery welcome-quest-home welcome-quest-world-back" onClick={()=>navigate("/map")}>Back to Map</button>}
    {entryReady && welcomeActive && welcomeStage==="equip" && !activeBuilding && <WelcomeQuestDialogue title="Your Companion Is Ready!" portrait={<WelcomeWatcherPortrait view={welcomeQuest?.view}/>}
      intro={<p>Your pet is waiting in your inventory. Return to the main page to choose your companion.</p>}>
      <WelcomeChoice onClick={()=>navigate("/")}>Continue Home</WelcomeChoice>
    </WelcomeQuestDialogue>}
    {entryReady && attraction && !event && !activeBuilding && <div data-testid="attraction-navigation" className="pointer-events-none absolute inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-30 flex items-center justify-between gap-2">
      <button type="button" className="pointer-events-auto rounded-full border border-[#b99a4c]/70 bg-[#10291d]/95 px-3 py-2 text-xs font-semibold text-[#f5d77b]"
        onClick={() => { walk.stopMovement(); clearGesture(); navigate(attractionExit); }}>← Exit Attraction</button>
      {clockAccount?.isAdmin && clockAccount.emailVerified && <button type="button" data-testid="attraction-admin-controls"
        className="pointer-events-auto rounded-full border border-[#b99a4c]/70 bg-[#10291d]/95 px-3 py-2 text-xs font-semibold text-[#f5d77b]"
        onClick={() => { walk.stopMovement(); clearGesture(); navigate(`/world-editor/${worldId}`); }}>Admin Controls</button>}
    </div>}
    {entryReady && event && userId && <HolidayEventHud key={event.runId} event={event} receivedAt={eventQuery.dataUpdatedAt} worldId={worldId} userId={userId}
      modal={holidayModal} onModal={setHolidayModal} onEnded={eventEnded} admin={!!clockAccount?.isAdmin&&!!clockAccount.emailVerified}
      onExit={()=>{walk.stopMovement();clearGesture();navigate(attractionExit);}} onEdit={()=>{walk.stopMovement();clearGesture();navigate(`/world-editor/${worldId}`);}}/>}
    {entryReady && eventLive && !event && <ViewportModalPortal><WorldBankPanel title="Holiday Event" onClose={()=>navigate(attractionExit)}>
      <p className="py-3">{eventQuery.isError?"Could not load the holiday event. Please retry.":"Loading holiday event…"}</p>
      {eventQuery.isError&&<WelcomeChoice onClick={()=>void eventQuery.refetch()}>Retry</WelcomeChoice>}
      <button className="mt-2 w-full game-message-choice" onClick={()=>navigate(attractionExit)}>Return to World</button>
    </WorldBankPanel></ViewportModalPortal>}
    {endedEntrance && <ViewportModalPortal><WorldBankPanel title="Holiday Event" onClose={()=>setEndedEntrance(false)}>
      <p className="py-4 text-center font-semibold">{HOLIDAY_ENDED_MESSAGE}</p><WelcomeChoice onClick={()=>setEndedEntrance(false)}>OK</WelcomeChoice>
    </WorldBankPanel></ViewportModalPortal>}
    {entryReady && userId && !activeBuilding && <div data-testid="world-explore-toolbar" className="absolute left-[max(12px,env(safe-area-inset-left))] z-20 flex items-center gap-1"
      style={{bottom:REALM_NAV_BOOK_BOTTOM,height:REALM_NAV_BOOK_SIZE}}>
      <button type="button" aria-label="Open armor" data-testid="world-armor-button" disabled={welcomeActive||!!holidayModal} onClick={() => { walk.stopMovement(); clearGesture(); setArmorOpen(true); }}
        className="world-explore-tool-button touch-manipulation focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-50 disabled:grayscale disabled:cursor-not-allowed">
        <img src={isElysianBayou ? elysianArmorIcon : armorIcon} alt=""
          className={isElysianBayou ? "world-explore-toolbar-icon world-explore-elysian-armor-icon" : "world-explore-toolbar-icon world-explore-armor-icon"}/>
      </button>
      <button type="button" aria-label="World bag" disabled={welcomeActive||!!holidayModal} onClick={() => { walk.stopMovement(); clearGesture(); setBagOpen(true); void bag.refetch(); }}
        className="world-explore-tool-button touch-manipulation focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-50 disabled:grayscale disabled:cursor-not-allowed">
        <img src={isElysianBayou ? elysianBagIcon : worldBagIcon} alt="" className="world-explore-toolbar-icon world-explore-bag-icon"/>
      </button>
    </div>}
    {entryReady && userId && !activeBuilding && <button type="button" data-testid="world-attack-button" aria-label={carriedPickup ? "Drop "+carriedPickup.name : pickupTarget || welcomeActive ? "Pick up item" : "Attack"} title={carriedPickup ? "Drop "+carriedPickup.name : pickupTarget ? "Pick up item" : welcomeActive ? "Move closer to an item to pick it up" : "Attack"} onClick={attackMonster}
      disabled={!walkEnabled||pickupPending||placing||(welcomeActive&&!carriedPickup&&!pickupTarget)} className="absolute z-20 flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/60 bg-[#10291d]/90 text-amber-100 shadow-md touch-manipulation focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-50"
      style={{right:"max(17px, env(safe-area-inset-right))",bottom:"max(88px, calc(env(safe-area-inset-bottom, 0px) + 76px))"}}>
      {(carriedPickup || pickupTarget || welcomeActive) ? <img src={carriedPickup ? closedHandIcon : openHandIcon} alt="" draggable={false}
        className="world-explore-toolbar-icon h-11 w-11 pointer-events-none"/> : isElysianBayou ? <img src={elysianAttackIcon} alt="" className="world-explore-toolbar-icon h-11 w-11"/>
        : <Sword size={26} aria-hidden="true"/>}
    </button>}
    {entryReady && !activeBuilding && carriedPickup && <div data-testid="world-held-pickup-actions"
      className="absolute z-20 right-3 max-w-[calc(100%-24px)] rounded-lg border border-amber-400/60 bg-[#10291d]/95 p-2 text-xs text-amber-100"
      style={{bottom:"max(144px, calc(env(safe-area-inset-bottom, 0px) + 132px))"}}>
      <p className="mb-1 text-center truncate">Holding {carriedPickup.name}</p>
      <div className="flex gap-2">
        <button type="button" disabled={pickupPending} className="min-h-10 rounded-md border border-amber-400/60 bg-[#204a32] px-3 disabled:opacity-50"
          onClick={()=>releasePickup("store")}>Store</button>
        <button type="button" disabled={pickupPending} className="min-h-10 rounded-md border border-amber-400/60 px-3 disabled:opacity-50"
          onClick={()=>releasePickup("drop")}>Drop</button>
      </div>
    </div>}
    {entryReady && !activeBuilding && weaponHint>0 && !carriedPickup && <div role="status" data-testid="world-weapon-hint"
      className="pointer-events-none absolute right-3 z-20 rounded-md border border-amber-400/60 bg-[#10291d]/95 px-3 py-1.5 text-xs text-amber-100 shadow-md"
      style={{bottom:"max(144px, calc(env(safe-area-inset-bottom, 0px) + 132px))"}}>
      {WORLD_WEAPON_REQUIRED_MESSAGE}
    </div>}
    {userId && <ClearingEquipmentModal open={armorOpen} onOpenChange={setArmorOpen} onOpenInventory={()=>setArmorInventoryOpen(true)}
      avatar={avatar} inventory={equipment.inventory.data} loadout={equipment.loadout.data}
      pending={armorPending} loading={armorLoading} error={armorError} onRetry={()=>void equipment.refresh()}
      onEquip={id=>changeArmor(()=>equipment.equip.mutateAsync(id))} onUnequip={slot=>changeArmor(()=>equipment.unequip.mutateAsync(slot))}/>}
    {userId && armorInventoryOpen && <ClearingInventoryPanel open={armorInventoryOpen} onOpenChange={setArmorInventoryOpen} items={equipment.inventory.data}
      loadout={equipment.loadout.data} actionPending={armorPending} loading={armorLoading} error={armorError} onRetry={()=>void equipment.refresh()}
      onEquip={id=>changeArmor(()=>equipment.equip.mutateAsync(id))}/>}
    {bagOpen && <WorldExploreBag items={orderedBag} onPlace={placeBagItem} placing={placing}
      onReorder={(from,to)=>setBagOrder(moveWorldBagItem(orderedBag,from,to))}
      onClose={()=>setBagOpen(false)} loading={bag.isLoading} error={bag.isError} onRetry={()=>void bag.refetch()}/>}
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
        {interiorUrl ? <PlayerRoom key={activeBuilding.id + ":" + (subRoom ? subRoomId : interiorUrl)}
          imageUrl={subRoom ?? interiorUrl} exteriorUrl={roomExteriorUrl}
          nightImageUrl={!subRoom && activeAsset?.interiorImageUrl ? activeAsset.nightInteriorImageUrl : null}
          subRoom={!!subRoom} onOpenRoom={setSubRoomId}
          lonelleQuest={!subRoom&&activeBuilding.lonelleQuestShop?lonelleQuest:undefined} runLonelle={runLonelle}
          lonelleBusy={lonelleBusy} lonelleError={lonelleError} onExit={()=>setInside(null)}
          worldId={worldId} userId={userId} userCoins={clockAccount?.coins ?? 0} building={subRoom ? {...activeBuilding, isShop:false, isBank:false, costumeShop:undefined, roomPurpose:undefined, hatchingSpots:undefined} : activeBuilding} shopName={activeAsset?.name ?? linkedPage?.name ?? "Shop"}
          onTouchAction={() => { touchTapPending.current = true; }}
          items={subRoom ? [] : (sceneContent?.interiorItems ?? []).filter(item => item.buildingId === activeBuilding.id)}
          assets={assetsById} miniPets={miniPetsById} lighting={lighting} swimAreas={sceneContent?.swimAreas} swimFish={sceneContent?.swimFish} />
          : <div className="flex items-center justify-center h-full">This room has no interior artwork yet.</div>}
        <RoomLeaveButton room={!!subRoom} onClose={() => { touchTapPending.current = true; if (subRoom) setSubRoomId(null); else setInside(null); }} />
      </div>
      {linkedPage && !subRoom && <button data-testid="player-new-world-enter-linked-page"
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
    {lonelleLocked&&<LonelleLockedDialog message={!npcsAvailable?"Lonelle is away until 6:00 AM. Come back during the day.":undefined} onClose={()=>setLonelleLocked(false)}/>}
    {npcsAvailable&&lonelleOpen&&lonelleQuest&&<LonelleDialogue quest={lonelleQuest} onClose={()=>setLonelleOpen(false)} run={runLonelle} busy={lonelleBusy} error={lonelleError}/>}
    {npcsAvailable && selectedNpc && <div className="absolute inset-x-6 bottom-7 z-30 game-message-box p-2"
      role="dialog" aria-label={selectedNpc.name}>
      <div className="flex justify-between items-center">
        <span>{selectedNpc.name}</span>
        <button type="button" onClick={() => setSelectedNpc(null)} aria-label="Close NPC"
          className="px-3 py-1 border border-[#b99952] rounded-full">×</button>
      </div>
      <p className="text-sm mt-2">{selectedNpc.message}</p>
    </div>}
    {beauWheel.notice && <div role="status" className="pointer-events-none absolute inset-x-5 bottom-6 z-50 game-message-box game-message-box--compact p-2 text-center text-sm">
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
    {!entryReady && !onContentReady && <NewWorldLoadingOverlay worldId={worldId} ready={false} onReady={() => {}} onCancel={() => navigate(attractionExit)} />}
  </div>;
}


/** A single compact fallback, not a title bar, guarantees an exit in old
 * rooms, during artwork loading, and when an uploaded sign is off-screen. */
function RoomLeaveButton({ onClose, room = false }: { onClose: () => void; room?: boolean }) {
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  return <button type="button" aria-label={room ? "Leave room" : "Leave building"} data-ios-edge-control="true"
    data-testid="player-new-world-close-building" data-room-leave="true"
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
    onClick={onClose}>{room ? "Back" : "Leave"}</button>;
}

/** Match the authored room's natural aspect ratio and editor-relative 850px
 * size basis. A separate viewport keeps the room and UI above outdoor depth. */
function PlayerRoom({ worldId, userId, userCoins, imageUrl, nightImageUrl, exteriorUrl, building, shopName, onTouchAction, items, assets, miniPets, lighting, swimAreas, swimFish, subRoom = false, onOpenRoom, lonelleQuest, runLonelle, lonelleBusy, lonelleError, onExit }: Partial<WorldSwimScene> & {
  worldId: string; userId?: string; userCoins: number; imageUrl: string; nightImageUrl: string | null; exteriorUrl?: string | null; building: WorldScenePlacement; shopName: string;
  onTouchAction: () => void;
  subRoom?: boolean; onOpenRoom: (id: string) => void;
  lonelleQuest?:LonelleQuestView;runLonelle:LonelleRun;lonelleBusy:boolean;lonelleError:string|null;onExit:()=>void;
  items: WorldSceneInteriorItem[]; assets: Map<string, WorldSceneAsset>; miniPets: Map<string, SceneMiniPet>;
  lighting: ReturnType<typeof useHomeOutdoorLighting>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [art, setArt] = useState<{ url: string; ratio: number; full: boolean } | null>(null);
  const [center, setCenter] = useState({ x: .5, y: .5 });
  const [failedArt, setFailedArt] = useState<string | null>(null);
  const [failedNight, setFailedNight] = useState<string | null>(null);
  const [artAttempt, setArtAttempt] = useState(0);
  const useNight = !!nightImageUrl && lighting.nightInteriorArtworkActive && failedNight !== nightImageUrl;
  const roomArtUrl = useNight ? nightImageUrl : imageUrl;
  const loadedArt = art?.url === roomArtUrl ? art : null;
  const ratio = loadedArt?.ratio ?? art?.ratio ?? null;
  const roomDrag = useRef<{ id: number; x: number; y: number; pan: Point; tapTarget: HTMLButtonElement | null } | null>(null);
  const roomMoved = useRef(false);
  const [soulStoneId, setSoulStoneId] = useState<string | null>(null);
  const [bankAction, setBankAction] = useState<BankAction | null>(null);
  const [miniPetPickerOpen,setMiniPetPickerOpen] = useState(false);
  const [accessoryPanelOpen,setAccessoryPanelOpen] = useState(false);
  const [costumePickerOpen, setCostumePickerOpen] = useState(false);
  const [displayPet, setDisplayPet] = useState<CostumeDisplayPet | null>(null);
  const npcsAvailable = !lighting.nightInteriorArtworkActive;
  // The unfinished tour is NPC-led. Hide its interactive controls overnight
  // rather than letting a player advance the tutorial without Lonelle.
  const lonellePaused = !npcsAvailable && !!lonelleQuest && lonelleQuest.stage !== "complete";
  const costumeShop = lonellePaused ? undefined : building.costumeShop;
  const hatcheryNpc = !subRoom && building.roomPurpose === "hatchery" ? building.hatcheryNpc : undefined;
  const welcomeQuest=useWelcomeQuestContext();
  const welcomeRoom=!!welcomeQuest?.active && welcomeQuest.view?.hatcheryId===building.id &&
    ["hatchery","equip"].includes(welcomeQuest.view?.progress?.stage??"");
  const hatcheryNpcAvailable=npcsAvailable||welcomeRoom;
  const [welcomeRoomIntro,setWelcomeRoomIntro]=useState(false);
  const [hatcheryDialogue,setHatcheryDialogue] = useState<string|null>(null);
  const previousHatcheryMessage = useRef<string|null>(null);
  useEffect(()=>{setHatcheryDialogue(null);previousHatcheryMessage.current=null;},[building.id,hatcheryNpc?.npc.id]);
  const talkToHatcheryNpc = () => {
    if (!hatcheryNpc || !hatcheryNpcAvailable || welcomeRoom) return;
    const message = chooseNpcMessage(parseNpcMetadata(hatcheryNpc.specialSkill).messages, previousHatcheryMessage.current)
      ?? "Welcome to the hatchery! Choose a hatching spot to place an egg, then check its progress while it grows.";
    previousHatcheryMessage.current=message;
    setHatcheryDialogue(message);
  };
  const [tourStep,setTourStep]=useState<"select"|"head"|"left"|"right"|"equip"|"bed"|"farewell">("select");
  const [rewardPicker,setRewardPicker]=useState(false);
  const touring=npcsAvailable && lonelleQuest?.stage==="tour";
  const tourInventory=useQuery<CostumeDisplayPet[]>({queryKey:["/api/inventory"],enabled:lonelleQuest?.stage==="equipped"});
  useEffect(()=>{
    if(npcsAvailable&&lonelleQuest?.stage==="equipped"){
      const pet=costumeDisplayPets(tourInventory.data??[]).find(p=>p.inventoryId===lonelleQuest.petInventoryId);
      if(pet)setDisplayPet(pet);
    }
  },[npcsAvailable,lonelleQuest?.stage,lonelleQuest?.petInventoryId,tourInventory.data]);
  useEffect(()=>{if(lonelleQuest?.stage==="equipped")setTourStep("bed");},[lonelleQuest?.stage]);
  useEffect(()=>{
    if (!npcsAvailable) {
      setHatcheryDialogue(null);
      setTourStep(lonelleQuest?.stage==="equipped" ? "bed" : "select");
      setRewardPicker(false);
      if (lonellePaused) {
        setCostumePickerOpen(false); setMiniPetPickerOpen(false); setAccessoryPanelOpen(false); setDisplayPet(null);
      }
    }
  },[npcsAvailable,lonelleQuest?.stage,lonellePaused]);
  useEffect(()=>{
    if(touring&&tourStep==="select"&&costumeShop&&!costumePickerOpen){
      const b=costumeShop.button;setCenter({x:b.x+b.width/2,y:b.y+b.height/2});
    }
    if(lonelleQuest?.stage==="equipped"&&tourStep==="bed"&&costumeShop?.bed){
      const b=costumeShop.bed.position;setCenter({x:b.xPct,y:b.yPct});
    }
  },[touring,tourStep,lonelleQuest?.stage,costumeShop?.button,costumeShop?.bed,costumePickerOpen]);
  useEffect(() => { setCostumePickerOpen(false); setMiniPetPickerOpen(false); setAccessoryPanelOpen(false); setDisplayPet(null); }, [building.id, !!building.costumeShop]);
  const bank = usePlayerWorldBank(worldId, building.id, userId, !!building.isBank && !subRoom);
  const lockBoxes = usePlayerLockBoxes(playerBankUrl(worldId, building.id), userId, !!building.isBank && !subRoom);
  const ownedBoxNumbers = new Set(lockBoxes.data?.boxes.owned.map(box => box.number));
  const hasOwnedBoxes = ownedBoxNumbers.size > 0;
  const [nightBoxBusy, setNightBoxBusy] = useState(false);
  const [bankBoxNumber, setBankBoxNumber] = useState<number | undefined>();
  const bankBoxCamera = useRef<Point | null>(null);
  const restoreBankCamera = () => {
    if (bankBoxCamera.current) setCenter(bankBoxCamera.current);
    bankBoxCamera.current = null;
  };
  useEffect(() => { if (bank.data === null || !building.isBank) setBankAction(null); }, [bank.data, building.isBank]);
  useEffect(() => {
    if (!npcsAvailable && (bankAction !== "lockBoxes" || !hasOwnedBoxes)) { restoreBankCamera(); setBankAction(null); }
  }, [npcsAvailable, bankAction, hasOwnedBoxes]);
  const activateBank = (action: BankAction, number?: number) => {
    if (!npcsAvailable && (action !== "lockBoxes" || number === undefined || !ownedBoxNumbers.has(number))) return;
    setBankBoxNumber(number);
    setBankAction(action);
    void bank.refetch();
  };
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
  const boxButton = bank.data?.buttons.find(button => bankButtonAction(button.id) === "lockBoxes");
  const boxGeometry = boxButton && viewport.width > 0 && viewport.height > 0 ? {
    x: pan.x + boxButton.x * width, y: pan.y + boxButton.y * height,
    width: boxButton.width * width, height: boxButton.height * height,
    viewportWidth: viewport.width, viewportHeight: viewport.height,
  } : undefined;
  const measured = viewport.width > 0 && viewport.height > 0;
  const artSize = Math.max(viewport.width, viewport.height);
  const fullSource = worldArtworkUrl(roomArtUrl, artSize, typeof window === "undefined" ? 1 : window.devicePixelRatio);
  const previewSource = worldRoomPreviewUrl(roomArtUrl);
  const roomPreviewUrl = previewSource !== fullSource ? previewSource : undefined;
  const ready = !!loadedArt && measured;
  const onRoomArtLoad = (event: SyntheticEvent<HTMLImageElement>, full: boolean) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    if (!naturalWidth || !naturalHeight) return;
    setArt(previous => previous?.url === roomArtUrl && previous.full && !full
      ? previous : { url: roomArtUrl, ratio: naturalWidth / naturalHeight, full });
  };
  const retryRoomArt = () => {
    setFailedArt(null);
    setFailedNight(null);
    setArtAttempt(attempt => attempt + 1);
  };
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
  const sleepSpots = worldSleepSpots(items);
  return <><div ref={ref} data-testid="player-new-world-room-viewport"
    data-gameplay-touch-gesture="true"
    className="pointer-events-auto absolute inset-0 overflow-hidden" style={HOME_TOUCH_SURFACE_STYLE}
    onPointerDown={event => {
      // React portal events (e.g. checkout) bubble here even though their DOM
      // is outside the room; they must never start or pan the room camera.
      if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
      if (!ready || soulStone || bankAction || hatcheryDialogue || costumePickerOpen || miniPetPickerOpen || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
      roomMoved.current = false;
      const tapTarget = event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>("button:not(:disabled)") : null;
      roomDrag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, pan, tapTarget };
      // Match Pet Park: background gestures belong to the fixed room camera
      // from touch-down, not to a draggable image or a moving child.
      // The Soul Exchange stone uses the room's tap-versus-pan recognizer.
      // Capture its touch from the start so image decoding, iOS implicit
      // capture and small finger movements cannot swallow its release.
      const stoneTouch = event.pointerType !== "mouse" && (tapTarget?.dataset.worldInteriorAction === "soul-exchange" || tapTarget?.dataset.worldInteriorAction === "bank" || tapTarget?.dataset.worldInteriorAction === "costume" || tapTarget?.dataset.worldInteriorAction === "room" || tapTarget?.dataset.worldInteriorAction === "hatchery");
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
      {measured && roomPreviewUrl && !loadedArt?.full && <img key={roomPreviewUrl} src={roomPreviewUrl}
        alt="" draggable={false} decoding="async" data-testid="world-room-art-preview"
        className="absolute inset-0 h-full w-full object-fill pointer-events-none"
        onLoad={event => onRoomArtLoad(event, false)} />}
      {measured && (useNight ? <WorldInteriorNightArtwork key={roomArtUrl + artAttempt}
        imageUrl={roomArtUrl} visible width={width} height={height} effects={lights}
        cssSize={artSize} testId="player-new-world-interior-night"
        onArtworkLoad={event => onRoomArtLoad(event, true)} onArtworkError={() => setFailedNight(roomArtUrl)} />
        : <WorldSceneArtwork key={roomArtUrl + artAttempt} imageUrl={roomArtUrl} cssSize={artSize} alt="Building interior"
          fetchPriority="high" draggable={false} className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
          onArtworkError={() => setFailedArt(roomArtUrl)} onLoad={event => onRoomArtLoad(event, true)} />)}
      {ready && !subRoom && <WorldSwimFish areas={swimAreas} fish={swimFish} buildingId={building.id} groundLevel={1} sleeping={lighting.animalsSleeping}
        width={width} height={height} scale={width / 850} panX={pan.x} panY={pan.y}
        viewportWidth={viewport.width} viewportHeight={viewport.height} />}
      {ready && !subRoom && <SceneRoamArtwork scope="world" sceneId={worldId+"-"+building.id} sleeping={lighting.animalsSleeping} />}
      {ready && <HomeInteriorDarknessLayer darkness={building.interiorDarkness ?? 35}
        effects={lights} panX={0} imgWidth={width} sceneHeight={height}
        sunlightStrength={lighting.daylightStrength} keepMaskMounted transitionMs={0} zIndex={2} worldRoomCutouts />}
      {ready && (["decor", "effect"] as const).map(kind => <div key={kind}
        className="absolute inset-0 pointer-events-none" style={{ zIndex: kind === "decor" ? 1 : 3 }}>
        {kind === "decor" && npcsAvailable && building.isBank && bank.data?.banker && <WorldBankerArtwork banker={bank.data.banker}
          position={bank.data.bankerPlacement ?? DEFAULT_BANKER_PLACEMENT} width={width} height={height}/>}
        {kind === "decor" && hatcheryNpcAvailable && hatcheryNpc && <WorldBankerArtwork banker={hatcheryNpc.npc} position={hatcheryNpc.position}
          width={width} height={height} onTalk={talkToHatcheryNpc}/>}
        {kind === "decor" && npcsAvailable && costumeShop?.owner && <WorldBankerArtwork banker={costumeShop.owner} position={costumeShop.ownerPosition} width={width} height={height}/>}
        {items.filter(item => !isRoomDoor(item) && (kind === "decor" ? item.kind === "decor" || item.kind === "mini_pet" : item.kind === "effect" && item.effectType !== "sleep")).map(item => {
          const asset = item.kind === "decor" && item.assetId ? assets.get(item.assetId) : null;
          const miniPet = item.kind === "mini_pet" ? miniPets.get(item.assetId ?? "") : undefined;
          const sleepingOnSpot = !!miniPet && worldMiniPetSleeping(item, sleepSpots, width, height, width / 850);
          if (item.kind === "mini_pet" && !npcsAvailable && !sleepingOnSpot) return null;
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
              disabled={welcomeRoom} onClick={() => { if (!soulStone) setSoulStoneId(item.id); }}>
              <WorldSceneArtwork imageUrl={asset.imageUrl} cssSize={size} alt="" draggable={false} className="pointer-events-none h-full w-full select-none object-contain" />
              <WorldInteriorSparkle id={item.id} edge/>
            </button> : <WorldSceneArtwork imageUrl={asset.imageUrl} cssSize={size} alt="" draggable={false} className="h-full w-full object-contain" />)}
            {miniPet && <MiniPetArtwork pet={miniPet} scene placementId={item.id} sleeping={sleepingOnSpot} />}
            {item.kind === "decor" && asset && <SceneRoamArtwork scope="decor-world" sceneId={asset.id} sleeping={lighting.animalsSleeping} />}
            {item.kind === "decor" && asset?.decorSwim && <DecorSwimFish scene={asset.decorSwim} size={size} sleeping={lighting.animalsSleeping} />}
            {item.kind === "effect" && item.effectType && <span className="absolute inset-0"
              style={{ opacity: item.effectType === "warm_glow" ? lighting.daylightStrength : 1 }}>
              <ParkEffectVisual type={item.effectType as ParkEffectType} color={item.effectColor ?? undefined} reducedMotion={false} interior />
            </span>}
          </div>;
        })}
      </div>)}
      {ready && items.filter(item => !!roomDoorImage(item)).map(item => <button key={item.id}
        type="button" aria-label="Enter room" data-testid={`player-room-door-${item.id}`} data-world-interior-action="room"
        className="pointer-events-auto absolute z-20 touch-none border-0 bg-transparent p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200"
        style={{left: item.xPct*width, top: item.yPct*height, width: item.size*width/850, height: item.size*width/850, transform:"translate(-50%, -50%)"}}
        disabled={welcomeRoom} onClick={() => onOpenRoom(item.id)}/>)}
      {ready && !subRoom && bank.data?.buttons.map(button => {
        const action = bankButtonAction(button.id);
        if (action === "lockBoxes" && lockBoxes.data) {
          return <div key={button.id} className="pointer-events-none absolute z-20"
            style={{ left: button.x * 100 + "%", top: button.y * 100 + "%", width: button.width * 100 + "%", height: button.height * 100 + "%" }}>
            {lockBoxes.data.layout.tiles.map(tile => {
              const owned = ownedBoxNumbers.has(tile.number);
              if (!npcsAvailable && !owned) return null;
              const g = lockBoxTileBounds(tile.corners);
              return <button key={tile.number} type="button" aria-label={"Lock box " + tile.number} data-owned={owned || undefined}
              data-testid={"world-bank-lockbox-" + tile.number} data-world-interior-action="bank"
              className="pointer-events-auto absolute touch-none bg-transparent hover:bg-[#f5cf79]/15 focus-visible:bg-[#f5cf79]/30"
              style={{ left: g.x * 100 + "%", top: g.y * 100 + "%", width: g.width * 100 + "%", height: g.height * 100 + "%", clipPath: "polygon(" + g.polygon + ")" }} onClick={() => activateBank(action, tile.number)}>
                {owned ? <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <polygon points={g.polygon.replaceAll("%", "").replaceAll(", ", " ")} fill="#eac56b" fillOpacity=".12" stroke="#f8d77d" strokeWidth="4" vectorEffect="non-scaling-stroke" />
                </svg> : <WorldInteriorSparkle id={button.id + tile.number} small/>}
              </button>; })}
          </div>;
        }
        return npcsAvailable && action && <button key={button.id} type="button" aria-label={button.label}
          data-testid={"world-bank-hotspot-" + action} data-world-interior-action="bank"
          className="absolute z-20 touch-none rounded-md border border-transparent bg-transparent focus-visible:border-[#f5cf79] focus-visible:bg-[#163a24]/30 hover:border-[#f5cf79]/50"
          style={{ left: button.x * 100 + "%", top: button.y * 100 + "%", width: button.width * 100 + "%", height: button.height * 100 + "%" }}
          onClick={() => activateBank(action)}><WorldInteriorSparkle id={button.id}/></button>;
      })}
      {ready && costumeShop?.bed && <WorldCostumeBedArtwork bed={costumeShop.bed} width={width} height={height}
        enabled={!!displayPet} petInventoryId={displayPet?.inventoryId} onClick={()=>{if(displayPet)setMiniPetPickerOpen(true);}}/>}
      {ready && costumeShop && <button type="button" data-testid="world-costume-select-pet" data-world-interior-action="costume"
        aria-label="Select Pet" onClick={() => setCostumePickerOpen(true)}
        className="absolute z-20 touch-none rounded-full bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200"
        style={{left: costumeShop.button.x * 100 + "%", top: costumeShop.button.y * 100 + "%", width: costumeShop.button.width * 100 + "%", height: costumeShop.button.height * 100 + "%"}}>
        <WorldSelectPetCircle label={displayPet ? costumePetName(displayPet) : "Select Pet"} occupied={!!displayPet}/>
        {displayPet && <div className="pointer-events-none absolute bottom-1/2 left-1/2 -translate-x-1/2" data-testid="world-costume-display-pet">
          <PetParkPetPortrait key={displayPet.inventoryId} petInventoryId={displayPet.inventoryId} petTemplateId={displayPet.petTemplateId}
            hatchedImageUrl={displayPet.hatchedImageUrl} size={Math.max(1, costumeShop.button.width * width)} mode="idle" grounded showMiniPet={false}/>
        </div>}
      </button>}
      {ready && !subRoom && building.roomPurpose === "hatchery" && <WorldHatchery key={building.id+":"+userId} worldId={worldId} buildingId={building.id} userId={userId} spots={building.hatchingSpots??[]} tutorialNpc={welcomeRoom ? hatcheryNpc?.npc : undefined} tutorialIntroOpen={welcomeRoom&&!welcomeRoomIntro}/>}
      {ready && building.isShop && <PlayerPetParkShopShelf
        worldShop={{ worldId, name: shopName }} buildingId={building.id}
        itemIds={building.shopItemIds} placements={building.shopItemPlacements}
        imageWidth={width} imageHeight={height} />}
    </div>
    {!loadedArt?.full && <WorldRoomTransition roomName={shopName} exteriorUrl={exteriorUrl}
      showingPreview={ready} failed={failedArt === roomArtUrl} onRetry={retryRoomArt} />}
    {ready && npcsAvailable && building.isBank && !bank.data && <div className="pointer-events-auto absolute inset-x-3 bottom-3 z-30 flex justify-center">
      <button type="button" disabled={bank.isFetching} onClick={() => void bank.refetch()}
        className="rounded-lg border border-[#b99a4c]/60 bg-[#10291d]/95 px-3 py-2 text-xs text-amber-100">
        {bank.isFetching ? "Opening bank services…" : bank.isError ? "Bank unavailable · retry" : "Bank services unavailable · retry"}
      </button>
    </div>}
    {ready && welcomeRoom && welcomeQuest?.view?.progress?.stage==="hatchery" && !welcomeRoomIntro && <WelcomeQuestDialogue title="Welcome to the Hatchery" name={hatcheryNpc?.npc.name??"Hatchery Keeper"}
      portrait={hatcheryNpc ? <BankerGuideFigure banker={hatcheryNpc.npc} phase="talking_casual" testId="welcome-hatchery-guide-figure"/> : undefined}
      intro={<p>Choose an empty hatching spot and place your new egg. Use the hatching potions from your Welcome Rewards to help it grow, then tap the ready egg to meet your companion!</p>}>
      <WelcomeChoice onClick={()=>setWelcomeRoomIntro(true)}>Choose a Hatching Spot</WelcomeChoice>
    </WelcomeQuestDialogue>}
    {npcsAvailable && hatcheryDialogue && hatcheryNpc && <ViewportModalPortal>
      <WorldBankPanel title={hatcheryNpc.npc.name} dialogue closeLabel="Close hatchery dialogue"
        floatingPortrait={<BankerGuideFigure banker={hatcheryNpc.npc} phase="talking_casual" testId="hatchery-guide-figure"/>}
        portraitTestId="hatchery-floating-portrait" onClose={()=>setHatcheryDialogue(null)}>
        <div className="space-y-3 pt-1 text-center">
          <p className="text-sm leading-relaxed">{hatcheryDialogue}</p>
          <GuideChoice primary onClick={()=>setHatcheryDialogue(null)}>Continue</GuideChoice>
        </div>
      </WorldBankPanel>
    </ViewportModalPortal>}
    {costumePickerOpen && costumeShop && <ViewportModalPortal><WorldCostumePetPicker selected={displayPet}
      onSelect={pet => {setDisplayPet(pet); setMiniPetPickerOpen(false); setAccessoryPanelOpen(false); setCostumePickerOpen(false);if(touring)setTourStep("head");}} onClose={() => setCostumePickerOpen(false)}/></ViewportModalPortal>}
    {miniPetPickerOpen && costumeShop && displayPet && <ViewportModalPortal>
      <WorldCostumeMiniPetPicker key={displayPet.inventoryId} petInventoryId={displayPet.inventoryId}
        petName={costumePetName(displayPet)} onClose={()=>setMiniPetPickerOpen(false)}/>
    </ViewportModalPortal>}
    {accessoryPanelOpen && costumeShop && displayPet && <ViewportModalPortal>
      <WorldPetAccessoryPanel key={displayPet.inventoryId} petInventoryId={displayPet.inventoryId} petName={costumePetName(displayPet)} userCoins={userCoins} onClose={()=>setAccessoryPanelOpen(false)}/>
    </ViewportModalPortal>}
    {!npcsAvailable && bankAction === "lockBoxes" && userId && hasOwnedBoxes && <WorldBankPanel
      title={bankBoxNumber && ownedBoxNumbers.has(bankBoxNumber) ? "Lock box " + lockBoxLabel(bankBoxNumber) : "Your lock boxes"}
      onClose={() => { restoreBankCamera(); setBankAction(null); }} busy={nightBoxBusy}>
      <WorldBankLockBoxPanel key={bankBoxNumber} url={playerBankUrl(worldId, building.id)} userId={userId} coins={0}
        ownedOnly initialNumber={bankBoxNumber && ownedBoxNumbers.has(bankBoxNumber) ? bankBoxNumber : undefined}
        onBusy={setNightBoxBusy} onBack={() => { restoreBankCamera(); setBankAction(null); }} />
    </WorldBankPanel>}
    {npcsAvailable && bankAction && bank.data && userId && <WorldBankDialog key={bankAction + ":" + bankBoxNumber} url={playerBankUrl(worldId, building.id)}
      userId={userId} initialAction={bankAction} initialNumber={bankBoxNumber} state={bank.data} refresh={() => bank.refetch()} refreshing={bank.isFetching}
      lockBoxes={lockBoxes.data} boxGeometry={boxGeometry} boxesRefreshing={lockBoxes.isFetching}
      refreshLockBoxes={() => lockBoxes.refetch()}
      focusLockBoxes={() => {
        if (boxButton) {
          bankBoxCamera.current ??= center;
          setCenter({ x: boxButton.x + boxButton.width / 2, y: boxButton.y + boxButton.height / 2 });
        }
      }}
      restoreBankCamera={restoreBankCamera}
      onClose={() => { restoreBankCamera(); setBankAction(null); }}/>}
    {soulStone && <Suspense fallback={<div role="status" className="pointer-events-none absolute inset-x-3 bottom-3 rounded-lg border border-[#b99952] bg-[#122a20]/95 p-3 text-center text-amber-100">Opening Soul Exchange…</div>}>
      <WorldSceneSoulExchange key={soulStone.id} stoneRef={soulStoneRef}
        geometryKey={`${width}:${height}:${pan.x}:${pan.y}:${soulStone.xPct}:${soulStone.yPct}:${soulStone.size}:${soulStone.rotation ?? 0}`}
        onTouchAction={onTouchAction} onClose={() => setSoulStoneId(null)} />
    </Suspense>}
  </div>
  {ready && costumeShop && <WorldCostumeBarHud config={costumeShop.bar ?? DEFAULT_COSTUME_BAR}>
    {displayPet ? <>
      {!touring&&lonelleQuest?.stage!=="equipped"&&<div className="flex justify-center gap-1 pointer-events-auto">
        <button type="button" data-testid="world-pet-accessories" onClick={()=>setAccessoryPanelOpen(true)} className="rounded-full bg-black/75 px-2 py-1 text-[10px] text-[#ffe1a0]">Accessories</button>
        {!costumeShop.bed&&<button type="button" data-testid="world-costume-mini-pet-trigger" onClick={()=>setMiniPetPickerOpen(true)} className="rounded-full bg-black/75 px-2 py-1 text-[10px] text-[#ffe1a0]">Mini Pets</button>}
      </div>}
      <PetCostumeEquipmentSection key={displayPet.inventoryId}
      petInventoryId={displayPet.inventoryId} petName={displayPet.petNickname || displayPet.name}
      userCoins={userCoins} deviceSurface bar={costumeShop.bar ?? DEFAULT_COSTUME_BAR}
      tutorialRewardId={touring&&tourStep==="equip"?lonelleQuest?.reward?.inventoryId:undefined} onTutorialPickerChange={setRewardPicker}
      onTutorialEquipped={()=>{if(touring)void runLonelle("equip",displayPet.inventoryId);}}/></> : undefined}
  </WorldCostumeBarHud>}
  {ready && (lonellePaused || (!npcsAvailable && building.isBank)) && <div role="status" data-testid="world-npc-away-message"
    className="pointer-events-none absolute inset-x-5 bottom-5 z-30 game-message-box game-message-box--compact p-2 text-center text-sm">
    {lonellePaused ? "Lonelle returns at 6:00 AM. Your quest progress is saved." : "The banker returns at 6:00 AM."}
  </div>}
  {ready&&npcsAvailable&&costumeShop&&lonelleQuest&&<>
    {(lonelleQuest.stage==="finding"&&lonelleQuest.hasScarf||lonelleQuest.stage==="reward")&&
      <LonelleDialogue room quest={lonelleQuest} onClose={onExit} run={runLonelle} busy={lonelleBusy} error={lonelleError}/>}
    {(touring||lonelleQuest.stage==="equipped")&&tourStep!=="farewell"&&
      <LonelleShopTour quest={lonelleQuest} step={tourStep} petPicker={costumePickerOpen} rewardPicker={rewardPicker}
        hasBed={!!costumeShop.bed&&!!displayPet} error={lonelleError} onNext={()=>{
          setTourStep(step=>step==="head"?"left":step==="left"?"right":step==="right"?"equip":step==="bed"?"farewell":step);
        }}/>}
    {lonelleQuest.stage==="equipped"&&tourStep==="farewell"&&
      <LonelleDialogue finished quest={lonelleQuest} onClose={onExit} run={runLonelle} busy={lonelleBusy} error={lonelleError}/>}
  </>}
  </>;
}
