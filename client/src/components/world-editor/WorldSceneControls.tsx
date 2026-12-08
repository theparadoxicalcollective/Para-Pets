import { hasRetainedLegacyWorld } from "@shared/worlds/worldAccess";
import { buildingMiniGameActivity } from "@shared/worlds/worldSceneActions";
import { parseAttractionSceneId } from "@shared/worlds/worldAttractions";
import { DEFAULT_WORLD_DOOR_SIZE, MIN_WORLD_DOOR_SIZE, worldDoorTarget, isRoomDoor, roomDoorImage } from "@shared/worlds/worldDoors";
import { WorldHatcheryNpcRoomTools } from "./WorldHatcheryNpcControls";
import { WorldBuildingTypes, WorldCostumeShopRoomTools } from "./WorldCostumeShopControls";
import AdminLiveItemPicker from "@/components/AdminLiveItemPicker";
import type { SceneShopCatalogItem } from "@shared/sceneShopCatalog";
import type { WorldQuestOption } from "@shared/worlds/worldQuestItems";
import { SavedDecorSwimEditor } from "@/components/DecorSwimEditor";
import SceneRoamEditor from "@/components/SceneRoamEditor";
import { SceneMiniPetPicker, SceneIdleAnimationSelector } from "@/components/SceneCharacterControls";
import { sceneIdleAnimation, type SceneMiniPet, type MiniPetAnimation } from "@shared/miniPet";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { readWorldArtwork } from "@/lib/worldArtworkUpload";
import { ChevronDown, ChevronUp, RotateCcw, RotateCw } from "lucide-react";
import { WORLD_ARTWORK_ACCEPT, canRotateWorldSceneKind, stepWorldSceneRotation } from "@shared/worlds/worldSceneContent";
import { HOME_OUTDOOR_EFFECT_OPTIONS } from "@/components/HomeInteriorEffect";
import { PARK_WATER_EFFECT_OPTIONS, PARK_FIREFLIES_OPTION, DEFAULT_PARK_LIGHT_COLOR } from "@shared/petParkEffects";
import WorldDecorEffectEditor from "./WorldDecorEffectEditor";
import WorldBuildingDoorEditor from "./WorldBuildingDoorEditor";
import WorldBuildingTypeCheckbox from "./WorldBuildingTypeCheckbox";
import DecorSurfaceSelector from "@/components/DecorSurfaceSelector";
import { decorRole, decorRoleUpdate, type WorldDecorRole } from "@shared/decorSurface";
import { WorldBankRoomTools } from "./WorldBankAdminControls";
import WorldSceneCreateForm from "./WorldSceneCreateForm";
import "./WorldSceneControls.css";
import { useWorldLegacyPages } from "./WorldLegacyPagePicker";
import { useWorldNpcCatalog, type WorldNpcCatalogEntry } from "./WorldNpcCatalog";
import type {
  WorldSceneContent, WorldSceneInteriorItem, WorldScenePlacement,
} from "@shared/worlds/worldSceneContent";
import type { ParkEffectType } from "@shared/petParkEffects";
import type { WorldEnemyCatalogEntry } from "@shared/worlds/worldEnemyPlacements";

type Panel = "library" | "effects" | "selected" | "interior" | "npc" | "miniPet" | "enemy" | "questItem";
const EFFECT_CHOICES: Array<{
  type: ParkEffectType; label: string; description: string; size: number; group: "outdoor" | "water";
}> = [
  ...HOME_OUTDOOR_EFFECT_OPTIONS.map(o => ({
    type: o.type, label: o.type === "sleep" ? "Sleeping Spot" : o.label, description: o.type === "sleep" ? "Place a Mini Pet on this spot to make it sleep." : o.description,
    size: Math.max(60, o.defaultSize * 6), group: "outdoor" as const,
  })),
  { ...PARK_FIREFLIES_OPTION, size: PARK_FIREFLIES_OPTION.defaultSize, group: "outdoor" as const },
  ...PARK_WATER_EFFECT_OPTIONS.map(o => ({
    type: o.type, label: o.label, description: o.description,
    size: o.defaultSize, group: "water" as const,
  })),
];

type Props = {
  worldId: string; scene: WorldSceneContent;
  worldSize: { width: number; height: number };
  selected: WorldScenePlacement | null;
  selectedInterior: WorldSceneInteriorItem | null;
  activeBuilding: WorldScenePlacement | null;
  shopItemEditing?: boolean;
  roomToolsHidden?: boolean;
  placementPoint: { xPct: number; yPct: number };
  interiorDarkness: number;
  interiorPreviewClock: "live" | "day" | "night";
  onInteriorPreviewClockChange: (value: "live" | "day" | "night") => void;
  darknessSaving: boolean;
  onInteriorDarknessChange: (value: number) => void;
  onInteriorDarknessCommit: () => void;
  onChanged: () => void;
  onSelect: (id: string | null) => void;
  onSelectInterior: (id: string | null) => void;
  onEnter: (id: string) => void;
  selectedPageAvailable?: boolean;
  onPaint: () => void;
  onRoam: (mode:"bird"|"insect"|"area")=>void;
  onFish: () => void;
  onRoomButtons: () => void;
  hatcheryRoom?: boolean;
  onMoveBanker: () => void;
  onMoveShopOwner: () => void;
};

export default function WorldSceneControls(props: Props) {
  const { toast } = useToast();
  const [panel, setPanel] = useState<Panel>("library");
  const [busy, setBusy] = useState(false);
  const [pendingQuestItem,setPendingQuestItem]=useState<string|null>(null);
  const [pendingDecorRole, setPendingDecorRole] = useState<{ id: string; role: WorldDecorRole } | null>(null);
  const [buildingNameDraft, setBuildingNameDraft] = useState("");
  const [decorNameDraft, setDecorNameDraft] = useState("");
  const [lampLightColor, setColoredLightColor] = useState(DEFAULT_PARK_LIGHT_COLOR);
  const [expanded, setExpanded] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(true);
  const creatorScrollRef = useRef<HTMLDivElement>(null);
  // The existing device stage already tracks the visual viewport when the
  // keyboard opens. Keep a focused name field in the sheet's own scroll area,
  // including when the stage shrinks or Safari pans its visual viewport.
  useEffect(() => {
    const scroller = creatorScrollRef.current;
    if (!expanded || !scroller) return;
    let frame = 0;
    const revealFocusedName = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const input = document.activeElement;
        if (!(input instanceof HTMLInputElement) ||
            !input.hasAttribute("data-world-name-input") || !scroller.contains(input)) return;
        const visible = scroller.getBoundingClientRect();
        const group = input.closest("[data-world-name-field]")?.getBoundingClientRect();
        const bounds = group && group.height <= visible.height - 24 ? group : input.getBoundingClientRect();
        if (bounds.top < visible.top + 12) scroller.scrollTop += bounds.top - visible.top - 12;
        else if (bounds.bottom > visible.bottom - 12) scroller.scrollTop += bounds.bottom - visible.bottom + 12;
      });
    };
    const observer = new ResizeObserver(revealFocusedName);
    observer.observe(scroller);
    scroller.addEventListener("focusin", revealFocusedName);
    return () => {
      observer.disconnect();
      scroller.removeEventListener("focusin", revealFocusedName);
      cancelAnimationFrame(frame);
    };
  }, [expanded, panel]);
  const [assetKindFilter, setAssetKindFilter] = useState<"decor" | "building" | null>(null);
  const root = `/api/admin/world-editor/${props.worldId}`;
  const npcCatalog = useWorldNpcCatalog(!props.activeBuilding);
  const enemyCatalog = useQuery<WorldEnemyCatalogEntry[]>({
    queryKey: ["/api/admin/enemies"],
    enabled: expanded && panel === "enemy" && !props.activeBuilding,
  });
  const [enemySearch, setEnemySearch] = useState("");

  useEffect(() => {
    setPanel("library");
    setExpanded(false);
    setAssetKindFilter(null);
  }, [props.worldId]);
  useEffect(() => {
    setPanel(props.activeBuilding ? "interior" : "library");
  }, [props.activeBuilding?.id]);

  const selectedRoomDoor = isRoomDoor(props.selectedInterior);
  const selectedRoomImage = roomDoorImage(props.selectedInterior);
  const selectedEntrance = selectedRoomDoor;
  const currentAsset = props.scene.assets.find(asset => asset.id === props.selected?.assetId);
  const interiorAsset = props.scene.assets.find(asset => asset.id === props.activeBuilding?.assetId);
  useEffect(() => { setBuildingNameDraft(currentAsset?.name ?? ""); }, [currentAsset?.id, currentAsset?.name]);
  const mutate = async (method: "POST" | "PATCH" | "DELETE", route: string, data?: unknown) => {
    if (busy) return null;
    setBusy(true);
    try {
      const response = await apiRequest(method, root + route, data);
      const result = await response.json();
      props.onChanged();
      return result;
    } catch (error) {
      toast({ title: "World edit could not be saved", description: String(error), variant: "destructive" });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const add = async (kind: "decor" | "building" | "effect", assetId: string | null, effectType: string | null, size: number) => {
    const result = await mutate("POST", "/placements", {
      kind, assetId, effectType, effectColor: (effectType === "colored_light" || effectType === "lamp_light") ? lampLightColor : null,
      xPct: props.placementPoint.xPct, yPct: props.placementPoint.yPct,
      size, flipped: false, layer: 0, decorEffects: [], isWaterSource: false, decorSurface: "barrier", isShop: false, shopItemIds: [],
    }) as WorldScenePlacement | null;
    if (result) { props.onSelect(result.id); setPanel("selected"); setExpanded(false); }
  };
  const addNpc = async (npc: WorldNpcCatalogEntry) => {
    const result = await mutate("POST", "/placements", {
      kind: "npc", npcId: npc.id, assetId: null, effectType: null, idleAnimation: "breath",
      xPct: props.placementPoint.xPct, yPct: props.placementPoint.yPct,
      size: 130, flipped: false, layer: 0, decorEffects: [],
      isWaterSource: false, decorSurface: "barrier", isShop: false, shopItemIds: [],
    }) as WorldScenePlacement | null;
    if (result) { props.onSelect(result.id); setPanel("selected"); setExpanded(false); }
  };
  const addMiniPet = async (pet: SceneMiniPet) => {
    if (props.activeBuilding) {
      return addInside("mini_pet", pet.shopItemId, null, 88);
    }
    const result = await mutate("POST", "/placements", {
      kind: "mini_pet", miniPetId: pet.shopItemId, idleAnimation: sceneIdleAnimation(pet.animationStyle),
      xPct: props.placementPoint.xPct, yPct: props.placementPoint.yPct,
      size: 88, flipped: false, layer: 0,
    }) as WorldScenePlacement | null;
    if (result) { props.onSelect(result.id); setPanel("selected"); setExpanded(false); }
  };
  const addEnemy = async (enemy: WorldEnemyCatalogEntry) => {
    const result = await mutate("POST", "/enemy-placements", {
      enemyId: enemy.id, xPct: props.placementPoint.xPct, yPct: props.placementPoint.yPct,
      size: 130, flipped: false,
    }) as {id: string} | null;
    if (result) { props.onSelect(result.id); setPanel("selected"); setExpanded(false); }
  };
  const addQuestItem = async (item: SceneShopCatalogItem) => {
    const result = await mutate("POST", "/quest-items", { itemId:item.id, source:item.source??"shop",
      xPct:props.placementPoint.xPct, yPct:props.placementPoint.yPct, size:85, flipped:false }) as {id:string}|null;
    if (result) { props.onSelect(result.id); setPanel("selected"); setExpanded(false); }
  };
  const questOptions = useQuery<WorldQuestOption[]>({
    queryKey:[root,"quest-items","quests"], enabled:expanded && props.selected?.kind==="quest_item",
    queryFn:async()=> (await apiRequest("GET",root+"/quest-items/quests")).json(),
  });
  const selectedRoute = props.selected?.kind === "enemy" ? "enemy-placements" : props.selected?.kind === "quest_item" ? "quest-items" : "placements";
  const addInside = async (kind: WorldSceneInteriorItem["kind"], assetId: string | null, effectType: string | null, size: number) => {
    if (!props.activeBuilding) return;
    const result = await mutate("POST", "/interior-items", {
      buildingId: props.activeBuilding.id, kind, assetId, effectType,
      effectColor: (effectType === "colored_light" || effectType === "lamp_light") ? lampLightColor : null,
      xPct: props.placementPoint.xPct, yPct: props.placementPoint.yPct, size, flipped: false,
    }) as WorldSceneInteriorItem | null;
    if (result) { props.onSelectInterior(result.id); setPanel("selected"); setExpanded(false); }
  };
  const addRoom = async () => {
    if (!props.activeBuilding) return;
    const result = await mutate("POST", "/interior-items", {
      kind: "effect", assetId: null, roomDoor: true, buildingId: props.activeBuilding.id,
      xPct: props.placementPoint.xPct, yPct: props.placementPoint.yPct, size: DEFAULT_WORLD_DOOR_SIZE, flipped: false,
    }) as WorldSceneInteriorItem | null;
    if (result) { props.onSelectInterior(result.id); setPanel("selected"); setExpanded(false); }
  };
  const patchSelected = async (values: Record<string, unknown>) => {
    if (!props.selected) return null;
    return mutate("PATCH", `/${selectedRoute}/${props.selected.id}`, values);
  };
  const changeDecorRole = async (role: WorldDecorRole) => {
    const selectedId = props.selected?.id;
    if (!selectedId) return;
    // React Query revalidates after the PATCH; keep the checked radio stable
    // while the previous saved role is still in props.
    setPendingDecorRole({ id: selectedId, role });
    const updated = await patchSelected(props.selected?.kind === "building"
      ? { decorSurface: role } : decorRoleUpdate(role));
    if (!updated) setPendingDecorRole(null);
  };
  useEffect(() => {
    if (!pendingDecorRole) return;
    if (props.selected?.id !== pendingDecorRole.id ||
        decorRole(props.selected) === pendingDecorRole.role)
      setPendingDecorRole(null);
  }, [props.selected?.id, props.selected?.decorSurface, props.selected?.isWaterSource, pendingDecorRole]);
  // Keep already-linked buildings and their rollback/retirement controls
  // functional through the transition; the editor no longer assigns links.
  const selectedLegacyPage = props.selected?.legacyLocationId ?? null;
  const queryClient = useQueryClient();
  const legacyPages = useWorldLegacyPages(props.worldId, props.selected?.kind === "building" && !!selectedLegacyPage);
  const linkedOriginal = legacyPages.data?.find(page => page.id === selectedLegacyPage);
  const retiredKey = ["/api/worlds", props.worldId, "retired-locations"];
  const retired = useQuery<string[]>({
    queryKey: retiredKey, enabled: hasRetainedLegacyWorld(props.worldId) && !!linkedOriginal && linkedOriginal.worldId === props.worldId,
    queryFn: async () => (await apiRequest("GET", `/api/worlds/${props.worldId}/retired-locations`)).json(),
    staleTime: 0,
  });
  const isRetired = !!linkedOriginal && Array.isArray(retired.data) && retired.data.includes(linkedOriginal.id);
  const changeRetirement = async () => {
    if (!props.selected || busy || retired.isLoading || retired.isError) return;
    if (!isRetired && !window.confirm("Have you tested this building as a player? Hiding the original hotspot keeps its gameplay and data; rollback restores it automatically.")) return;
    setBusy(true);
    try {
      await apiRequest("PUT", `${root}/placements/${props.selected.id}/retirement`, { retired: !isRetired });
      await queryClient.invalidateQueries({ queryKey: retiredKey });
      toast({ title: isRetired ? "Original hotspot restored" : "Original hotspot retired", description: "The original location and gameplay are preserved." });
    } catch (error) {
      toast({ title: "Could not update original hotspot", description: String(error), variant: "destructive" });
    } finally { setBusy(false); }
  };
  const patchInterior = async (values: Record<string, unknown>) => {
    if (!props.selectedInterior) return;
    return mutate("PATCH", `/interior-items/${props.selectedInterior.id}`, values);
  };
  const duplicateSelected = async () => {
    const source = props.selected;
    if (!source || source.kind !== "decor" || !source.assetId) return;
    // The same world asset powers linked copies; individual positioning stays independent.
    const offset = .02;
    const result = await mutate("POST", "/placements", {
      kind: "decor", assetId: source.assetId, effectType: null,
      xPct: Math.max(0, Math.min(1, source.xPct + offset)),
      yPct: Math.max(0, Math.min(1, source.yPct + offset)),
      size: source.size, flipped: source.flipped, rotation: source.rotation ?? 0, layer: source.layer,
      decorEffects: source.decorEffects, isWaterSource: source.isWaterSource,
      decorSurface: source.decorSurface,
      isShop: false, shopItemIds: [],
    }) as WorldScenePlacement | null;
    if (result) props.onSelect(result.id);
  };
  const patchArtwork = async (assetId: string, name: "imageData" | "tapImageData" | "interiorImageData" | "nightInteriorImageData",
    file?: File) => {
    if (!file) return;
    try {
      await mutate("PATCH", `/assets/${assetId}`, { [name]: await readWorldArtwork(file, name === "interiorImageData" || name === "nightInteriorImageData" ? 2400 : 2000) });
    } catch (error) {
      toast({ title: "Artwork could not be read", description: String(error), variant: "destructive" });
    }
  };
  const removeSelected = async () => {
    if (!props.selected) return;
    const changed = await mutate("DELETE", `/${selectedRoute}/${props.selected.id}`);
    if (changed) { props.onSelect(null); setPanel("library"); }
  };
  const removeInterior = async () => {
    if (!props.selectedInterior) return;
    const changed = await mutate("DELETE", `/interior-items/${props.selectedInterior.id}`);
    if (changed) props.onSelectInterior(null);
  };

  const selectedItem = props.activeBuilding ? props.selectedInterior : props.selected;
  const canRotate = !!selectedItem && canRotateWorldSceneKind(selectedItem.kind);
  const rotateSelected = async (rotation: number) => {
    if (!selectedItem || !canRotate) return;
    const inside = !!props.activeBuilding;
    const updated = await (inside ? patchInterior({ rotation }) : patchSelected({ rotation }));
    if (!updated) return;
    // Keep the selected angle current even before the scene refetch arrives.
    queryClient.setQueryData<WorldSceneContent>(["/api/admin/world-editor", props.worldId, "scene"], current =>
      current ? inside
        ? { ...current, interiorItems: current.interiorItems.map(item => item.id === updated.id ? { ...item, rotation: updated.rotation } : item) }
        : { ...current, placements: current.placements.map(item => item.id === updated.id ? { ...item, rotation: updated.rotation } : item) }
      : current);
  };
  const selectedDecorAsset = selectedItem?.kind === "decor"
    ? props.scene.assets.find(asset => asset.kind === "decor" && asset.id === selectedItem.assetId)
    : undefined;
  useEffect(() => {
    setDecorNameDraft(selectedDecorAsset?.name ?? "");
  }, [selectedDecorAsset?.id, selectedDecorAsset?.name, expanded]);
  const control = "rounded-md border border-[#a88b49]/70 bg-[#21422c] px-2.5 py-2 text-[11px] font-semibold disabled:opacity-40";
  const danger = "rounded-md border border-red-300/40 bg-[#451f25] px-2.5 py-2 text-[11px] text-[#ffd4c9] disabled:opacity-40";
  // 16 CSS pixels prevents mobile Safari's input-focus zoom; keep the normal
  // text selection/callout rather than treating name editing as a map gesture.
  const nameField = "w-full min-h-11 rounded-md border border-[#a88b49]/60 bg-[#132a20] p-2 text-base text-[#f5e5bb] select-text touch-auto";
  const disclosure = "space-y-2 rounded-lg border border-[#b99a4c]/55 bg-[#153523] p-3 [&>summary]:cursor-pointer [&>summary]:select-none [&>summary]:min-h-9 [&>summary]:flex [&>summary]:items-center [&>summary]:font-semibold [&>summary]:text-[#f5d98e] [&>summary]:text-xs";
  const heading = "text-xs font-semibold text-[#f7d783]";

  const openCreator = (mode: Panel, kind: "decor" | "building" | null = null) => {
    setAssetKindFilter(kind);
    setPanel(mode);
    setExpanded(true);
  };
  const selectedNpc = props.selected?.npcId ? npcCatalog.data?.find(n => n.id === props.selected?.npcId) : null;
  const selectedEnemy = props.scene.enemies?.find(enemy => enemy.id === props.selected?.enemyId);
  const selectedMiniPet = props.scene.miniPets?.find(p => p.shopItemId === props.selected?.miniPetId);
  const characterSelected = !props.activeBuilding && (props.selected?.kind === "npc" || props.selected?.kind === "mini_pet");
  const changeIdleAnimation = async (idleAnimation: MiniPetAnimation) => {
    const updated = await patchSelected({ idleAnimation });
    if (updated) queryClient.setQueryData<WorldSceneContent>(["/api/admin/world-editor", props.worldId, "scene"], current =>
      current ? { ...current, placements: current.placements.map(item => item.id === updated.id ? { ...item, idleAnimation: updated.idleAnimation } : item) } : current);
  };
  const idleSelector = characterSelected && <SceneIdleAnimationSelector
    value={sceneIdleAnimation(props.selected?.idleAnimation, selectedMiniPet?.animationStyle)}
    disabled={busy} onChange={value => void changeIdleAnimation(value)} />;
  const selectedName = selectedRoomDoor ? "Room Door" : props.activeBuilding
    ? (props.selectedInterior?.kind === "mini_pet" ? props.scene.miniPets?.find(p => p.shopItemId === props.selectedInterior?.assetId)?.name ?? "Missing Mini Pet" : props.scene.assets.find(asset => asset.id === props.selectedInterior?.assetId)?.name) ??
      props.selectedInterior?.effectType?.replaceAll("_", " ") ?? "Interior object"
    : props.scene.assets.find(asset => asset.id === props.selected?.assetId)?.name ??
      props.selected?.questItem?.name ?? selectedNpc?.name ?? selectedMiniPet?.name ?? selectedEnemy?.name ?? (props.selected?.kind === "enemy" ? "Missing enemy" : null) ?? props.selected?.effectType?.replaceAll("_", " ") ?? "World object";
  const roomQuickButton = "min-h-11 min-w-0 rounded-lg border border-[#b99a4c]/65 bg-[#10291d]/95 px-1 py-1 text-[11px] leading-tight font-semibold text-[#ffe2a0] shadow-sm disabled:opacity-40";
  const quickButton = "min-h-12 rounded-xl border border-[#b99a4c]/65 bg-[#10291d]/95 px-2 py-2 text-xs font-semibold text-[#f5d77b] shadow-lg disabled:opacity-40";
  const quickAccent = "min-h-12 rounded-xl border border-[#b99a4c]/65 bg-[#20442e]/95 px-2 py-2 text-xs font-semibold text-[#f5d77b] shadow-lg disabled:opacity-40";

  return <>
    {!expanded && !props.roomToolsHidden && !selectedItem && !props.shopItemEditing && <div
      data-testid="world-scene-controls" aria-label="World editing toolbar"
      className={`pointer-events-none absolute inset-x-3 z-30 mx-auto grid ${props.activeBuilding ? "max-w-sm grid-cols-4 gap-1" : "max-w-lg gap-1.5 grid-cols-3 min-[360px]:grid-cols-4"}`}
      style={{ bottom: props.activeBuilding ? "max(12px, env(safe-area-inset-bottom, 0px))" : "max(64px, env(safe-area-inset-bottom, 0px))" }}
      onPointerDown={event => event.stopPropagation()}>
      {!props.activeBuilding && <button type="button" data-testid="world-editor-toggle-tools" aria-expanded={toolsOpen}
        aria-label={toolsOpen ? "Hide editing tools" : "Show editing tools"}
        className={quickButton + " pointer-events-auto col-span-full mx-auto flex min-h-11 items-center gap-2 px-4"}
        onClick={() => setToolsOpen(open => !open)}>
        {toolsOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronUp size={16} aria-hidden="true" />}
        {toolsOpen ? "Hide tools" : parseAttractionSceneId(props.worldId) ? "Admin Controls" : "Editing tools"}
      </button>}
      {(props.activeBuilding || toolsOpen) && <div className={`pointer-events-auto col-span-full grid ${props.activeBuilding ? "grid-cols-4 gap-1" : "gap-1.5 grid-cols-3 min-[360px]:grid-cols-4"}`}>
      {props.activeBuilding ? <>
        <div className="col-span-full grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg border border-[#b99a4c]/55 bg-[#153523]/95 px-2 py-1 text-[11px] text-[#f6dfa8]">
          <span>Interior darkness</span>
          <input type="range" min={0} max={90} step={5}
            data-testid="world-editor-interior-darkness-slider"
            aria-label="Interior darkness"
            value={props.interiorDarkness} disabled={props.darknessSaving}
            onChange={event => props.onInteriorDarknessChange(Number(event.currentTarget.value))}
            onPointerUp={props.onInteriorDarknessCommit}
            onPointerCancel={props.onInteriorDarknessCommit}
            onKeyUp={event => {
              if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(event.key))
                props.onInteriorDarknessCommit();
            }}
            onBlur={props.onInteriorDarknessCommit}
            className="world-room-darkness-slider" />
          <span className="tabular-nums">{props.interiorDarkness}%</span>
          <span className="col-span-full flex items-center gap-1 text-[11px]">
            <span className="mr-auto">Preview</span>
            {(["live", "day", "night"] as const).map(mode => <button key={mode} type="button"
              aria-label={`Preview ${mode} world interior lighting`} aria-pressed={props.interiorPreviewClock === mode}
              onClick={() => props.onInteriorPreviewClockChange(mode)}
              className={`min-h-9 rounded-md border px-3 py-1 font-semibold capitalize ${props.interiorPreviewClock === mode
                ? "border-[#f5cf64] bg-[#245037]" : "border-[#b99a4c]/40 bg-[#112c20]"}`}>{mode}</button>)}
          </span>
        </div>
        <button type="button" className={roomQuickButton} onClick={() => openCreator("library", "decor")}>+ Decor</button>
        <button type="button" className={roomQuickButton} aria-label="Add Room" data-testid="button-world-add-room" disabled={busy} onClick={() => void addRoom()}>+ Room</button>
        <button type="button" className={roomQuickButton} onClick={() => openCreator("effects")}>+ Effects</button>
        <button type="button" className={roomQuickButton} onClick={props.onFish}>+ Fish</button>
        <button type="button" className={roomQuickButton} onClick={() => openCreator("miniPet")}>+ Mini Pet</button>
        <button type="button" className={roomQuickButton} onClick={()=>props.onRoam("bird")}>+ Bird</button>
        <button type="button" className={roomQuickButton} onClick={()=>props.onRoam("insect")}>+ Insect</button>
        <button type="button" className={roomQuickButton} onClick={()=>props.onRoam("area")}>+ Roam Area</button>
        <button type="button" className={roomQuickButton} onClick={props.onRoomButtons}>{props.hatcheryRoom?"+ Hatching Spot":"Add Button"}</button>
        {props.hatcheryRoom && <WorldHatcheryNpcRoomTools key={"hatchery:"+props.activeBuilding.id} worldId={props.worldId} buildingId={props.activeBuilding.id} buttonClass={roomQuickButton} onMoveNpc={props.onMoveShopOwner}/>}
        <WorldBankRoomTools key={props.worldId + ":" + props.activeBuilding.id} worldId={props.worldId} building={props.activeBuilding} buttonClass={roomQuickButton} onMoveBanker={props.onMoveBanker}/>
        <WorldCostumeShopRoomTools key={"costume:" + props.activeBuilding.id} worldId={props.worldId} buildingId={props.activeBuilding.id} buttonClass={roomQuickButton} onMoveOwner={props.onMoveShopOwner} onRoomButtons={props.onRoomButtons}/>
      </> : <>
        <button type="button" className={quickButton} onClick={() => openCreator("library", "building")}>+ Building</button>
        <button type="button" className={quickButton} onClick={() => openCreator("npc")}>+ NPC</button>
        <button type="button" className={quickButton} onClick={() => openCreator("miniPet")}>+ Mini Pet</button>
        <button type="button" className={quickButton} onClick={() => openCreator("library", "decor")}>+ Decor</button>
        <button type="button" className={quickButton} onClick={() => openCreator("effects")}>+ Effects</button>
        <button type="button" className={quickButton} onClick={props.onFish}>+ Fish</button>
        <button type="button" className={quickButton} onClick={()=>props.onRoam("bird")}>+ Bird</button>
        <button type="button" className={quickButton} onClick={()=>props.onRoam("insect")}>+ Insect</button>
        <button type="button" className={quickButton} onClick={()=>props.onRoam("area")}>+ Roam Area</button>
        <button type="button" className={quickAccent} aria-label="Paint terrain"
          onClick={props.onPaint}>Paint terrain</button>
        <button type="button" className={quickButton} data-testid="button-world-add-quest-item" aria-label="Add Pickup"
          onClick={() => openCreator("questItem")}>+ Pickup</button>
        <button type="button" className={quickButton} data-testid="button-world-add-enemy"
          aria-label="Add Enemy" onClick={() => { setEnemySearch(""); openCreator("enemy"); }}>+ Enemy</button>
      </>}
      </div>}
    </div>}
    {!expanded && selectedItem && !props.roomToolsHidden && !props.shopItemEditing && <section
      data-testid="world-scene-selected-controls" aria-label="Move selected world object"
      className="pointer-events-auto absolute inset-x-3 z-30 mx-auto flex max-w-sm flex-col gap-1 rounded-xl border border-[#b99a4c]/75 bg-[#10291d]/95 p-2 text-[#f5d77b] shadow-xl"
      style={{ bottom: "max(12px, env(safe-area-inset-bottom, 0px))" }}
      onPointerDown={event => event.stopPropagation()}>
      <div className="flex items-center gap-2">
        <strong className="min-w-0 flex-1 truncate text-xs capitalize">{selectedName}</strong>
        <span className="shrink-0 text-[11px] tabular-nums text-amber-100/80">Size {selectedItem.size}</span>
        <button type="button" aria-label="Deselect world object" className={control}
          onClick={() => props.activeBuilding ? props.onSelectInterior(null) : props.onSelect(null)}>Done</button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        <button type="button" aria-label="Decrease selected object size" className={control}
          disabled={busy || selectedItem.size <= (selectedEntrance ? MIN_WORLD_DOOR_SIZE : 1)}
          onClick={() => void (props.activeBuilding
            ? patchInterior({ size: Math.max(selectedEntrance ? MIN_WORLD_DOOR_SIZE : 1, selectedItem.size - 20) })
            : patchSelected({ size: Math.max(selectedEntrance ? MIN_WORLD_DOOR_SIZE : 1, selectedItem.size - 20) }))}>− Size</button>
        <button type="button" aria-label="Increase selected object size" className={control}
          disabled={busy || selectedItem.size >= 1000}
          onClick={() => void (props.activeBuilding
            ? patchInterior({ size: Math.min(1000, selectedItem.size + 20) })
            : patchSelected({ size: Math.min(1000, selectedItem.size + 20) }))}>+ Size</button>
        <button type="button" className={control} disabled={busy || selectedEntrance}
          onClick={() => void (props.activeBuilding
            ? patchInterior({ flipped: !selectedItem.flipped })
            : patchSelected({ flipped: !selectedItem.flipped }))}>Flip</button>
        <button type="button" className={quickAccent}
          aria-label="Edit selected object details" onClick={() => openCreator("selected")}>{selectedRoomDoor ? "Room Image" : "Edit"}</button>
      </div>
      {idleSelector}
      {canRotate && <div className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-1.5" aria-label="Artwork rotation">
        <button type="button" aria-label="Rotate selected artwork left 5 degrees" className={control + " min-h-11 flex items-center justify-center gap-1"}
          disabled={busy} onClick={() => void rotateSelected(stepWorldSceneRotation(selectedItem.rotation, -1))}>
          <RotateCcw size={16} aria-hidden="true" /> −5°
        </button>
        <span data-testid="world-scene-rotation-angle" className="min-w-9 text-center text-xs tabular-nums" aria-live="polite">{selectedItem.rotation ?? 0}°</span>
        <button type="button" aria-label="Rotate selected artwork right 5 degrees" className={control + " min-h-11 flex items-center justify-center gap-1"}
          disabled={busy} onClick={() => void rotateSelected(stepWorldSceneRotation(selectedItem.rotation, 1))}>
          <RotateCw size={16} aria-hidden="true" /> +5°
        </button>
        <button type="button" aria-label="Reset selected artwork rotation" className={control + " min-h-11"}
          disabled={busy || !(selectedItem.rotation ?? 0)} onClick={() => void rotateSelected(0)}>Reset</button>
      </div>}
      <div className="flex flex-wrap items-center gap-1">
        {!props.activeBuilding && props.selected?.kind === "decor" &&
          <button type="button" aria-label="Duplicate world decoration"
            className={control} disabled={busy}
            onClick={() => void duplicateSelected()}>Duplicate</button>}
        {!props.activeBuilding && props.selected?.kind === "building" && (!buildingMiniGameActivity(props.worldId, props.selected) || !!currentAsset?.interiorImageUrl) &&
          <button type="button" className={control}
            onClick={() => props.onEnter(props.selected!.id)}>Enter Building</button>}
        <button type="button" className={danger} disabled={busy}
          onClick={() => void (props.activeBuilding ? removeInterior() : removeSelected())}>Remove</button>
        {(props.activeBuilding || props.selected?.kind !== "building") && <span className="ml-auto self-center text-[10px] leading-tight text-amber-100/65">
          {props.activeBuilding ? "Drag selected artwork to move · swipe left/right to view the room" : "Drag selected artwork to move · swipe background to pan"}
        </span>}
      </div>
      {!props.activeBuilding && props.selectedPageAvailable && <p className="text-center text-[10px] text-amber-100/80">
        Double-tap selected artwork to open its attached page
      </p>}
    </section>}
    {expanded && <div className="absolute inset-0 z-[90] flex items-end justify-center"
      role="dialog" aria-modal="true"
      aria-label={panel === "library" ? "Add world object" : panel === "effects" ? "Add world effects" : panel === "enemy" ? "Add Enemy" : panel === "questItem" ? "Add Pickup" : "Edit world object"}>
      <button type="button" aria-label="Close add object" className="absolute inset-0 bg-black/65"
        onClick={() => setExpanded(false)} />
      <section data-testid="world-scene-creator-panel"
        className="relative z-10 flex min-h-0 max-h-[min(78%,780px)] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-amber-500/45 bg-[#10291d] font-fantasy text-amber-100 shadow-2xl"
        onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-500/30 p-4">
          <h2 className="text-base font-semibold tracking-wide text-[#f5cf64]">
            {panel === "library" ? (props.activeBuilding || assetKindFilter === "decor" ? "Decor / Objects" : "Add Building")
              : panel === "effects" ? (props.activeBuilding ? "Interior Effects" : "World Effects")
              : panel === "npc" ? "Add NPC"
              : panel === "miniPet" ? "Add Mini Pet"
              : panel === "enemy" ? "Add Enemy"
              : panel === "questItem" ? "Add Pickup"
              : panel === "selected" ? "Edit " + selectedName
              : panel === "interior" ? "Building Interior" : "World Tools"}
          </h2>
          <button type="button" aria-label="Close editor" onClick={() => setExpanded(false)}
            className="rounded-full border border-amber-500/35 bg-amber-500/15 px-3 py-2 text-[#f5cf64]">×</button>
        </div>
        <div ref={creatorScrollRef} data-testid="world-scene-creator-scroll" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain scroll-py-3 px-4 py-4 pb-[max(24px,env(safe-area-inset-bottom))]">
        {panel === "library" && <WorldSceneCreateForm
          key={`${props.worldId}:${props.activeBuilding?.id ?? "world"}:${assetKindFilter ?? "decor"}`}
          worldId={props.worldId}
          kind={props.activeBuilding ? "decor" : (assetKindFilter ?? "decor")}
          buildingId={props.activeBuilding?.id}
          creationPosition={props.placementPoint}
          onCreated={(item, inside) => {
            props.onChanged();
            if (inside) props.onSelectInterior(item.id);
            else props.onSelect(item.id);
            setPanel("selected");
            setExpanded(false);
          }}/>}
        
        {panel === "miniPet" && <SceneMiniPetPicker busy={busy} onPlace={pet => void addMiniPet(pet)} />}
        {panel === "questItem" && !props.activeBuilding && <section className="space-y-2">
          <p className="text-xs text-amber-100/75">Choose any existing game item, including home bundle decor. Place it on the map, drag and resize it, and optionally link it to a quest.</p>
          <AdminLiveItemPicker purpose="pickup" disabled={busy} onChoose={item=>void addQuestItem(item)} />
        </section>}
        {panel === "enemy" && !props.activeBuilding && <section data-testid="world-editor-enemy-picker" className="space-y-3">
          <p className="text-xs text-amber-100/75">Choose an enemy from the Enemy Database. Each placement roams near its saved position.</p>
          <input aria-label="Search enemies" placeholder="Search enemies" type="search" className={nameField}
            value={enemySearch} onChange={event => setEnemySearch(event.target.value)} />
          {enemyCatalog.isLoading ? <p className="text-xs">Loading enemies…</p>
            : enemyCatalog.isError ? <p className="text-xs text-red-200">Could not load enemies.</p>
            : <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(enemyCatalog.data ?? []).filter(enemy => enemy.imageUrl && enemy.name.toLowerCase().includes(enemySearch.trim().toLowerCase())).map(enemy =>
                <button type="button" key={enemy.id} disabled={busy} data-testid={"button-place-world-enemy-" + enemy.id}
                  aria-label={"Place Enemy " + enemy.name} onClick={() => void addEnemy(enemy)}
                  className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl border border-[#b99a4c]/60 bg-[#173726] p-3 text-xs disabled:opacity-40">
                  <img src={enemy.imageUrl} alt="" loading="lazy" className="h-24 w-full object-contain" draggable={false}/>
                  <span className="break-words text-[#f5d77b]">{enemy.name}</span>
                </button>)}
                {!(enemyCatalog.data ?? []).some(enemy => enemy.imageUrl && enemy.name.toLowerCase().includes(enemySearch.trim().toLowerCase())) &&
                  <p className="col-span-2 text-xs">No matching enemies with artwork.</p>}
              </div>}
        </section>}
        {panel === "npc" && !props.activeBuilding && <section
          data-testid="world-editor-npc-picker" className="space-y-3">
          <p className="text-xs text-amber-100/75">
            Choose an NPC already created in Admin → NPCs. Artwork, dialogue,
            and quest settings stay linked to the original NPC. Saved
            placements become visible to players once this world is live.
          </p>
          {npcCatalog.isLoading ? <p className="text-xs">Loading NPCs…</p>
            : npcCatalog.isError ? <p className="text-xs text-red-200">Could not load saved NPCs.</p>
            : !npcCatalog.data?.length
              ? <p className="text-xs">No saved NPCs. Create one in Admin → NPCs first.</p>
              : <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {npcCatalog.data.map(npc => <button type="button" key={npc.id}
                  data-testid={`button-place-world-npc-${npc.id}`}
                  aria-label={`Place NPC ${npc.name}`} disabled={busy}
                  onClick={() => void addNpc(npc)}
                  className="flex min-h-36 flex-col items-center gap-2 rounded-xl border border-[#b99a4c]/60 bg-[#173726] p-3 text-center text-xs disabled:opacity-40">
                  <img src={npc.imageUrl!} alt="" className="h-24 w-full object-contain" draggable={false}/>
                  <span className="break-words text-[#f5d77b]">{npc.name}</span>
                </button>)}
              </div>}
        </section>}

        {panel === "effects" && <section aria-label={props.activeBuilding ? "World interior effects" : "World outdoor effects"} className="space-y-3">
          <div className="text-center text-xs uppercase tracking-[0.2em] text-[#f5cf64]">
            {props.activeBuilding ? "Room Effects" : "Outdoor Effects"}
          </div>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#b99a4c]/55 p-3 text-xs">
            Lamp Light color
            <input type="color" aria-label="New world lamp light color"
              data-testid="world-standalone-light-color" value={lampLightColor}
              onChange={event => setColoredLightColor(event.target.value)}
              className="h-9 w-14 rounded border border-[#b99a4c]/60 bg-transparent"/>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {EFFECT_CHOICES.filter(effect => effect.group === "outdoor" &&
              (!props.activeBuilding || effect.type !== "fireflies")).map(effect =>
              <button key={effect.type} type="button"
                data-testid={`add-world-effect-${effect.type}`} disabled={busy}
                onClick={() => props.activeBuilding
                  ? void addInside("effect", null, effect.type, effect.size)
                  : void add("effect", null, effect.type, effect.size)}
                className="min-h-20 rounded-xl border border-[#b99a4c]/50 bg-[#1a4029]/85 p-3 text-left transition-transform active:scale-95 disabled:opacity-40">
                <span className="block text-sm text-[#f5cf64]">{effect.label}</span>
                <span className="mt-1 block text-[11px] leading-snug text-[#bd9d50]">
                  {effect.description}
                </span>
              </button>)}
          </div>
          <details className={disclosure} data-testid="world-water-effect-options">
            <summary>Water Effects</summary>
          <div className="grid grid-cols-2 gap-2 pt-2">
            {EFFECT_CHOICES.filter(effect => effect.group === "water").map(effect =>
              <button key={effect.type} type="button"
                data-testid={`add-world-effect-${effect.type}`} disabled={busy}
                onClick={() => props.activeBuilding
                  ? void addInside("effect", null, effect.type, effect.size)
                  : void add("effect", null, effect.type, effect.size)}
                className="min-h-20 rounded-xl border border-[#b99a4c]/50 bg-[#1a4029]/85 p-3 text-left transition-transform active:scale-95 disabled:opacity-40">
                <span className="block text-sm text-[#f5cf64]">{effect.label}</span>
                <span className="mt-1 block text-[11px] leading-snug text-[#bd9d50]">
                  {effect.description}
                </span>
              </button>)}
          </div>
          </details>
          <p className="text-center text-xs text-amber-100/60">
            Tap to place, then drag the selected effect to move it.
          </p>
        </section>}

        {panel === "selected" && <div className="space-y-3" data-testid="world-scene-details-panel">
          {idleSelector}
          {selectedRoomDoor && <section className={disclosure}>
            <h3 className={heading}>Room artwork</h3>
            <p className="text-xs text-amber-100/75">Players tap the invisible door area to see this room. Move and resize the marker on the main room artwork.</p>
            {selectedRoomImage && <img src={selectedRoomImage} alt="Uploaded room preview" className="max-h-64 w-full object-contain rounded-lg"/>}
            <label className={quickButton + " block text-center cursor-pointer"}>
              {selectedRoomImage ? "Replace Room Image" : "Upload Room Image"}
              <input type="file" accept={WORLD_ARTWORK_ACCEPT} aria-label="Upload room image" className="sr-only" disabled={busy} onChange={async event => {
                const file = event.currentTarget.files?.[0];
                if (!file) return;
                try { await patchInterior({ roomImageData: await readWorldArtwork(file, 2400) }); }
                catch (error) { toast({ title: "Artwork could not be read", description: String(error), variant: "destructive" }); }
              }}/>
            </label>
          </section>}
          {props.selected?.kind === "quest_item" && props.selected.questItem && <section className="rounded-lg border border-[#b99a4c]/55 p-3 space-y-2">
            <h4 className="text-sm font-semibold">{props.selected.questItem.name}</h4>
            <p className="text-xs text-amber-100/75">Visibility: {props.selected.questItem.questKey ? "Players with that active quest only" : props.selected.questItem.pickup ? "All players" : "Admin only (legacy placement)"}. Each player can collect this placement once.</p>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" aria-label="Quest item"
              checked={!!props.selected.questItem.questKey||pendingQuestItem===props.selected.id}
              disabled={busy} onChange={e=>{if(e.target.checked)setPendingQuestItem(props.selected!.id);else{setPendingQuestItem(null);void patchSelected({questKey:null,pickup:true});}}}/> Quest item</label>
            {(props.selected.questItem.questKey||pendingQuestItem===props.selected.id)&&<label className="block text-xs">Activate in quest
              <select aria-label="Activate in quest" className={nameField} disabled={busy||questOptions.isLoading||questOptions.isError}
                value={props.selected.questItem.questKey??""} onChange={e=>{if(e.target.value){setPendingQuestItem(null);void patchSelected({questKey:e.target.value,pickup:true});}}}>
                <option value="">Choose a quest</option>
                {props.selected.questItem.questKey && !questOptions.data?.some(q=>q.key===props.selected?.questItem?.questKey) &&
                  <option value={props.selected.questItem.questKey}>Unavailable quest</option>}
                {questOptions.data?.map(q=><option key={q.key} value={q.key}>{q.title}</option>)}
              </select>
            </label>}
            {!props.selected.questItem.pickup && <button type="button" className={quickButton} disabled={busy} onClick={()=>void patchSelected({pickup:true})}>Enable pickup</button>}
            {questOptions.isError&&<button type="button" onClick={()=>void questOptions.refetch()} className="text-xs text-red-200">Could not load quests. Retry</button>}
          </section>}
          {props.selected?.kind === "enemy" && <p className="rounded-lg border border-[#b99a4c]/50 p-3 text-xs">
            Enemy: {selectedEnemy?.name ?? "Missing catalog enemy"} · Drag, resize or flip this placement; its artwork stays linked to the Enemy Database.
          </p>}
          {props.selected?.kind === "npc" && <p className="rounded-lg border border-[#b99a4c]/50 p-3 text-xs">
            NPC: {selectedNpc?.name ?? "Loading NPC"} · Artwork and dialogue are shared with
            Admin → NPCs. This placement has its own position, size and flip.
          </p>}
          {selectedItem?.kind === "effect" && (selectedItem.effectType === "colored_light" || selectedItem.effectType === "lamp_light") &&
            <label className="flex items-center justify-between gap-3 rounded-lg border border-[#b99a4c]/55 p-2 text-xs">
              Lamp Light color
              <input type="color" aria-label="Edit world lamp light color"
                value={selectedItem.effectColor ?? DEFAULT_PARK_LIGHT_COLOR}
                disabled={busy}
                onChange={event => void (props.activeBuilding
                  ? patchInterior({ effectColor: event.target.value })
                  : patchSelected({ effectColor: event.target.value }))}
                className="h-9 w-14 rounded border border-[#b99a4c]/60 bg-transparent"/>
            </label>}
          {!selectedItem ? <p className="text-xs">Select an object to edit its artwork and settings.</p> : <>
            <p className="text-[11px] text-amber-100/75">
              Close this panel to move the selected object. Size, flip and duplicate stay available on the scene.
            </p>
      {selectedDecorAsset && <div className="space-y-2 rounded-lg border border-[#b99a4c]/55 bg-[#153523] p-3"
        data-testid="world-decoration-name-editor" data-world-name-field>
        <label className="block space-y-1 text-xs font-semibold">Decoration Name
          <input type="text" name="world-decoration-label" autoComplete="off" autoCorrect="off" spellCheck={false}
            data-world-name-input data-ios-edge-control="true"
            value={decorNameDraft} maxLength={80} disabled={busy} className={nameField}
            onChange={event => setDecorNameDraft(event.target.value)} />
        </label>
        <button type="button" className={control}
          disabled={busy || !decorNameDraft.trim() || decorNameDraft.trim() === selectedDecorAsset.name}
          onClick={async () => {
            const saved = await mutate("PATCH", `/assets/${selectedDecorAsset.id}`, { name: decorNameDraft.trim() });
            if (saved) toast({ title: "Decoration name saved" });
          }}>Save Name</button>
        <p className="text-[11px] font-normal text-amber-100/70">All linked copies share this name.</p>
      </div>}
      {selectedDecorAsset && <SceneRoamEditor key={selectedDecorAsset.id+":roam"} scope="decor-world" sceneId={selectedDecorAsset.id} imageUrl={selectedDecorAsset.imageUrl} />}
      {selectedDecorAsset && <SavedDecorSwimEditor key={selectedDecorAsset.id + ":swim"}
        imageUrl={selectedDecorAsset.imageUrl} initial={selectedDecorAsset.decorSwim} disabled={busy}
        onSave={async swimAreas => Boolean(await mutate("PATCH", `/assets/${selectedDecorAsset.id}`, {swimAreas}))} />}
      {!props.activeBuilding && props.selected?.kind === "decor" && <>
        <DecorSurfaceSelector worldFootprint includeArchway name={`world-decor-role-${props.selected.id}`}
          testId="world-decoration-behavior"
          value={pendingDecorRole?.id === props.selected.id ? pendingDecorRole.role : decorRole(props.selected)}
          disabled={busy} onChange={role => void changeDecorRole(role)} />
        <div className="space-y-2 rounded-lg border border-[#b99a4c]/55 bg-[#153523] p-2"
          data-testid="world-decoration-artwork-editor">
          <span className="block text-xs font-semibold">Artwork · all linked copies</span>
          {currentAsset && <img src={currentAsset.imageUrl} alt="Selected decoration artwork"
            className="mx-auto h-20 w-full object-contain"/>}
          {currentAsset && <label className="block cursor-pointer rounded-lg border border-dashed border-[#b99a4c]/65 bg-[#245037] p-2 text-center text-xs">
            Replace Decoration Artwork
            <input type="file" aria-label="Replace linked decoration artwork" accept={WORLD_ARTWORK_ACCEPT}
              className="sr-only" disabled={busy} onChange={event => {
                void patchArtwork(currentAsset.id, "imageData", event.target.files?.[0]);
                event.target.value = "";
              }}/>
          </label>}
        </div>
        {(currentAsset || props.selected.questItem?.imageUrl) && <details key={props.selected.id + ":effects"}
          className={disclosure} open={props.selected.decorEffects.length > 0}
          data-testid="world-edit-decor-effects">
          <summary>Attached lights &amp; effects ({props.selected.decorEffects.length})</summary>
          <div className="pt-2"><WorldDecorEffectEditor
            imageUrl={currentAsset?.imageUrl ?? props.selected.questItem!.imageUrl!} effects={props.selected.decorEffects} disabled={busy}
            onChange={effects => void patchSelected({ decorEffects: effects })}/></div>
        </details>}
        {currentAsset && <details className={disclosure}
          open={Boolean(currentAsset.tapImageUrl)} data-testid="world-decoration-tap-image-editor">
          <summary>Alternate Tap Image {currentAsset.tapImageUrl ? "(set)" : "(optional)"}</summary>
          <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#f5d98e]">Tap Image
              <span className="ml-1 font-normal text-amber-100/70">(optional)</span>
            </span>
            {currentAsset.tapImageUrl && <button type="button" className={danger} disabled={busy}
              onClick={() => void mutate("PATCH", `/assets/${currentAsset.id}`, { tapImageData: null })}>Remove</button>}
          </div>
          {currentAsset.tapImageUrl && <img src={currentAsset.tapImageUrl}
            alt="Current decoration Tap Image" className="mx-auto h-20 w-full object-contain"/>}
          <label className="block cursor-pointer rounded-lg border border-dashed border-[#b99a4c]/65 bg-[#245037] p-2 text-center text-xs">
            {currentAsset.tapImageUrl ? "Replace Tap Image" : "Upload Tap Image"}
            <input type="file" aria-label="Edit decoration Tap Image" accept={WORLD_ARTWORK_ACCEPT}
              className="sr-only" disabled={busy} onChange={event => {
                void patchArtwork(currentAsset.id, "tapImageData", event.target.files?.[0]);
                event.target.value = "";
              }}/>
          </label>
          <p className="text-[11px] text-amber-100/70">
            Alternate artwork changes every linked copy; each copy keeps its own position and size.
          </p>
          </div>
        </details>}
      </>}
      {!props.activeBuilding && props.selected?.kind === "building" && <div className="space-y-3 rounded-lg border border-[#b99a4c]/55 bg-[#153523] p-2">
        <WorldBuildingTypeCheckbox label="Archway"
          checked={(pendingDecorRole?.id === props.selected.id ? pendingDecorRole.role : props.selected.decorSurface) === "archway"}
          disabled={busy} onChange={checked => void changeDecorRole(checked ? "archway" : "barrier")}/>
        <p className="text-[11px] text-amber-100/65">Walk under the opening and sort by the nearby archway support. Existing doors and building functions stay unchanged.</p>
        {hasRetainedLegacyWorld(props.worldId) && linkedOriginal?.worldId === props.worldId && linkedOriginal.type !== "npc" && <details className={disclosure} data-testid="world-edit-original-hotspot">
          <summary>Original hotspot retirement</summary>
          <div className="space-y-2 pt-2">
            <p className="text-[11px] text-amber-100/75">After verifying the new building, retire its original map hotspot. Its page, quests and saved gameplay remain connected. Switching to Old restores all hotspots.</p>
            <button type="button" className={control} data-testid="button-retire-original-hotspot"
              disabled={busy || retired.isLoading || retired.isError}
              onClick={() => void changeRetirement()}>
              {isRetired ? "Restore original hotspot" : "Retire original hotspot"}
            </button>
          </div>
        </details>}
        {currentAsset && <details className={disclosure}
          open={props.selected.decorEffects.length > 0} data-testid="world-edit-building-effects">
          <summary>{"Exterior building lights & effects"} ({props.selected.decorEffects.length})</summary>
          <p className="text-[11px] text-amber-100/65">Facade lamps follow the outdoor day/night cycle and move with the building.</p>
          <WorldDecorEffectEditor key={props.selected.id} imageUrl={currentAsset.imageUrl}
            effects={props.selected.decorEffects} disabled={busy}
            onChange={effects => void patchSelected({ decorEffects: effects })}/>
        </details>}
        {currentAsset && <details className={disclosure} data-testid="world-edit-building-doors">
          <summary>Exterior building doors ({props.scene.placements.filter(item => worldDoorTarget(item) === props.selected!.id).length})</summary>
          <WorldBuildingDoorEditor key={props.selected.id} building={props.selected} imageUrl={currentAsset.imageUrl}
            world={props.worldSize} doors={props.scene.placements.filter(item => worldDoorTarget(item) === props.selected!.id)}
            canAdd={!!(props.selected.roomPurpose === "attraction" || buildingMiniGameActivity(props.worldId, props.selected) || currentAsset.interiorImageUrl || props.selected.legacyLocationId)} busy={busy}
            onAdd={async fit => {
              const row = await mutate("POST", "/placements", { kind: "effect", assetId: null, doorBuildingId: props.selected!.id,
                attachedDoor: true, ...fit, flipped: false, layer: 0 }) as WorldScenePlacement | null;
              if (row) queryClient.setQueryData<WorldSceneContent>(["/api/admin/world-editor", props.worldId, "scene"], current =>
                current ? { ...current, placements: [...current.placements.filter(item => item.id !== row.id), row] } : current);
              return row;
            }}
            onSave={async (id, fit) => {
              const row = await mutate("PATCH", "/placements/" + id, { attachedDoor: true, ...fit }) as WorldScenePlacement | null;
              if (row) queryClient.setQueryData<WorldSceneContent>(["/api/admin/world-editor", props.worldId, "scene"], current =>
                current ? { ...current, placements: current.placements.map(item => item.id === id ? { ...item, ...row } : item) } : current);
            }}
            onRemove={async id => {
              if (await mutate("DELETE", "/placements/" + id)) queryClient.setQueryData<WorldSceneContent>(["/api/admin/world-editor", props.worldId, "scene"], current =>
                current ? { ...current, placements: current.placements.filter(item => item.id !== id) } : current);
            }} />
        </details>}
        <div className="space-y-2" data-world-name-field>
          <label className="block space-y-1 text-xs">Building Name
            <input type="text" name="world-building-label" autoComplete="off" autoCorrect="off" spellCheck={false}
              data-world-name-input data-ios-edge-control="true"
              aria-label="Rename world building" value={buildingNameDraft}
              onChange={event => setBuildingNameDraft(event.target.value)} maxLength={80}
              disabled={busy} className={nameField}/>
          </label>
          <button type="button" className={control}
            disabled={busy || !buildingNameDraft.trim() || buildingNameDraft === currentAsset?.name}
            onClick={() => currentAsset && void mutate("PATCH", `/assets/${currentAsset.id}`,
              { name: buildingNameDraft.trim() })}>Save Name</button>
        </div>
        {currentAsset && <details className={disclosure} data-testid="world-edit-building-artwork">
          <summary>Exterior &amp; interior artwork</summary>
          <div className="space-y-2 pt-2">
          <label className="block cursor-pointer rounded-lg border border-dashed border-[#b99a4c]/65 bg-[#245037] p-2 text-center text-xs">
          Replace Building Artwork
          <input type="file" aria-label="Replace building artwork" accept={WORLD_ARTWORK_ACCEPT}
            className="sr-only" disabled={busy} onChange={event => {
              void patchArtwork(currentAsset.id, "imageData", event.target.files?.[0]);
              event.target.value = "";
            }}/>
        </label>
        {currentAsset && <label className="block cursor-pointer rounded-lg border border-dashed border-[#b99a4c]/65 bg-[#245037] p-2 text-center text-xs">
          {currentAsset.interiorImageUrl ? "Replace Daytime Interior Background" : "Upload Daytime Interior Background"}
          <input type="file" aria-label="Edit building interior image" accept={WORLD_ARTWORK_ACCEPT}
            className="sr-only" disabled={busy} onChange={event => {
              void patchArtwork(currentAsset.id, "interiorImageData", event.target.files?.[0]);
              event.target.value = "";
            }}/>
        </label>}
        {currentAsset && <div className="space-y-2 rounded-lg border border-[#b99a4c]/50 p-2 text-xs">
          <label className="block cursor-pointer rounded-lg border border-dashed border-[#b99a4c]/65 bg-[#245037] p-2 text-center">
            {currentAsset.nightInteriorImageUrl ? "Replace Nighttime Interior Background" : "Upload Nighttime Interior Background (optional)"}
            <input type="file" aria-label="Upload world nighttime interior image" accept={WORLD_ARTWORK_ACCEPT}
              className="sr-only" disabled={busy} onChange={event => {
                void patchArtwork(currentAsset.id, "nightInteriorImageData", event.target.files?.[0]);
                event.target.value = "";
              }}/>
          </label>
          {currentAsset.nightInteriorImageUrl && <button type="button" className={control}
            aria-label="Remove world nighttime interior image" disabled={busy}
            onClick={() => void mutate("PATCH", `/assets/${currentAsset.id}`, { nightInteriorImageData: null })}>
            Remove nighttime image
          </button>}
        </div>}
          </div>
        </details>}
        <WorldBuildingTypes key={props.worldId + ":" + props.selected.id} worldId={props.worldId} building={props.selected}
          busy={busy} onShopChange={checked => void patchSelected({isShop: checked})}/>
      </div>}
            {props.activeBuilding && <p className="text-xs text-amber-100/80">
              Use the on-scene controls to move, resize or flip this interior object.
            </p>}
          </>}
        </div>}

        {panel === "interior" && props.activeBuilding && <>
          <h3 className={heading}>Interior for {interiorAsset?.name}</h3>
          {interiorAsset?.interiorImageUrl ? <p className="text-xs">Tap and drag objects over the room artwork. Decorations and effects save only in this building.</p> :
            <p className="text-xs text-[#f4caa6]">Select the building in the world, then upload its Interior Background before decorating.</p>}
          <p className="text-xs">Objects: {props.scene.interiorItems.filter(item => item.buildingId === props.activeBuilding?.id).length} / 120</p>
          <div className="grid grid-cols-2 gap-1">
            {props.scene.interiorItems.filter(item => item.buildingId === props.activeBuilding?.id).map(item => <button key={item.id} className={control}
              onClick={() => { props.onSelectInterior(item.id); setPanel("selected"); }}>{item.kind} · {item.size}</button>)}
          </div>
        </>}
        </div>
      </section>
    </div>}
  </>;
}
