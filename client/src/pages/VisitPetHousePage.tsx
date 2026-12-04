import type { HomeDecorHabitat } from "@shared/homeDecorHabitat";
import { decorDrawDepth, type WorldDecorSurface } from "@shared/decorSurface";
import { homePointDarkness } from "@/lib/homeItemEffects";
import DecorSwimFish from "@/components/DecorSwimFish";
import SceneRoamArtwork from "@/components/SceneRoamArtwork";
import type { DecorSwimScene } from "@shared/decorSwimAreas";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X, Heart, Sword, Shield, Star } from "lucide-react";
import PetAnimator from "@/components/PetAnimator";
import ErrorBoundary from "@/components/ErrorBoundary";
import SendGiftModal from "@/components/SendGiftModal";
import { HomeInteriorDarknessLayer, HomeInteriorEffectsLayer, HomeInteriorExitSparkle } from "@/components/HomeInteriorEffect";
import HomeCapacityIndicator from "@/components/HomeCapacityIndicator";
import HomeBundleTerrainLayer from "@/components/HomeBundleTerrainLayer";
import PetParkTerrainDetail from "@/components/PetParkTerrainDetail";
import type { HomeBundleGardenPlot } from "@shared/homeBundleGardenPlots";
import { HomeOutdoorAtmosphereLayer, useHomeOutdoorLighting } from "@/components/HomeOutdoorAtmosphere";
import type { HomeOutdoorLightingMode } from "@/lib/homeOutdoorLighting";
import PetSleepZzz from "@/components/PetSleepZzz";
import PetFireReaction from "@/components/PetFireReaction";
import PetHomeVisitRewardCue from "@/components/PetHomeVisitRewardCue";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { clampPetHousePlayerScale, getHouseBuildingDecorLimit, getHouseBuildingPetLimit, getHouseOutdoorDecorLimit, getHouseOutdoorPetLimit, homeSceneItemCountsTowardDecorLimit, isHouseInteriorPointOverActiveFire, isHouseInteriorSleepPosition, type BuildingSize, type HomeCatalogEffect, type HomeSceneItemType, type HouseBuildingType, type HouseInteriorEffect } from "@shared/housing";
import { defaultPetHouseGroundPosition, PET_HOUSE_INTERIOR_PET_BASE_SIZE, PET_HOUSE_OUTDOOR_PET_BASE_SIZE, petHouseScenePetSize } from "@/lib/petHouseSizing";
import { centeredHomeCameraPanX, clampHomeCameraPanX, homeCameraPointerDeltaX, HOME_TOUCH_SURFACE_STYLE, observeHomeViewport, safeSetPointerCapture } from "@/lib/homeCrossDevice";

import { broadenHomeAttachedLampIllumination, buildHomeLampItemEffects, buildHomeSleepDecorEffects, getHomeItemDisplayImage, isTapEffectHomeItem } from "@/lib/homeItemEffects";
import { broadenHomeBundleLampIllumination } from "@/lib/homeBundleLighting";
import { useStageSurroundings } from "@/lib/stageSurroundings";
import ViewportScenePortal from "@/components/ViewportScenePortal";
import ViewportHudPortal from "@/components/ViewportHudPortal";

// ── Types ────────────────────────────────────────────────────────────────────
interface VisitedPet {
  inventoryId: string; shopItemId: string; name: string; nickname: string | null;
  imageUrl: string | null; hatchedImageUrl: string | null; eggImageUrl: string | null;
  rarity: number | null; petLevel: number; petHealth: number; petAtk: number; petDef: number;
  petTemplateId: string | null; posLeft: string | null; posTop: string | null; location: string | null;
  homeScalePct: number; homeFlipped: boolean;
  visitRewardAvailable?: boolean; visitRewardAmount?: number;
}
interface ActiveBundle {
  id: string; name: string; bgImageUrl: string | null; maxOutdoorPets?: number; maxOutdoorDecor?: number; exteriorEffects?: HouseInteriorEffect[];
  playerLighting?: { outdoorMode: HomeOutdoorLightingMode; offInteriorEffectIds: Record<string, string[]> };
  buildings: { id: string; name: string; imageUrl: string; posX: number; posY: number; width: number; flippedX: boolean; interiorImageUrl?: string | null; interiorEffects?: HouseInteriorEffect[]; interiorDarkness?: number; leaveButtonX?: number | null; leaveButtonY?: number | null; maxPets?: number | null; size?: BuildingSize | null; buildingType?: HouseBuildingType | null }[];
}
interface PlacedDecorItem {
  id: string; decorItemId: string; xPct: number; yPct: number; size: number; flipped: boolean; effectEnabled: boolean;
  item: { decorSurface?: WorldDecorSurface; decorSwim?: DecorSwimScene; homeHabitat?: HomeDecorHabitat; id: string; name: string; imageUrl: string | null; type: HomeSceneItemType; homeSceneSize: number; homeEffect: HomeCatalogEffect | null; homeTapImageUrl: string | null; homeEffectX: number; homeEffectY: number; homeEffectSize: number };
}
interface EquippedAccessory {
  id: string; name: string; imageUrl: string | null;
  atkBoost: number | null; defBoost: number | null; healthBoost: number | null;
}

const DEFAULT_BG_RATIO = 1920 / 2400;
const BUILDING_REF_H = 900;

const RARITY_LABEL: Record<number, string> = { 1: "Common", 2: "Uncommon", 3: "Rare", 4: "Epic", 5: "Legendary" };
const RARITY_COLOR: Record<number, string> = { 1: "#a89878", 2: "#6dbf6d", 3: "#5ba3e0", 4: "#c373f5", 5: "#ffd700" };

function parsePetPct(s: string | null): number | null {
  if (!s) return null;
  const v = parseFloat(s);
  if (!isNaN(v)) return Math.max(0, Math.min(1, v / 100));
  const m = s.match(/calc\(([\d.]+)%/);
  if (m) return Math.max(0, Math.min(1, parseFloat(m[1]) / 100));
  return null;
}

function randomGroundConfig(index: number) {
  const { centerX, centerY } = defaultPetHouseGroundPosition(index);
  return { size: PET_HOUSE_OUTDOOR_PET_BASE_SIZE, centerX, centerY };
}

// ── Pet Stat Popup ────────────────────────────────────────────────────────────
function PetStatPopup({ pet, onClose }: { pet: VisitedPet; onClose: () => void }) {
  const { data: accessories = [], isLoading: accsLoading } = useQuery<EquippedAccessory[]>({
    queryKey: ["/api/pet", pet.inventoryId, "accessories/public"],
    queryFn: async () => {
      const res = await fetch(`/api/pet/${pet.inventoryId}/accessories/public`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: 30000,
  });

  const rarityColor = RARITY_COLOR[pet.rarity ?? 1] ?? "#a89878";
  const rarityLabel = RARITY_LABEL[pet.rarity ?? 1] ?? "Common";
  const displayName = pet.nickname ?? pet.name;

  return (
    <div
      data-testid="overlay-pet-stat-popup"
      className="fixed inset-0 flex items-end justify-center"
      style={{ zIndex: 120, background: "rgba(0,0,0,0.55)" }}
      onClick={onClose}
    >
      <div
        data-testid="panel-pet-stat"
        onClick={e => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 480,
          background: "linear-gradient(180deg, #0f0a18 0%, #130c1e 100%)",
          border: "1px solid rgba(180,140,255,0.22)",
          borderBottom: "none",
          borderRadius: "20px 20px 0 0",
          padding: "20px 20px 32px",
          boxShadow: "0 -8px 40px rgba(0,0,0,0.7)",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 14, marginBottom: 16 }}>
          <div style={{
            width: 72, height: 72, flexShrink: 0,
            borderRadius: 14,
            background: "rgba(255,255,255,0.04)",
            border: `1.5px solid ${rarityColor}55`,
            display: "flex", alignItems: "center", justifyContent: "center",
            overflow: "hidden",
          }}>
            {pet.petTemplateId ? (
              <PetAnimator petTemplateId={pet.petTemplateId} petInventoryId={pet.inventoryId} costumeAccess="public" mode="static" size={68} fillContainer />
            ) : (pet.hatchedImageUrl || pet.imageUrl) ? (
              <img src={pet.hatchedImageUrl ?? pet.imageUrl ?? ""} alt={displayName} draggable={false} style={{ width: 68, height: 68, objectFit: "contain" }} />
            ) : (
              <span style={{ fontSize: 32 }}>🐾</span>
            )}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontFamily: "Lora, serif", fontSize: 15, fontWeight: 700, color: "#f0e8ff", margin: "0 0 2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              data-testid="text-pet-stat-name">{displayName}</p>
            {pet.nickname && (
              <p style={{ fontFamily: "Lora, serif", fontSize: 11, color: "#9070c0", margin: "0 0 6px" }}>{pet.name}</p>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontFamily: "Lora, serif", fontSize: 10, letterSpacing: "0.1em", color: rarityColor, background: `${rarityColor}18`, border: `1px solid ${rarityColor}45`, borderRadius: 99, padding: "2px 8px" }}>{rarityLabel}</span>
              <span style={{ fontFamily: "Lora, serif", fontSize: 10, color: "#d4a017", display: "flex", alignItems: "center", gap: 3 }}>
                <Star size={10} style={{ color: "#d4a017" }} />Lv.{pet.petLevel}
              </span>
            </div>
          </div>

          <button
            data-testid="button-close-pet-stat"
            onClick={onClose}
            style={{ width: 30, height: 30, borderRadius: "50%", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "rgba(255,255,255,0.5)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
          >
            <X size={14} />
          </button>
        </div>

        <div style={{ height: 1, background: "rgba(180,140,255,0.12)", marginBottom: 14 }} />

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 16 }}>
          <div style={{ background: "rgba(255,100,100,0.08)", border: "1px solid rgba(255,100,100,0.2)", borderRadius: 12, padding: "10px 8px", textAlign: "center" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, marginBottom: 4 }}>
              <Heart size={11} style={{ color: "#ff7070" }} />
              <span style={{ fontFamily: "Lora, serif", fontSize: 9, letterSpacing: "0.12em", color: "#ff7070", textTransform: "uppercase" }}>HP</span>
            </div>
            <p data-testid="text-pet-stat-hp" style={{ fontFamily: "Lora, serif", fontSize: 17, fontWeight: 700, color: "#ffaaaa", margin: 0 }}>{pet.petHealth}</p>
          </div>
          <div style={{ background: "rgba(255,170,50,0.08)", border: "1px solid rgba(255,170,50,0.2)", borderRadius: 12, padding: "10px 8px", textAlign: "center" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, marginBottom: 4 }}>
              <Sword size={11} style={{ color: "#ffaa33" }} />
              <span style={{ fontFamily: "Lora, serif", fontSize: 9, letterSpacing: "0.12em", color: "#ffaa33", textTransform: "uppercase" }}>ATK</span>
            </div>
            <p data-testid="text-pet-stat-atk" style={{ fontFamily: "Lora, serif", fontSize: 17, fontWeight: 700, color: "#ffd080", margin: 0 }}>{pet.petAtk}</p>
          </div>
          <div style={{ background: "rgba(80,160,255,0.08)", border: "1px solid rgba(80,160,255,0.2)", borderRadius: 12, padding: "10px 8px", textAlign: "center" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, marginBottom: 4 }}>
              <Shield size={11} style={{ color: "#60a8ff" }} />
              <span style={{ fontFamily: "Lora, serif", fontSize: 9, letterSpacing: "0.12em", color: "#60a8ff", textTransform: "uppercase" }}>DEF</span>
            </div>
            <p data-testid="text-pet-stat-def" style={{ fontFamily: "Lora, serif", fontSize: 17, fontWeight: 700, color: "#a0c8ff", margin: 0 }}>{pet.petDef}</p>
          </div>
        </div>

        <div>
          <p style={{ fontFamily: "Lora, serif", fontSize: 9, letterSpacing: "0.2em", color: "#7060a0", textTransform: "uppercase", margin: "0 0 8px" }}>Equipped Accessories</p>
          {accsLoading ? (
            <p style={{ fontFamily: "Lora, serif", fontSize: 11, color: "rgba(200,180,255,0.3)", margin: 0 }}>Loading…</p>
          ) : accessories.length === 0 ? (
            <p style={{ fontFamily: "Lora, serif", fontSize: 11, color: "rgba(200,180,255,0.3)", margin: 0 }}>No accessories equipped</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {accessories.map(acc => (
                <div
                  key={acc.id}
                  data-testid={`row-accessory-${acc.id}`}
                  style={{ display: "flex", alignItems: "center", gap: 10, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(180,140,255,0.15)", borderRadius: 10, padding: "7px 10px" }}
                >
                  {acc.imageUrl && (
                    <img src={acc.imageUrl} alt={acc.name} style={{ width: 28, height: 28, objectFit: "contain", flexShrink: 0 }} />
                  )}
                  <span style={{ fontFamily: "Lora, serif", fontSize: 12, color: "#d4c0f0", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{acc.name}</span>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    {(acc.healthBoost ?? 0) > 0 && <span style={{ fontFamily: "Lora, serif", fontSize: 10, color: "#ffaaaa" }}>+{acc.healthBoost} HP</span>}
                    {(acc.atkBoost ?? 0) > 0 && <span style={{ fontFamily: "Lora, serif", fontSize: 10, color: "#ffd080" }}>+{acc.atkBoost} ATK</span>}
                    {(acc.defBoost ?? 0) > 0 && <span style={{ fontFamily: "Lora, serif", fontSize: 10, color: "#a0c8ff" }}>+{acc.defBoost} DEF</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Read-only Interior Viewer ─────────────────────────────────────────────────
function InteriorViewerVisit({ url, placedItems, placedPets, effects = [], darkness = 0, sunlightStrength = 1, fishSleeping = false, offEffectIds, itemEffectOverrides, onToggleLightEffect, onToggleItemEffect, petLimit, decorLimit, leaveButtonX = 0.92, leaveButtonY = 0.06, onClose, onPetClick, reactingPetId, pendingRewardPetId }: {
  url: string;
  placedItems: PlacedDecorItem[];
  placedPets: VisitedPet[];
  effects?: HouseInteriorEffect[];
  darkness?: number;
  sunlightStrength?: number;
  fishSleeping?: boolean;
  offEffectIds: ReadonlySet<string>;
  itemEffectOverrides: Readonly<Record<string, boolean>>;
  onToggleLightEffect: (effect: HouseInteriorEffect) => void;
  onToggleItemEffect: (item: PlacedDecorItem) => void;
  petLimit: number;
  decorLimit: number;
  leaveButtonX?: number;
  leaveButtonY?: number;
  onClose: () => void;
  onPetClick: (pet: VisitedPet) => void;
  reactingPetId: string | null;
  pendingRewardPetId: string | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const aspectRef = useRef(16 / 9);
  const imgWidthRef = useRef(0);
  const containerHRef = useRef(0);
  const [panX, setPanX] = useState(0);
  const [imgWidth, setImgWidth] = useState(0);
  const [containerH, setContainerH] = useState(0);
  const [aspect, setAspect] = useState(16 / 9);
  const panStartRef = useRef<{ startX: number; startY: number; startPanX: number; pid: number; moved: boolean; toggleEffectId: string | null } | null>(null);

  const itemLampEffects = useMemo(
    () => buildHomeLampItemEffects(
      placedItems,
      containerH,
      item => itemEffectOverrides[item.id] ?? item.effectEnabled === true,
      imgWidth,
    ),
    [placedItems, containerH, itemEffectOverrides, imgWidth],
  );
  const itemSleepEffects = useMemo(
    () => buildHomeSleepDecorEffects(placedItems, containerH, imgWidth),
    [placedItems, containerH, imgWidth],
  );
  const itemLampIlluminationEffects = useMemo(
    () => broadenHomeAttachedLampIllumination(itemLampEffects),
    [itemLampEffects],
  );
  const bundleLampIlluminationEffects = useMemo(
    () => broadenHomeBundleLampIllumination(effects),
    [effects],
  );
  const roomLightEffects = useMemo(
    () => [...bundleLampIlluminationEffects, ...itemLampIlluminationEffects],
    [bundleLampIlluminationEffects, itemLampIlluminationEffects],
  );
  const roomSleepEffects = useMemo(() => [...effects, ...itemSleepEffects], [effects, itemSleepEffects]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const recalc = () => {
      try {
        const w = container.offsetWidth;
        const h = container.offsetHeight;
        const imgW = h * aspectRef.current;
        const newPanX = centeredHomeCameraPanX(w, imgW);
        setPanX(newPanX);
        setImgWidth(imgW);
        setContainerH(h);
        imgWidthRef.current = imgW;
        containerHRef.current = h;
      } catch {}
    };
    return observeHomeViewport(container, recalc, "artwork-scene");
  }, [aspect]);

  const onDown = useCallback((e: React.PointerEvent) => {
    e.stopPropagation();
    const effectTarget = e.target instanceof Element
      ? e.target.closest<HTMLElement>("[data-player-toggle-effect-id]")
      : null;
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    panStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startPanX: panX,
      pid: e.pointerId,
      moved: false,
      toggleEffectId: effectTarget?.dataset.playerToggleEffectId ?? null,
    };
  }, [panX]);

  const onMove = useCallback((e: React.PointerEvent) => {
    e.stopPropagation();
    const drag = panStartRef.current;
    if (!drag || drag.pid !== e.pointerId) return;
    const container = containerRef.current;
    if (!container) return;
    const w = container.offsetWidth;
    const h = container.offsetHeight;
    const imgW = h * aspectRef.current;
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 7) drag.moved = true;
    const panDelta = homeCameraPointerDeltaX(e.clientX - drag.startX, container);
    const newPanX = clampHomeCameraPanX(drag.startPanX + panDelta, w, imgW);
    setPanX(newPanX);
  }, []);

  const onUp = useCallback((e: React.PointerEvent) => {
    e.stopPropagation();
    const drag = panStartRef.current;
    panStartRef.current = null;
    if (e.type !== "pointerup") return;
    if (!drag || drag.pid !== e.pointerId || drag.moved || !drag.toggleEffectId) return;
    const effect = effects.find(candidate => candidate.id === drag.toggleEffectId);
    if (effect) onToggleLightEffect(effect);
  }, [effects, onToggleLightEffect]);

  return (
    <ViewportScenePortal>
      <div
        ref={containerRef}
        data-testid="visit-pet-home-interior-camera"
        className="absolute inset-0"
        style={{ ...HOME_TOUCH_SURFACE_STYLE, zIndex: 60, background: "#000", overflow: "hidden" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onLostPointerCapture={onUp}
        onContextMenu={e => e.preventDefault()}
      >
      <img
        aria-hidden
        src={url}
        draggable={false}
        data-testid="visit-pet-home-interior-camera-extension"
        className="absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-md pointer-events-none" style={{ zIndex: 0 }}
      />
      <div
        aria-hidden
        data-testid="visit-pet-home-interior-extension-darkness"
        className="absolute inset-0 pointer-events-none"
        style={{ background: `rgba(0,0,0,${Math.max(0, Math.min(100, darkness)) / 100})`, zIndex: 0 }}
      />
      <img
        src={url}
        alt="Building interior"
        draggable={false}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalHeight > 0) {
            const a = img.naturalWidth / img.naturalHeight;
            aspectRef.current = a;
            setAspect(a);
          }
        }}
        style={{ position: "absolute", top: 0, left: `${panX}px`, height: "100%", width: "auto", maxWidth: "none", zIndex: 1, userSelect: "none", WebkitUserSelect: "none", pointerEvents: "none" }}
      />

      <HomeCapacityIndicator
        petCount={placedPets.length}
        petLimit={petLimit}
        decorCount={placedItems.filter(item => homeSceneItemCountsTowardDecorLimit(item.item.type)).length}
        decorLimit={decorLimit}
        style={{ zIndex: 55 }}
      />

      <HomeInteriorDarknessLayer
        darkness={darkness}
        effects={roomLightEffects}
        offEffectIds={offEffectIds}
        panX={panX}
        imgWidth={imgWidth}
        sceneHeight={containerH}
        sunlightStrength={sunlightStrength}
        zIndex={2}
      />

      <HomeInteriorEffectsLayer
        effects={effects}
        panX={panX}
        imgWidth={imgWidth}
        sceneHeight={containerH}
        offEffectIds={offEffectIds}
        onToggleEffect={onToggleLightEffect}
        sunlightStrength={sunlightStrength}
        zIndex={3}
      />

      <HomeInteriorEffectsLayer
        effects={itemLampEffects}
        panX={panX}
        imgWidth={imgWidth}
        sceneHeight={containerH}
        offEffectIds={new Set()}
        sunlightStrength={sunlightStrength}
        zIndex={24}
      />

      {imgWidth > 0 && placedItems.map((item) => {
        const displaySize = item.size;
        const itemEffectEnabled = itemEffectOverrides[item.id] ?? item.effectEnabled;
        const displayImage = getHomeItemDisplayImage(item, itemEffectEnabled);
        const imageAspect = imgWidth / Math.max(containerH, 1);
        const itemDarkness = homePointDarkness(
          darkness,
          roomLightEffects,
          offEffectIds,
          item.xPct,
          item.yPct,
          imageAspect,
          sunlightStrength,
        );
        const itemBrightness = (100 - itemDarkness) / 100;
        return (
          <div
            key={item.id}
            className="absolute"
            data-home-item-effect={item.item.homeEffect ?? undefined}
            style={{ zIndex: decorDrawDepth(item.item, 6, 3), left: panX + item.xPct * imgWidth, top: item.yPct * containerH, transform: "translate(-50%, -50%)", pointerEvents: isTapEffectHomeItem(item) ? "auto" : "none", cursor: isTapEffectHomeItem(item) ? "pointer" : "default", touchAction: "manipulation" }}
            onPointerDown={isTapEffectHomeItem(item) ? event => event.stopPropagation() : undefined}
            onClick={isTapEffectHomeItem(item) ? event => { event.stopPropagation(); onToggleItemEffect(item); } : undefined}
          >
            <img
              src={displayImage ?? ""}
              alt={item.item.name}
              draggable={false}
              style={{ width: displaySize, height: displaySize, objectFit: "contain", transform: item.flipped ? "scaleX(-1)" : undefined, filter: `brightness(${itemBrightness}) drop-shadow(0 2px 6px rgba(0,0,0,0.45))`, transition: "filter 260ms ease-out", userSelect: "none", WebkitUserSelect: "none", pointerEvents: "none" }}
            />
            {item.item.decorSwim && <DecorSwimFish scene={item.item.decorSwim} size={displaySize} flipped={item.flipped} brightness={itemBrightness} sleeping={fishSleeping} />}
          </div>
        );
      })}

      {imgWidth > 0 && placedPets.map((pet) => {
        const xPct = parsePetPct(pet.posLeft) ?? 0.5;
        const yPct = parsePetPct(pet.posTop) ?? 0.5;
        const petScale = clampPetHousePlayerScale(pet.homeScalePct ?? 100) / 100;
        const imageAspect = imgWidth / Math.max(containerH, 1);
        const petDarkness = homePointDarkness(darkness, roomLightEffects, offEffectIds, xPct, yPct, imageAspect, sunlightStrength);
        const petBrightness = (100 - petDarkness) / 100;
        const isOnFire = isHouseInteriorPointOverActiveFire(
          effects,
          offEffectIds,
          xPct,
          yPct,
          imageAspect,
        );
        const isSleeping = !isOnFire && isHouseInteriorSleepPosition(
          roomSleepEffects,
          xPct,
          yPct,
          imageAspect,
        );
        const isRewardReacting = reactingPetId === pet.inventoryId;
        return (
          <div
            key={pet.inventoryId}
            data-testid={`visit-pet-interior-${pet.inventoryId}`}
            data-sleeping={isSleeping ? "true" : undefined}
            className="absolute"
            style={{ zIndex: 7, left: panX + xPct * imgWidth, top: yPct * containerH, width: petHouseScenePetSize(PET_HOUSE_INTERIOR_PET_BASE_SIZE, containerH), height: petHouseScenePetSize(PET_HOUSE_INTERIOR_PET_BASE_SIZE, containerH), transform: "translate(-50%, -50%)", cursor: "pointer", pointerEvents: "auto" }}
            onPointerDown={e => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onPetClick(pet); }}
          >
            <div
              data-testid={`visit-pet-visible-scale-${pet.inventoryId}`}
              style={{ position: "absolute", inset: 0, transform: `scale(${petScale})`, transformOrigin: "50% 50%" }}
            >
              <div
                className={isRewardReacting ? "pet-care-squish-bounce" : undefined}
                style={{ position: "absolute", inset: 0 }}
              >
              {pet.petTemplateId ? (
                <PetAnimator
                  petTemplateId={pet.petTemplateId}
                  petInventoryId={pet.inventoryId}
                  costumeAccess="public"
                  fireReaction={isOnFire}
                  mode={isOnFire ? "sleep" : isSleeping ? "sleep" : "house"}
                  expression={isRewardReacting ? "petted" : undefined}
                  size={petHouseScenePetSize(PET_HOUSE_INTERIOR_PET_BASE_SIZE, containerH)}
                  fillContainer
                  fitVisible
                  style={{ filter: `brightness(${petBrightness}) drop-shadow(0 3px 8px rgba(0,0,0,0.5))`, transition: "filter 260ms ease-out", transform: pet.homeFlipped ? "scaleX(-1)" : undefined }}
                />
              ) : (pet.hatchedImageUrl || pet.imageUrl) ? (
                <img
                  src={pet.hatchedImageUrl ?? pet.imageUrl ?? ""}
                  alt={pet.nickname ?? pet.name}
                  draggable={false}
                className="pet-idle-squish"
                style={{ width: "100%", height: "100%", objectFit: "contain", filter: `brightness(${petBrightness})`, transition: "filter 260ms ease-out", transform: pet.homeFlipped ? "scaleX(-1)" : undefined }}
              />
              ) : null}
              {isSleeping && <PetSleepZzz />}
              {isOnFire && <PetFireReaction hideEyes={!!pet.petTemplateId} />}
              </div>
            </div>
            <PetHomeVisitRewardCue
              available={!!pet.visitRewardAvailable && pendingRewardPetId !== pet.inventoryId}
              reacting={isRewardReacting}
              amount={pet.visitRewardAmount ?? 10}
            />
          </div>
        );
      })}

      <button
        type="button"
        aria-label="Outside"
        data-testid="button-interior-exit-sparkle"
        onClick={onClose}
        onPointerDown={e => e.stopPropagation()}
        className="absolute flex items-center justify-center"
        style={{
          zIndex: 10,
          left: imgWidth > 0 ? panX + leaveButtonX * imgWidth : `${leaveButtonX * 100}%`,
          top: containerH > 0 ? leaveButtonY * containerH : `${leaveButtonY * 100}%`,
          transform: "translate(-50%, -50%)",
          width: 48,
          height: 48,
          padding: 0,
          border: 0,
          background: "transparent",
          cursor: "pointer",
          touchAction: "manipulation",
        }}
      >
        <HomeInteriorExitSparkle />
      </button>
      </div>
    </ViewportScenePortal>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────
export default function VisitPetHousePage() {
  const params = useParams<{ userId: string }>();
  const userId = params.userId;
  const qc = useQueryClient();
  const { toast } = useToast();
  const [openInterior, setOpenInterior] = useState<{ url: string; buildingId: string; leaveButtonX: number; leaveButtonY: number; interiorEffects: HouseInteriorEffect[]; interiorDarkness: number } | null>(null);
  const [selectedPet, setSelectedPet] = useState<VisitedPet | null>(null);
  const [reactingPetId, setReactingPetId] = useState<string | null>(null);
  const rewardReactionTimerRef = useRef<number | null>(null);
  // Visitor-only light state. This never calls the owner's lighting API and is
  // discarded on interior exit, refresh, or leaving the visited Home.
  const [visitorInteriorLightOff, setVisitorInteriorLightOff] = useState<Record<string, string[]>>({});
  // Placed Object toggles are visit-local only: never written to the owner's Home.
  const [visitorItemEffectOverrides, setVisitorItemEffectOverrides] = useState<Record<string, boolean>>({});

  const containerRef = useRef<HTMLDivElement>(null);
  const panStartRef = useRef<{ startX: number; startPanX: number; pid: number; moved: boolean } | null>(null);
  const [panX, setPanX] = useState(0);
  const [imgWidth, setImgWidth] = useState(0);
  const [containerH, setContainerH] = useState(0);
  const [bgAspect, setBgAspect] = useState(DEFAULT_BG_RATIO);

  const { data: petsData, isLoading, isError } = useQuery<{ username: string; pets: VisitedPet[]; capacityCleanup?: { returnedPets: number } }>({
    queryKey: ["/api/users", userId, "pets"],
    queryFn: async () => {
      const res = await fetch(`/api/users/${userId}/pets`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load pets");
      return res.json();
    },
    enabled: !!userId,
    staleTime: 0,
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
  });

  const { data: activeBundle } = useQuery<ActiveBundle | null>({
    queryKey: ["/api/users", userId, "active-house-bundle"],
    queryFn: async () => {
      const res = await fetch(`/api/users/${userId}/active-house-bundle`, { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!userId,
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });

  // Visitors see the same read-only garden soil layout as the Home owner.
  const { data: homeBundleGardenPlots = [] } = useQuery<HomeBundleGardenPlot[]>({
    queryKey: ["/api/house-bundles", activeBundle?.id, "garden-plots"],
    enabled: !!activeBundle?.id,
    queryFn: async () => {
      const res = await fetch(`/api/house-bundles/${activeBundle!.id}/garden-plots`, { credentials: "include" });
      if (!res.ok) throw new Error("Could not load Home Garden Plots");
      return res.json();
    },
    staleTime: 30_000,
  });

  const outdoorLighting = useHomeOutdoorLighting(activeBundle?.playerLighting?.outdoorMode ?? "auto");
  const fishSleeping = outdoorLighting.mode === "night" || (outdoorLighting.mode === "auto" && outdoorLighting.animalsSleeping);

  const toggleVisitorItemEffect = useCallback((item: PlacedDecorItem) => {
    if (!isTapEffectHomeItem(item)) return;
    setVisitorItemEffectOverrides(current => ({
      ...current,
      [item.id]: !(current[item.id] ?? item.effectEnabled === true),
    }));
  }, []);

  const toggleVisitorInteriorLight = useCallback((buildingId: string, effect: HouseInteriorEffect) => {
    if (effect.type === "warm_glow") return;
    setVisitorInteriorLightOff(current => {
      const base = current[buildingId]
        ?? activeBundle?.playerLighting?.offInteriorEffectIds?.[buildingId]
        ?? [];
      const next = new Set(base);
      if (next.has(effect.id)) next.delete(effect.id);
      else next.add(effect.id);
      return { ...current, [buildingId]: Array.from(next) };
    });
  }, [activeBundle?.playerLighting?.offInteriorEffectIds]);

  const closeVisitedInterior = useCallback(() => {
    const buildingId = openInterior?.buildingId;
    setOpenInterior(null);
    if (!buildingId) return;
    setVisitorInteriorLightOff(current => {
      if (!(buildingId in current)) return current;
      const next = { ...current };
      delete next[buildingId];
      return next;
    });
  }, [openInterior?.buildingId]);

  const { data: outdoorDecor = [] } = useQuery<PlacedDecorItem[]>({
    queryKey: ["/api/users", userId, "pet-house/decor/placed", "outside"],
    queryFn: async () => {
      const res = await fetch(`/api/users/${userId}/pet-house/decor/placed?location=outside`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!userId,
    staleTime: 15000,
  });

  const { data: interiorDecor = [] } = useQuery<PlacedDecorItem[]>({
    queryKey: ["/api/users", userId, "pet-house/decor/placed", openInterior?.buildingId ?? ""],
    queryFn: async () => {
      if (!openInterior) return [];
      const res = await fetch(`/api/users/${userId}/pet-house/decor/placed?location=${encodeURIComponent(openInterior.buildingId)}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!openInterior && !!userId,
    staleTime: 15000,
  });

  const pets = petsData?.pets ?? [];

  const outdoorLampEffects = useMemo(
    () => buildHomeLampItemEffects(
      outdoorDecor,
      containerH,
      item => visitorItemEffectOverrides[item.id] ?? item.effectEnabled === true,
      imgWidth,
    ),
    [outdoorDecor, containerH, visitorItemEffectOverrides, imgWidth],
  );
  const outdoorSleepDecorEffects = useMemo(
    () => buildHomeSleepDecorEffects(outdoorDecor, containerH, imgWidth),
    [outdoorDecor, containerH, imgWidth],
  );
  const outdoorLampIlluminationEffects = useMemo(
    () => broadenHomeAttachedLampIllumination(outdoorLampEffects),
    [outdoorLampEffects],
  );
  const bundleOutdoorIlluminationEffects = useMemo(
    () => broadenHomeBundleLampIllumination(activeBundle?.exteriorEffects ?? []),
    [activeBundle?.exteriorEffects],
  );
  const outdoorLightEffects = useMemo(
    () => [...bundleOutdoorIlluminationEffects, ...outdoorLampIlluminationEffects],
    [bundleOutdoorIlluminationEffects, outdoorLampIlluminationEffects],
  );

  const { data: me } = useQuery<{ id: string; coins: number } | null>({
    queryKey: ["/api/auth/me"],
  });

  useEffect(() => () => {
    if (rewardReactionTimerRef.current != null) window.clearTimeout(rewardReactionTimerRef.current);
  }, []);

  const visitRewardMutation = useMutation({
    mutationFn: async (pet: VisitedPet) => {
      const res = await apiRequest("POST", `/api/users/${userId}/pets/${pet.inventoryId}/visit-reward`, {});
      return await res.json() as { inventoryId: string; rewarded: boolean; amount: number; coins: number };
    },
    onSuccess: (data, pet) => {
      qc.setQueryData<{ username: string; pets: VisitedPet[] }>(
        ["/api/users", userId, "pets"],
        current => current ? {
          ...current,
          pets: current.pets.map(entry => entry.inventoryId === pet.inventoryId
            ? { ...entry, visitRewardAvailable: false }
            : entry),
        } : current,
      );
      qc.setQueryData(["/api/auth/me"], (current: any) =>
        current ? { ...current, coins: data.coins } : current,
      );
      void qc.invalidateQueries({ queryKey: ["/api/auth/me"] });

      if (data.rewarded) {
        if (rewardReactionTimerRef.current != null) window.clearTimeout(rewardReactionTimerRef.current);
        setReactingPetId(pet.inventoryId);
        rewardReactionTimerRef.current = window.setTimeout(() => {
          setReactingPetId(current => current === pet.inventoryId ? null : current);
          rewardReactionTimerRef.current = null;
        }, 2100);
      }
    },
    onError: (error: any) => {
      toast({
        title: "Couldn’t collect pet coins",
        description: error?.message || "Try again in a moment.",
        variant: "destructive",
      });
    },
  });

  const pendingRewardPetId = visitRewardMutation.isPending
    ? visitRewardMutation.variables?.inventoryId ?? null
    : null;

  const handleVisitedPetClick = useCallback((pet: VisitedPet) => {
    if (pet.visitRewardAvailable) {
      if (!visitRewardMutation.isPending) visitRewardMutation.mutate(pet);
      return;
    }
    setSelectedPet(pet);
  }, [visitRewardMutation.isPending, visitRewardMutation.mutate]);

  const [showGiftModal, setShowGiftModal] = useState(false);
  const outdoorPetLimit = getHouseOutdoorPetLimit(activeBundle);
  const outdoorDecorLimit = getHouseOutdoorDecorLimit(activeBundle);
  const outdoorPets = pets
    .filter(p => p.posLeft !== null && (p.location === "outside" || p.location === null))
    .slice(0, outdoorPetLimit);
  const currentInteriorBuilding = openInterior
    ? activeBundle?.buildings.find(building => building.id === openInterior.buildingId)
    : null;
  const interiorPetLimit = getHouseBuildingPetLimit(currentInteriorBuilding);
  const interiorDecorLimit = getHouseBuildingDecorLimit(currentInteriorBuilding);
  const interiorPets = openInterior
    ? pets
        .filter(p => p.location === openInterior.buildingId && p.posLeft !== null)
        .slice(0, interiorPetLimit)
    : [];
  const outdoorDecorCount = outdoorDecor.filter(item => homeSceneItemCountsTowardDecorLimit(item.item.type)).length;

  const bgUrl = activeBundle?.bgImageUrl ?? null;
  useStageSurroundings({
    imageUrl: openInterior?.url ?? bgUrl,
    backgroundPosition: "center center",
    overlayAlpha: openInterior ? 0.38 : 0.22,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const recalc = () => {
      try {
        const w = container.offsetWidth;
        const h = container.offsetHeight;
        const imgW = h * bgAspect;
        setContainerH(h);
        setImgWidth(imgW);
        setPanX(centeredHomeCameraPanX(w, imgW));
      } catch {}
    };
    return observeHomeViewport(container, recalc, "artwork-scene");
  }, [bgAspect, openInterior, showGiftModal, selectedPet]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    panStartRef.current = { startX: e.clientX, startPanX: panX, pid: e.pointerId, moved: false };
  }, [panX]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    const drag = panStartRef.current;
    if (!drag || drag.pid !== e.pointerId) return;
    const container = containerRef.current;
    if (!container) return;
    const w = container.offsetWidth;
    const imgW = container.offsetHeight * bgAspect;
    if (Math.abs(e.clientX - drag.startX) > 4) drag.moved = true;
    const panDelta = homeCameraPointerDeltaX(e.clientX - drag.startX, container);
    setPanX(clampHomeCameraPanX(drag.startPanX + panDelta, w, imgW));
  }, [bgAspect]);

  const handlePointerUp = useCallback(() => { panStartRef.current = null; }, []);

  const visitorOutdoorCameraBlocked = Boolean(
    openInterior
    || showGiftModal
    || selectedPet
  );

  return (
    <div
      className="relative w-full h-screen-frame"
      style={{ maxWidth: "768px", margin: "0 auto", overflow: "hidden" }}
    >
      <ViewportScenePortal enabled={!visitorOutdoorCameraBlocked}>
        <div
          ref={containerRef}
          data-testid="visit-pet-home-stage"
          className="absolute inset-0 overflow-hidden"
          style={{ ...HOME_TOUCH_SURFACE_STYLE, cursor: "grab" }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onLostPointerCapture={handlePointerUp}
          onContextMenu={e => e.preventDefault()}
        >
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {bgUrl && !openInterior && (
          <img
            src={bgUrl}
            alt=""
            aria-hidden="true"
            data-testid="visit-pet-home-outdoor-camera-extension"
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-md pointer-events-none"
            style={{ zIndex: 0 }}
            draggable={false}
          />
        )}
        {!openInterior && (
          <div
            data-testid="visit-pet-home-camera-extension-darkness"
            className="absolute inset-0"
            style={{
              background: `rgba(0,0,0,${outdoorLighting.darkness / 100})`,
              pointerEvents: "none",
              zIndex: 0,
            }}
          />
        )}
        {bgUrl && !openInterior ? (
          <img
            src={bgUrl}
            alt=""
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalHeight > 0) setBgAspect(img.naturalWidth / img.naturalHeight);
            }}
            style={{ position: "absolute", top: 0, left: `${panX}px`, height: "100%", width: "auto", maxWidth: "none", zIndex: 1, userSelect: "none", WebkitUserSelect: "none", pointerEvents: "none" }}
          />
        ) : !bgUrl ? (
          <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, #0a1a0a 0%, #0d2210 60%, #081408 100%)" }} />
        ) : null}
        <div className="absolute inset-0" style={{ zIndex: 1, background: "linear-gradient(180deg, rgba(0,0,0,0.18) 0%, transparent 18%, transparent 72%, rgba(0,0,0,0.45) 100%)" }} />
      </div>

      {!openInterior && activeBundle?.id && <HomeBundleTerrainLayer key={activeBundle.id} bundleId={activeBundle.id} panX={panX} imgWidth={imgWidth} sceneHeight={containerH} nightStrength={outdoorLighting.nightStrength} />}
      {!openInterior && activeBundle?.id && imgWidth>0 && <div className="absolute pointer-events-none" style={{left:panX,top:0,width:imgWidth,height:containerH,zIndex:2}}><SceneRoamArtwork scope="home-bundle" sceneId={activeBundle.id}/></div>}
      {/* Read-only bundle-authored soil, below buildings and decor for visitors. */}
      {!openInterior && imgWidth > 0 && homeBundleGardenPlots.length > 0 && (
        <div data-testid="visitor-home-garden-plot-layer"
          className="pointer-events-none absolute inset-0" style={{ zIndex: 3 }}>
          {homeBundleGardenPlots.map(plot => (
            <div key={plot.id} data-testid={`visitor-home-garden-plot-${plot.id}`}
              className="pointer-events-none absolute"
              style={{
                left: panX + plot.xPct * imgWidth, top: plot.yPct * containerH,
                width: plot.size, height: plot.size / 2,
                transform: "translate(-50%, -50%)",
              }}>
              <PetParkTerrainDetail type="garden_plot" />
            </div>
          ))}
        </div>
      )}

      {/* Buildings layer */}
      {!openInterior && imgWidth > 0 && activeBundle?.buildings && activeBundle.buildings.length > 0 && (
        <div className="absolute" style={{ zIndex: 4, top: 0, left: `${panX}px`, width: imgWidth, height: "100%", pointerEvents: "none" }}>
          {activeBundle.buildings.map((b) => {
            const hasInterior = !!b.interiorImageUrl;
            const isMailbox = b.buildingType === "mailbox" || (!b.buildingType && (b.name ?? "").toLowerCase().includes("mailbox"));
            const isClickable = hasInterior || isMailbox;
            const displayW = Math.round((b.width ?? 120) * (containerH || BUILDING_REF_H) / BUILDING_REF_H);
            return (
              <div
                key={b.id}
                data-testid={isMailbox ? `building-mailbox-${b.id}` : `building-${b.id}`}
                className="absolute flex flex-col items-center"
                style={{ left: `${b.posX}%`, top: `${b.posY}%`, transform: "translate(-50%, -100%)", minWidth: displayW, pointerEvents: isClickable ? "auto" : "none", cursor: isClickable ? "pointer" : "default" }}
                onPointerDown={e => { if (isClickable) e.stopPropagation(); }}
                onClick={() => {
                  if (isMailbox) { setShowGiftModal(true); return; }
                  if (hasInterior) {
                    setVisitorInteriorLightOff(current => {
                      if (!(b.id in current)) return current;
                      const next = { ...current };
                      delete next[b.id];
                      return next;
                    });
                    setOpenInterior({ url: b.interiorImageUrl!, buildingId: b.id, leaveButtonX: b.leaveButtonX ?? 0.92, leaveButtonY: b.leaveButtonY ?? 0.06, interiorEffects: b.interiorEffects ?? [], interiorDarkness: b.interiorDarkness ?? 0 });
                  }
                }}
              >
                <img
                  src={b.imageUrl} alt={b.name} draggable={false}
                  style={{
                    width: displayW, height: displayW, objectFit: "contain",
                    filter: "drop-shadow(0 0 10px rgba(255,210,80,0.3)) drop-shadow(0 3px 6px rgba(0,0,0,0.55))",
                    transform: b.flippedX ? "scaleX(-1)" : undefined,
                    flexShrink: 0,
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Outdoor pets — tappable */}
      {!openInterior && imgWidth > 0 && outdoorPets.map((pet, i) => {
        const cfg = randomGroundConfig(i);
        const xPct = parsePetPct(pet.posLeft) ?? cfg.centerX / 100;
        const yPct = parsePetPct(pet.posTop) ?? cfg.centerY / 100;
        const petScale = clampPetHousePlayerScale(pet.homeScalePct ?? 100) / 100;
        const isRewardReacting = reactingPetId === pet.inventoryId;
        const isSleeping = isHouseInteriorSleepPosition(
          outdoorSleepDecorEffects,
          xPct,
          yPct,
          imgWidth / Math.max(containerH, 1),
        );
        return (
          <div
            key={pet.inventoryId}
            data-testid={`visit-pet-outdoor-${pet.inventoryId}`}
            className="absolute"
            style={{ zIndex: 5, left: panX + xPct * imgWidth, top: yPct * containerH, width: petHouseScenePetSize(cfg.size, containerH), height: petHouseScenePetSize(cfg.size, containerH), transform: "translate(-50%, -50%)", cursor: "pointer", pointerEvents: "auto" }}
            onPointerDown={e => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); handleVisitedPetClick(pet); }}
          >
            <div
              data-testid={`visit-pet-visible-scale-${pet.inventoryId}`}
              style={{ position: "absolute", inset: 0, transform: `scale(${petScale})`, transformOrigin: "50% 50%" }}
            >
              <div
                className={isRewardReacting ? "pet-care-squish-bounce" : undefined}
                style={{ position: "absolute", inset: 0 }}
              >
              {pet.petTemplateId ? (
                <PetAnimator
                  petTemplateId={pet.petTemplateId}
                  petInventoryId={pet.inventoryId}
                  costumeAccess="public"
                  mode={isSleeping ? "sleep" : "static"}
                  expression={isRewardReacting ? "petted" : undefined}
                  size={petHouseScenePetSize(cfg.size, containerH)}
                  fillContainer
                  fitVisible
                  className="pet-idle-squish"
                  style={{ filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.5))", transform: pet.homeFlipped ? "scaleX(-1)" : undefined }}
                />
              ) : (pet.hatchedImageUrl || pet.imageUrl) ? (
                <img
                  src={pet.hatchedImageUrl ?? pet.imageUrl ?? ""}
                  alt={pet.nickname ?? pet.name}
                  draggable={false}
                  className="pet-idle-squish"
                  style={{ width: "100%", height: "100%", objectFit: "contain", filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.5))", transform: pet.homeFlipped ? "scaleX(-1)" : undefined }}
                />
              ) : null}
              {isSleeping && <PetSleepZzz />}
              </div>
            </div>
            <PetHomeVisitRewardCue
              available={!!pet.visitRewardAvailable && pendingRewardPetId !== pet.inventoryId}
              reacting={isRewardReacting}
              amount={pet.visitRewardAmount ?? 10}
            />
          </div>
        );
      })}

      {/* Outdoor decor */}
      {!openInterior && imgWidth > 0 && outdoorDecor.map((item) => {
        const displaySize = item.size;
        const itemEffectEnabled = visitorItemEffectOverrides[item.id] ?? item.effectEnabled;
        const displayImage = getHomeItemDisplayImage(item, itemEffectEnabled);
        return (
          <div
            key={item.id}
            className="absolute"
            data-home-item-effect={item.item.homeEffect ?? undefined}
            style={{ zIndex: decorDrawDepth(item.item, 6, 2), left: panX + item.xPct * imgWidth, top: item.yPct * containerH, transform: "translate(-50%, -50%)", pointerEvents: isTapEffectHomeItem(item) ? "auto" : "none", cursor: isTapEffectHomeItem(item) ? "pointer" : "default", touchAction: "manipulation" }}
            onPointerDown={isTapEffectHomeItem(item) ? event => event.stopPropagation() : undefined}
            onClick={isTapEffectHomeItem(item) ? event => { event.stopPropagation(); toggleVisitorItemEffect(item); } : undefined}
          >
            <img
              src={displayImage ?? ""}
              alt={item.item.name}
              draggable={false}
              style={{ width: displaySize, height: displaySize, objectFit: "contain", transform: item.flipped ? "scaleX(-1)" : undefined, filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.45))", userSelect: "none", WebkitUserSelect: "none", pointerEvents: "none" }}
            />
            {item.item.decorSwim && <DecorSwimFish scene={item.item.decorSwim} size={displaySize} flipped={item.flipped} sleeping={fishSleeping} />}
            <div className="pointer-events-none absolute inset-0" style={{width:displaySize,height:displaySize}}><SceneRoamArtwork scope="decor-home" sceneId={item.item.id}/></div>
          </div>
        );
      })}

      {!openInterior && (
        <>
          <HomeOutdoorAtmosphereLayer
            darkness={outdoorLighting.darkness}
            nightStrength={outdoorLighting.nightStrength}
            effects={outdoorLightEffects}
            panX={panX}
            imgWidth={imgWidth}
            sceneHeight={containerH}
            transitionMs={outdoorLighting.transitionMs}
            zIndex={20}
          />
          <HomeInteriorEffectsLayer
            effects={activeBundle?.exteriorEffects ?? []}
            panX={panX}
            imgWidth={imgWidth}
            sceneHeight={containerH}
            sunlightStrength={outdoorLighting.daylightStrength}
            zIndex={21}
          />
          <HomeInteriorEffectsLayer
            effects={outdoorLampEffects}
            panX={panX}
            imgWidth={imgWidth}
            sceneHeight={containerH}
            zIndex={24}
          />
        </>
      )}

      {!openInterior && (
        <HomeCapacityIndicator
          petCount={outdoorPets.length}
          petLimit={outdoorPetLimit}
          decorCount={outdoorDecorCount}
          decorLimit={outdoorDecorLimit}
        />
      )}

        </div>
      </ViewportScenePortal>

      {/* Persistent visit HUD stays above the expanded Home camera on every phone size. */}
      <ViewportHudPortal>
      <div
        data-testid="visit-pet-home-hud"
        className="absolute z-30 left-0 right-0 flex items-center justify-between px-3"
        style={{ paddingTop: "max(12px, env(safe-area-inset-top, 12px))", paddingBottom: 8, background: "linear-gradient(180deg, rgba(8,14,5,0.82) 0%, rgba(8,14,5,0.45) 80%, transparent 100%)", pointerEvents: "none" }}
      >
        <button
          data-testid="button-back-visit"
          onClick={() => window.history.back()}
          className="w-9 h-9 flex items-center justify-center rounded-xl flex-shrink-0 transition-transform active:scale-90"
          style={{ background: "rgba(4,10,6,0.88)", border: "1.5px solid rgba(127,255,212,0.35)", boxShadow: "0 2px 12px rgba(0,0,0,0.7)", color: "#7fffd4", cursor: "pointer", pointerEvents: "auto" }}
        >
          <X size={16} />
        </button>
        {petsData && (
          <p className="font-fantasy text-xs tracking-widest absolute left-0 right-0 text-center pointer-events-none" style={{ color: "rgba(240,192,64,0.85)", textShadow: "0 0 12px rgba(240,192,64,0.4)" }} data-testid="text-visit-house-owner">
            {petsData.username}'s Pet House
          </p>
        )}
        <div className="w-9 h-9 flex-shrink-0" aria-hidden="true" />
      </div>
      </ViewportHudPortal>

      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
          <p className="font-fantasy text-[#8b6a3e] text-xs animate-pulse tracking-widest">Opening the door...</p>
        </div>
      )}
      {isError && (
        <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
          <p className="font-fantasy text-[#ff6666] text-xs tracking-widest">Could not enter pet house</p>
        </div>
      )}
      {!isLoading && !isError && petsData && outdoorPets.length === 0 && (
        <div className="absolute inset-0 flex items-end justify-center pointer-events-none" style={{ paddingBottom: "15%" }}>
          <p className="font-fantasy text-[9px] tracking-wider text-center px-6 z-10" style={{ color: "rgba(200,170,100,0.55)" }}>
            {petsData.username} hasn't moved any pets outside yet!
          </p>
        </div>
      )}

      {showGiftModal && userId && petsData && (
        <SendGiftModal
          friendId={userId}
          friendUsername={petsData.username}
          senderCoins={me?.coins ?? 0}
          onClose={() => setShowGiftModal(false)}
        />
      )}

      {openInterior && (
        <ErrorBoundary fallback={
          <div className="fixed inset-0 flex flex-col items-center justify-center gap-4" style={{ zIndex: 60, background: "#07090f", maxWidth: "768px", margin: "0 auto", left: 0, right: 0 }}>
            <div style={{ fontFamily: "Lora, serif", fontSize: 13, color: "#ffd700", letterSpacing: "0.1em" }}>Something went wrong</div>
            <button onClick={closeVisitedInterior} style={{ fontFamily: "Lora, serif", fontSize: 11, letterSpacing: "0.15em", color: "#ffd700", background: "rgba(30,18,4,0.9)", border: "1px solid rgba(255,215,0,0.45)", borderRadius: 9999, padding: "8px 20px", cursor: "pointer" }}>Outside</button>
          </div>
        }>
          <InteriorViewerVisit
            fishSleeping={fishSleeping}
            url={openInterior.url}
            placedItems={interiorDecor}
            placedPets={interiorPets}
            effects={openInterior.interiorEffects}
            darkness={openInterior.interiorDarkness}
            sunlightStrength={outdoorLighting.daylightStrength}
            offEffectIds={new Set(
              visitorInteriorLightOff[openInterior.buildingId]
                ?? activeBundle?.playerLighting?.offInteriorEffectIds?.[openInterior.buildingId]
                ?? [],
            )}
            itemEffectOverrides={visitorItemEffectOverrides}
            onToggleLightEffect={(effect) => toggleVisitorInteriorLight(openInterior.buildingId, effect)}
            onToggleItemEffect={toggleVisitorItemEffect}
            petLimit={interiorPetLimit}
            decorLimit={interiorDecorLimit}
            leaveButtonX={openInterior.leaveButtonX}
            leaveButtonY={openInterior.leaveButtonY}
            onClose={closeVisitedInterior}
            onPetClick={handleVisitedPetClick}
            reactingPetId={reactingPetId}
            pendingRewardPetId={pendingRewardPetId}
          />
        </ErrorBoundary>
      )}

      {selectedPet && (
        <PetStatPopup pet={selectedPet} onClose={() => setSelectedPet(null)} />
      )}
    </div>
  );
}
