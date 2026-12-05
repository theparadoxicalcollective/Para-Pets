import { useWelcomeQuestContext } from "@/hooks/useWelcomeQuest";
import { useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { Move, X } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { totalXpRequiredForPlayerLevel, type PlayerProgressionResponse } from "@shared/playerProgression";
import { usePlayerPetTeam } from "@/hooks/usePlayerPetTeam";
import { cleanPetTeam, eligiblePetIds, PLAYER_PET_TEAM_MAX } from "@/lib/playerPetTeam";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import petPawIcon from "@assets/generated_images/icon_pet_placeholder.png";
import emptyPetIcon from "@assets/generated_images/nav_icon_pets.png";
import PetAnimator from "@/components/PetAnimator";
import MiniPetRenderer from "@/components/MiniPetRenderer";
import cardStarImg from "@assets/uploads/CardStar.png";
import { coverArtworkPoint, viewportPointToCoverArtwork, type ArtworkPoint, type BackdropRect, type ArtworkSize } from "@/lib/artworkCoverGeometry";
import { HOME_XP_ARC_WIDTH, HOME_XP_DEFAULT_CURVE, HOME_XP_MIN_CURVE, HOME_XP_MAX_CURVE, homeXpArcGeometry, isHomeXpAnchor, type HomeXpAnchor } from "@shared/homeXpAnchor";
import { homeAvatarPosition } from "@/lib/homeAvatarLayout";
import { homeTeamOffset, homeTeamSwipeStep, homeTeamVisualPosition } from "@/lib/homeTeamCarousel";
import "./HomePlayerHud.css";

/** Placement controls must also work immediately after a captured touch drag.
 * Some mobile browsers suppress the following synthetic click. Handle a
 * stationary touch release once, while retaining native keyboard/mouse clicks.
 */
export function HomePlacementButton({ onAction, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  onAction: () => void;
}) {
  const touch = useRef<{ id: number; x: number; y: number } | null>(null);
  const handledTouch = useRef(false);
  return <button {...props} type="button"
    onPointerDown={event => { if (event.pointerType !== "touch") handledTouch.current = false; }}
    onTouchStart={event => {
      handledTouch.current = false;
      const start = event.touches.length === 1 ? event.touches[0] : null;
      touch.current = start ? { id: start.identifier, x: start.clientX, y: start.clientY } : null;
    }}
    onTouchMove={event => {
      const start = touch.current;
      const current = event.touches.length === 1 ? event.touches[0] : null;
      if (!start || !current || start.id !== current.identifier ||
          Math.hypot(current.clientX - start.x, current.clientY - start.y) > 10) touch.current = null;
    }}
    onTouchCancel={() => { touch.current = null; handledTouch.current = true; }}
    onTouchEnd={event => {
      handledTouch.current = true;
      const start = touch.current;
      touch.current = null;
      const end = start && Array.from(event.changedTouches).find(item => item.identifier === start.id);
      if (!start || !end || props.disabled ||
          Math.hypot(end.clientX - start.x, end.clientY - start.y) > 10) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (end.clientX < rect.left || end.clientX > rect.right ||
          end.clientY < rect.top || end.clientY > rect.bottom) return;
      // Cancel the compatibility click before changing the toolbar's buttons.
      event.preventDefault();
      onAction();
    }}
    onClick={event => {
      if (event.detail !== 0 && handledTouch.current) return;
      onAction();
    }} />;
}

export interface HomeHudPet {
  inventoryId: string;
  name: string;
  petNickname: string | null;
  type: string;
  isHatched: boolean;
  rarity?: number | null;
  isListed?: boolean;
  petTemplateId?: string | null;
  isEvolved?: boolean;
  petLevel?: number | null;
  imageUrl: string | null;
  hatchedImageUrl: string | null;
}

export async function fetchHomePlayerProgression(signal?: AbortSignal): Promise<PlayerProgressionResponse> {
  const response = await fetch("/api/player/progression", { credentials: "include", signal, cache: "no-store" });
  if (!response.ok) throw new Error("Could not load your player level");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" ||
      !("level" in data) || !Number.isSafeInteger(data.level) || Number(data.level) < 1 ||
      !("totalXp" in data) || !Number.isSafeInteger(data.totalXp) || Number(data.totalXp) < 0) {
    // Never unmount Home or its quest/menu controls on a malformed response.
    throw new Error("Player progression response was invalid");
  }
  return data as PlayerProgressionResponse;
}

/**
 * Stage 09: one compact account HUD. Stage 10 will move this under the
 * assembled Home avatar and retire the active-pet nameplate, stars and menu.
 * This component never changes pet progress; the server owns the player XP curve.
 */
export default function HomePlayerHud({
  userId, username, inventory, inventoryLoading, inventoryReady, inventoryError, avatarHome = false, avatarLandmark = null, avatarXpLandmark = avatarLandmark, avatarBackdrop, avatarArtworkSize, isAdmin = false, visible = true, avatarPlacementControls, editingAvatarPlacement = false,
}: {
  userId: string;
  username: string;
  inventory: readonly HomeHudPet[];
  inventoryLoading: boolean;
  /** Only a successful /api/inventory read authorizes roster edits. */
  inventoryReady: boolean;
  inventoryError: boolean;
  /** The Pet Menu has moved into Bag; release its old bottom clearance. */
  avatarHome?: boolean;
  /** Same world-artwork point and backdrop as HomeAvatarStage. */
  avatarLandmark?: ArtworkPoint | null;
  /** The bar retains its own saved/default position while the actor is moved. */
  avatarXpLandmark?: ArtworkPoint | null;
  avatarPlacementControls?: ReactNode;
  editingAvatarPlacement?: boolean;
  avatarBackdrop?: BackdropRect;
  avatarArtworkSize?: ArtworkSize;
  isAdmin?: boolean;
  visible?: boolean;
}) {
  const welcomeQuest=useWelcomeQuestContext();
  const welcomeStarter=welcomeQuest?.active&&welcomeQuest.view?.progress?.stage==="equip"
    ? welcomeQuest.view.progress.starterInventoryId : null;
  const [pickerSlot, setPickerSlot] = useState<number | null>(null);
  const cache = useQueryClient();
  const [curveControlsOpen, setCurveControlsOpen] = useState(false);
  const [anchorSaving, setAnchorSaving] = useState(false);
  const [anchorError, setAnchorError] = useState<string | null>(null);
  const [curvePreview, setCurvePreview] = useState<number | null>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const [xpPlacementDraft, setXpPlacementDraft] = useState<HomeXpAnchor | null>(null);
  const xpDrag = useRef<{ pointerId: number; startX: number; startY: number; point: ArtworkPoint } | null>(null);
  // Carousel rotation changes only presentation. Actual team slot IDs are
  // unchanged, so roster editing and PvP/Raid persistence remain intact.
  const [teamOffset, setTeamOffset] = useState(0);
  const teamSwipe = useRef<{ pointerId: number; startX: number; startY: number;
    moved: boolean } | null>(null);
  const suppressTeamClick = useRef(false);
  const anchorQuery = useQuery<{ anchor: HomeXpAnchor | null }>({
    queryKey: ["/api/settings/home-xp-anchor"],
    enabled: avatarHome,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/settings/home-xp-anchor", { credentials: "include", signal });
      if (!response.ok) throw new Error("Could not load Home XP layout");
      const data = await response.json();
      if (data?.anchor !== null && !isHomeXpAnchor(data?.anchor)) throw new Error("Invalid Home XP position");
      return { anchor: data.anchor };
    },
    staleTime: 60_000,
  });
  const progression = useQuery<PlayerProgressionResponse>({
    queryKey: ["/api/player/progression", userId],
    queryFn: ({ signal }) => fetchHomePlayerProgression(signal),
    enabled: !!userId,
    staleTime: 30_000,
    refetchOnMount: "always",
  });
  const {
    selectedPetIds, isReady, isLoading, isSaving, saveError, saveTeam,
  } = usePlayerPetTeam(userId);
  const eligibleIds = useMemo(() => eligiblePetIds(inventory), [inventory]);
  const petsById = useMemo(() => new Map(inventory
    .filter(item => item.type === "pet")
    .map(item => [item.inventoryId, item])), [inventory]);
  const petsToChoose = useMemo(() => inventory
    .filter(item => eligibleIds.includes(item.inventoryId)), [inventory, eligibleIds]);

  // A profile change or a navigation opening must never leave a picker over
  // another account's Home or the main navigation.
  useEffect(() => {
    setPickerSlot(null);
    setCurveControlsOpen(false);
    setAnchorError(null);
    setCurvePreview(null);
    setXpPlacementDraft(null);
    xpDrag.current = null;
    setTeamOffset(0);
    teamSwipe.current = null;
    suppressTeamClick.current = false;
  }, [userId]);
  useEffect(() => { if (!inventoryReady) setPickerSlot(null); }, [inventoryReady]);
  useEffect(() => {
    if (!visible || !isAdmin) {
      setXpPlacementDraft(null);
      setCurveControlsOpen(false);
      setCurvePreview(null);
      xpDrag.current = null;
    }
  }, [visible, isAdmin]);
  useEffect(() => {
    const dismiss = () => setPickerSlot(null);
    window.addEventListener("para-pets:main-nav-open", dismiss);
    return () => window.removeEventListener("para-pets:main-nav-open", dismiss);
  }, []);

  if (!visible) return null;

  const avatarPosition = avatarHome && avatarBackdrop
    ? homeAvatarPosition(avatarLandmark, avatarBackdrop) : null;
  const defaultXpPosition = avatarHome && avatarBackdrop
    ? homeAvatarPosition(avatarXpLandmark, avatarBackdrop) : null;
  // Use the saved artwork point unless the admin is previewing an explicit move.
  const savedAnchor = anchorQuery.data?.anchor ?? null;
  const movingXp = avatarHome && isAdmin && xpPlacementDraft !== null && !editingAvatarPlacement;
  const effectiveAnchor = movingXp ? xpPlacementDraft : savedAnchor;
  const curveDepth = curvePreview ?? effectiveAnchor?.curveDepth ?? HOME_XP_DEFAULT_CURVE;
  const xpArc = homeXpArcGeometry(curveDepth);
  // Project a saved admin position from the background's intrinsic image,
  // using the SAME cover geometry as the Home avatar's stone platform.
  const projectedAnchor = effectiveAnchor && avatarBackdrop && avatarArtworkSize
    ? coverArtworkPoint(avatarArtworkSize, avatarBackdrop, {
        x: avatarArtworkSize.width * effectiveAnchor.xPct,
        y: avatarArtworkSize.height * effectiveAnchor.yPct,
      }) : null;
  const artworkScale = avatarBackdrop && avatarArtworkSize?.width && avatarArtworkSize.height
    ? Math.max(avatarBackdrop.width / avatarArtworkSize.width,
      avatarBackdrop.height / avatarArtworkSize.height) : null;
  const xpWidth = avatarBackdrop && artworkScale
    ? Math.min(avatarBackdrop.width - 48, avatarBackdrop.height <= 690 ? 220 : 412,
        Math.max(230, Math.round(700 * artworkScale)))
    : null;
  const xpHeight = xpWidth ? xpWidth * xpArc.viewHeight / HOME_XP_ARC_WIDTH : 0;
  // Keep the saved bar on screen when the background is cropped on a different device.
  const clampXpPoint = (point: ArtworkPoint): ArtworkPoint => {
    if (!avatarBackdrop || !xpWidth) return point;
    const { left, top, width, height } = avatarBackdrop;
    const halfWidth = Math.min(width / 2, Math.max(xpWidth / 2 + 4, 112));
    const maxY = Math.max(0, height - xpHeight - 8);
    // Leave the safe-area header and the toolbar above the bar reachable.
    const minY = Math.min(165, maxY);
    return {
      x: left + Math.max(halfWidth, Math.min(width - halfWidth, point.x - left)),
      y: top + Math.max(minY, Math.min(maxY, point.y - top)),
    };
  };
  const displayAnchor = projectedAnchor ? clampXpPoint(projectedAnchor) : null;
  const defaultXpOffset = avatarBackdrop && avatarBackdrop.height <= 690 ? 98 : 118;
  const avatarLayoutStyle = avatarPosition ? {
    "--home-avatar-x": avatarPosition.x !== null ? `${avatarPosition.x}px` : "50%",
    "--home-avatar-standing-y": avatarPosition.standingY !== null
      ? `${avatarPosition.standingY}px` : "min(47.5dvh, calc(100dvh - 228px))",
    "--home-xp-art-width": xpWidth ? `${xpWidth}px` : "275px",
    ...(displayAnchor && avatarBackdrop ? {
      "--home-xp-x": `${displayAnchor.x - avatarBackdrop.left}px`,
      "--home-xp-y": `${displayAnchor.y - avatarBackdrop.top}px`,
    } : defaultXpPosition?.x != null && defaultXpPosition.standingY != null && avatarBackdrop ? {
      "--home-xp-x": `${defaultXpPosition.x}px`,
      "--home-xp-y": `${Math.min(defaultXpPosition.standingY + defaultXpOffset, avatarBackdrop.height - xpHeight - 8)}px`,
    } : {}),
  } as CSSProperties : undefined;

  // Admin-only preview. The same existing setting stores both position and
  // curvature; dragging never writes until Save is explicitly selected.
  const saveXpAnchor = async (next: HomeXpAnchor | null) => {
    if (!isAdmin || anchorSaving) return;
    setAnchorSaving(true);
    setAnchorError(null);
    try {
      await cache.cancelQueries({ queryKey: ["/api/settings/home-xp-anchor"] });
      const response = await apiRequest("PUT", "/api/admin/settings/home-xp-anchor", { anchor: next });
      const saved = await response.json() as { anchor: HomeXpAnchor | null };
      if (saved.anchor !== null && !isHomeXpAnchor(saved.anchor)) throw new Error("Invalid saved XP position");
      cache.setQueryData(["/api/settings/home-xp-anchor"], saved);
      setCurvePreview(null);
      setXpPlacementDraft(null);
    } catch {
      setCurvePreview(null);
      setAnchorError("XP layout not saved. Try again.");
    } finally {
      setAnchorSaving(false);
    }
  };
  const xpAnchorAt = (point: ArtworkPoint): HomeXpAnchor | null => {
    if (!avatarArtworkSize || !avatarBackdrop) return null;
    const intrinsic = viewportPointToCoverArtwork(avatarArtworkSize, avatarBackdrop, clampXpPoint(point));
    if (!intrinsic) return null;
    return {
      xPct: Math.max(0, Math.min(1, intrinsic.x / avatarArtworkSize.width)),
      yPct: Math.max(0, Math.min(1, intrinsic.y / avatarArtworkSize.height)),
      ...(effectiveAnchor?.curveDepth !== undefined ? { curveDepth: effectiveAnchor.curveDepth } : {}),
    };
  };
  const currentXpPoint = (): ArtworkPoint | null => {
    const rect = progressRef.current?.getBoundingClientRect();
    return rect ? { x: rect.left + rect.width / 2, y: rect.top } : null;
  };
  const beginXpPlacement = () => {
    if (!isAdmin || anchorSaving || editingAvatarPlacement || anchorQuery.isPending) return;
    if (anchorQuery.isError) { void anchorQuery.refetch(); return; }
    const point = currentXpPoint();
    const next = point && xpAnchorAt(point);
    if (!next) return;
    setCurveControlsOpen(false);
    setCurvePreview(null);
    setAnchorError(null);
    setXpPlacementDraft(next);
  };
  const cancelXpPlacement = () => {
    xpDrag.current = null;
    setXpPlacementDraft(null);
    setAnchorError(null);
  };
  const previewXpPoint = (point: ArtworkPoint) => {
    if (!movingXp || anchorSaving) return;
    const next = xpAnchorAt(point);
    if (next) setXpPlacementDraft(next);
  };
  const startXpDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!movingXp || anchorSaving || !event.isPrimary ||
      (event.pointerType === "mouse" && event.button !== 0)) return;
    const point = currentXpPoint();
    if (!point) return;
    xpDrag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, point };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveXpDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = xpDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    previewXpPoint({ x: drag.point.x + event.clientX - drag.startX, y: drag.point.y + event.clientY - drag.startY });
  };
  const finishXpDrag = (event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
    if (xpDrag.current?.pointerId !== event.pointerId) return;
    if (!cancelled) moveXpDrag(event);
    xpDrag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const saveXpCurve = (depth: number) => {
    if (!isAdmin || !avatarBackdrop || !avatarArtworkSize || anchorSaving || movingXp || anchorQuery.isPending || anchorQuery.isError) return;
    // A first curve adjustment uses the exact on-screen bar position, then
    // saves it using the same artwork-relative model as Move XP.
    let base = effectiveAnchor;
    if (!base) {
      const point = currentXpPoint();
      base = point && xpAnchorAt(point);
      if (!base) return;
    }
    void saveXpAnchor({ ...base, curveDepth: depth });
  };
  // Capture on the actual pet button as soon as contact starts. Waiting for
  // a 38px drag before capturing let Safari cancel or redirect the gesture,
  // making the five-pet carousel seem unresponsive to hold-and-swipe.
  const beginTeamSwipe = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (welcomeStarter) return;
    if (!avatarHome || pickerSlot !== null || !event.isPrimary ||
        (event.pointerType === "mouse" && event.button !== 0)) return;
    suppressTeamClick.current = false;
    teamSwipe.current = {
      pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false,
    };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
  };
  const moveTeamSwipe = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = teamSwipe.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) >= 10) drag.moved = true;
    if (drag.moved) event.preventDefault();
  };
  const finishTeamSwipe = (event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
    const drag = teamSwipe.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    teamSwipe.current = null;
    const step = homeTeamSwipeStep(event.clientX - drag.startX,
      event.clientY - drag.startY);
    if (drag.moved || step !== 0) {
      // Consume only the synthetic click belonging to this drag. Clearing it
      // on the next pointer-down means a quick subsequent tap still works.
      suppressTeamClick.current = true;
      if (!cancelled && step !== 0) {
        setTeamOffset(previous => homeTeamOffset(previous + step));
      }
      event.stopPropagation();
    }
  };

  const changePet = (inventoryId: string | null) => {
    if (welcomeStarter && inventoryId !== welcomeStarter) return;
    if (pickerSlot === null || !isReady || isSaving || inventoryLoading || !inventoryReady) return;
    if (inventoryId && !eligibleIds.includes(inventoryId)) return;
    const current = [...selectedPetIds];
    if (inventoryId && current.some((id, index) => id === inventoryId && index !== pickerSlot)) return;
    if (inventoryId === null) {
      if (pickerSlot >= current.length) return;
      current.splice(pickerSlot, 1);
    } else if (pickerSlot >= current.length) {
      current.push(inventoryId);
    } else {
      current[pickerSlot] = inventoryId;
    }
    // Purge unavailable pets only as part of an explicit player-requested edit;
    // never silently rewrite the persisted PvP/Raid roster on initial load.
    const next = cleanPetTeam(current, eligibleIds);
    if (welcomeStarter) {
      // Keep the chosen pet visually centered even when the roster is compact
      // (the first owned companion is saved at index zero, not index two).
      if (saveTeam(next)) {
        const index=next.indexOf(welcomeStarter);
        if(index>=0)setTeamOffset(homeTeamOffset(index-2));
        setPickerSlot(null);
      }
    } else if (saveTeam(next)) setPickerSlot(null);
  };

  const player = progression.data;
  const levelStartXp = player ? totalXpRequiredForPlayerLevel(player.level) : 0;
  const levelTargetXp = player?.nextLevelTotalXp ?? null;
  const xpEarnedThisLevel = player ? Math.max(0, (player.cycleXp ?? player.totalXp) - levelStartXp) : 0;
  const xpNeededThisLevel = levelTargetXp === null ? null : Math.max(1, levelTargetXp - levelStartXp);
  const xpFillPct = !player ? null : xpNeededThisLevel === null
    ? 100 : Math.min(100, (xpEarnedThisLevel / xpNeededThisLevel) * 100);
  const xpProgressLabel = !player ? "Player experience unavailable" : xpNeededThisLevel === null
    ? (player.canElevate ? "Level 100 complete; Seer Elevation coming later" : "Five-star Level 100 reached: maximum player progression")
    : `Level ${player.level}: ${xpEarnedThisLevel} of ${xpNeededThisLevel} XP toward Level ${player.level + 1}`;
  return (
    <div className={avatarHome ? "home-player-hud home-player-hud--avatar-home" : "home-player-hud"}
      style={avatarLayoutStyle} data-testid="home-player-hud" data-coordinate-owner="viewport">
      <div className="home-player-hud__stars" data-testid="home-player-empty-stars"
        aria-label={`${player?.stars ?? 1} of 5 player stars earned`} role="img">
        {Array.from({ length: 5 }, (_, i) => (
          <img key={i} src={cardStarImg} alt="" draggable={false}
            className={i < (player?.stars ?? 1) ? "home-player-hud__star--earned" : undefined}
            style={{ transform: `translateY(${(1 - Math.pow((i - 2) / 2, 2)) * (avatarHome ? 14 : -14)}px) rotate(${(i - 2) * (avatarHome ? -6 : 9)}deg)` }} />
        ))}
      </div>
      <div className={`home-player-hud__progress${movingXp ? " home-player-hud__progress--moving" : ""}`}
        aria-label="Player level and experience" ref={progressRef}>
        {avatarHome && isAdmin && (
          <div className="home-player-hud__xp-admin-tools" data-testid="home-xp-admin-tools">
            {!movingXp && avatarPlacementControls}
            {movingXp ? <>
              <HomePlacementButton data-testid="button-home-save-xp-position" disabled={anchorSaving}
                onAction={() => { if (xpPlacementDraft) void saveXpAnchor(xpPlacementDraft); }}>
                {anchorSaving ? "Saving…" : "Save XP Position"}
              </HomePlacementButton>
              <HomePlacementButton data-testid="button-home-cancel-xp-position" disabled={anchorSaving}
                onAction={cancelXpPlacement}>Cancel</HomePlacementButton>
            </> : !editingAvatarPlacement && <>
            <HomePlacementButton data-testid="button-home-adjust-xp"
              disabled={anchorSaving || anchorQuery.isPending || !avatarArtworkSize?.width || !avatarBackdrop?.width}
              onAction={beginXpPlacement}>{anchorQuery.isError ? "Retry XP" : "Move XP"}</HomePlacementButton>
            <HomePlacementButton data-testid="button-home-edit-xp-curve"
              aria-expanded={curveControlsOpen} disabled={anchorSaving || anchorQuery.isPending || anchorQuery.isError}
              onAction={() => { setCurveControlsOpen(open => !open); setAnchorError(null); }}>
              {curveControlsOpen ? "Done" : "XP Curve"}
            </HomePlacementButton>
            {curveControlsOpen && <label className="home-player-hud__xp-curve-control" htmlFor="home-xp-curve">
              Curve (flat to deep)
              <input id="home-xp-curve" data-testid="input-home-xp-curve" type="range"
                min={HOME_XP_MIN_CURVE} max={HOME_XP_MAX_CURVE} step={5}
                value={curveDepth} disabled={anchorSaving}
                onChange={event => setCurvePreview(Number(event.currentTarget.value))}
                onPointerUp={event => saveXpCurve(Number(event.currentTarget.value))}
                onKeyUp={event => {
                  if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(event.key))
                    saveXpCurve(Number(event.currentTarget.value));
                }} />
            </label>}
            </>}
            {(anchorSaving || anchorError) && <span role="status">{anchorSaving ? "Saving…" : anchorError}</span>}
          </div>
        )}
        {!avatarHome && (
          <div className="home-player-hud__progress-heading">
            <span data-testid="home-player-name" className="home-player-hud__name" title={username}>{username}</span>
            <span data-testid="home-player-level" className="home-player-hud__level">
              {player ? `LV ${player.level}` : progression.isError ? "Level unavailable" : "LV …"}
            </span>
          </div>
        )}
        <div className="home-player-hud__xp-row">
          <div data-testid="home-player-xp-track"
            className={`home-player-hud__xp-track ${player ? "home-player-hud__xp-track--ready" : ""}`}
            role="progressbar" aria-label={xpProgressLabel}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={xpFillPct === null ? undefined : Math.round(xpFillPct)}
            title={xpProgressLabel}>
            {avatarHome ? (
              <svg className="home-player-hud__xp-arc"
                viewBox={`0 0 ${HOME_XP_ARC_WIDTH} ${xpArc.viewHeight}`}
                preserveAspectRatio="xMidYMin meet" aria-hidden="true">
                <defs>
                  <path id="home-player-level-curve" d={xpArc.levelPath} />
                  {/* Static metallic highlights give the earned portion a shimmer
                      without a continuously animating effect on mobile. */}
                  <linearGradient id="home-player-xp-gold" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#d6a348" />
                    <stop offset="18%" stopColor="#fff2b6" />
                    <stop offset="40%" stopColor="#dfb14c" />
                    <stop offset="62%" stopColor="#fff5bf" />
                    <stop offset="82%" stopColor="#cc9037" />
                    <stop offset="100%" stopColor="#ffe4a0" />
                  </linearGradient>
                </defs>
                {/* One rounded groove shared by rim, channel and XP fill. */}
                <path className="home-player-hud__xp-arc-shadow" d={xpArc.path} />
                <path className="home-player-hud__xp-arc-rim" d={xpArc.path} />
                <path className="home-player-hud__xp-arc-track" d={xpArc.path} />
                {xpFillPct !== null && xpFillPct > 0 && (
                  <path className="home-player-hud__xp-arc-fill"
                    data-testid="home-player-xp-fill" d={xpArc.path}
                    pathLength={100} strokeDasharray="100 100"
                    strokeDashoffset={100 - xpFillPct} />
                )}
                <text data-testid="home-player-level" className="home-player-hud__level-curved"
                  textAnchor="middle">
                  <textPath href="#home-player-level-curve" startOffset="50%">
                    {player ? `Lvl ${player.level}` : progression.isError ? "Level unavailable" : "Lvl …"}
                  </textPath>
                </text>
              </svg>
            ) : <span aria-hidden="true" style={xpFillPct === null ? undefined : { width: `${xpFillPct}%` }} />}
          </div>
          {!avatarHome && <span data-testid="home-player-total-xp" className="home-player-hud__xp-text"
            title={player ? `${player.totalXp.toLocaleString()} lifetime player XP` : undefined}>
            {player ? `${(player.cycleXp ?? player.totalXp).toLocaleString()} XP`
              : progression.isError ? "XP unavailable" : "Loading XP"}
          </span>}
        </div>
        {movingXp && <button type="button" className="home-player-hud__xp-move-handle"
          data-testid="home-xp-placement-handle" aria-label="Drag level bar, or use arrow keys"
          disabled={anchorSaving} onPointerDown={startXpDrag} onPointerMove={moveXpDrag}
          onPointerUp={event => finishXpDrag(event)} onPointerCancel={event => finishXpDrag(event, true)}
          onLostPointerCapture={event => finishXpDrag(event, true)}
          onKeyDown={event => {
            const offset = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[event.key];
            const point = currentXpPoint();
            if (!offset || !point) return;
            event.preventDefault();
            previewXpPoint({ x: point.x + offset[0], y: point.y + offset[1] });
          }}>
          <span><Move size={15} aria-hidden="true" /> Drag level bar</span>
        </button>}
      </div>

      <div className="home-player-hud__party-panel">
      <div className="home-player-hud__team" aria-label="Your five companion team slots. Hold and swipe a pet left or right to rotate."
        data-testid="home-player-team-slots" tabIndex={avatarHome ? 0 : undefined}
        onKeyDown={event => {
          if (welcomeStarter || !avatarHome || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
          event.preventDefault();
          setTeamOffset(previous => homeTeamOffset(previous + (event.key === "ArrowLeft" ? -1 : 1)));
        }}>
        {/* Ground ovals are visual stations, independent of rotating pet
            buttons. They never move when a player drags left or right. */}
        {avatarHome && Array.from({ length: PLAYER_PET_TEAM_MAX }, (_, position) => (
          <span key={position} aria-hidden="true"
            className={`home-player-hud__slot-ground home-player-hud__slot-ground--position-${position}`}
            data-testid={`home-player-team-ground-${position}`} />
        ))}
        {Array.from({ length: PLAYER_PET_TEAM_MAX }, (_, index) => {
          const id = selectedPetIds[index];
          const visualPosition = avatarHome ? homeTeamVisualPosition(index, teamOffset) : index;
          const pet = id ? petsById.get(id) : undefined;
          const name = pet?.petNickname || pet?.name || (id ? "Unavailable companion" : `Empty slot ${index + 1}`);
          const image = pet?.hatchedImageUrl || pet?.imageUrl;
          const rarity = pet && typeof pet.rarity === "number" && Number.isFinite(pet.rarity)
            ? Math.max(0, Math.min(5, Math.trunc(pet.rarity ?? 0))) : 0;
          return (
            <button key={index} type="button"
              data-testid={`home-player-team-slot-${index + 1}`}
              className={`home-player-hud__slot ${pet ? "home-player-hud__slot--occupied" : "home-player-hud__slot--vacant"}${pet?.petTemplateId && avatarHome ? " home-player-hud__slot--templated" : ""}${avatarHome ? " home-player-hud__slot--position-" + visualPosition : ""}`}
              data-visual-position={visualPosition}
              disabled={!isReady || isSaving || inventoryLoading || !inventoryReady || (!!welcomeStarter && visualPosition!==2)}
              aria-label={`Team slot ${index + 1}: ${name}. Open pet inventory`}
              title={name}
              onPointerDown={beginTeamSwipe}
              onPointerMove={moveTeamSwipe}
              onPointerUp={event => finishTeamSwipe(event)}
              onPointerCancel={event => finishTeamSwipe(event, true)}
              onLostPointerCapture={event => finishTeamSwipe(event, true)}
              onClick={event => {
                if (suppressTeamClick.current && event.detail !== 0) {
                  suppressTeamClick.current = false;
                  return;
                }
                suppressTeamClick.current = false;
                setPickerSlot(index);
              }}>
              {id && pet ? (
                <span className="home-player-hud__slot-portrait" data-testid={`home-player-team-art-${index + 1}`}>
                  <img className="home-player-hud__fallback-pet"
                    src={image || petPawIcon} alt="" draggable={false} />
                  {pet.petTemplateId && (
                    <span className="home-player-hud__pet-renderer"
                      data-testid={`home-player-team-composite-${index + 1}`}>
                      {/* Keep small Home pets in the built-in calm House idle:
                          blinking and gentle ear/tail/wing motion, without the
                          full-size body/head translation that makes a deer
                          appear to lurch. Other pages retain regular idle. */}
                      <PetAnimator petTemplateId={pet.petTemplateId}
                        petInventoryId={pet.inventoryId}
                        artworkForm={pet.isEvolved ? "evolution" : undefined}
                        mode="house" lowMemory size={58}
                        fillContainer fitVisible={avatarHome}
                        preciseLowMemoryFit={avatarHome} view="front" />
                    </span>
                  )}
                  <span className="home-player-hud__mini-companion"
                    data-testid={`home-player-team-mini-${index + 1}`}>
                    <MiniPetRenderer petInventoryId={pet.inventoryId} animated />
                  </span>
                </span>
              ) : (
                <span className="home-player-hud__slot-placeholder" aria-hidden="true">
                  <img src={emptyPetIcon} alt="" draggable={false} />
                  <span className="home-player-hud__slot-empty-label">{id ? "!" : "+"}</span>
                </span>
              )}
              {rarity > 0 && (
                <span className="home-player-hud__slot-stars"
                  aria-hidden="true" data-testid={`home-player-team-stars-${index + 1}`}>
                  {Array.from({ length: rarity }, (_, starIndex) => (
                    <img key={starIndex} src={cardStarImg} alt="" draggable={false}
                      style={avatarHome ? undefined : { transform: `translateY(${Math.abs(starIndex - (rarity - 1) / 2) * 3}px) rotate(${(starIndex - (rarity - 1) / 2) * 11}deg)` }} />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="home-player-hud__status" role="status">
        {inventoryError ? <span role="alert">Pet inventory could not load. Your saved team is safe; reopen Home to retry.</span> :
          saveError ? <span role="alert">{saveError} Choose a pet to retry.</span> :
          isSaving ? "Saving your team…" :
          isLoading || inventoryLoading || !inventoryReady ? "Loading your team…" : avatarHome ? null : "Tap a portrait to edit your team"}
      </div>
      </div>

      {pickerSlot !== null && (
        <ViewportModalPortal>
        <div data-testid="home-player-team-picker" className="home-player-hud__picker"
          role="presentation" onClick={() => setPickerSlot(null)}>
          <section role="dialog" aria-modal="true" aria-label={`Choose companion for slot ${pickerSlot + 1}`}
            className="home-player-hud__picker-sheet" onClick={event => event.stopPropagation()}>
            <div className="home-player-hud__picker-heading">
              <div>
                <h2>Your Pets</h2>
                <p>Choose a pet for this spot</p>
              </div>
              <button type="button" aria-label="Close team picker" onClick={() => setPickerSlot(null)}>
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="home-player-hud__picker-list">
              {petsToChoose.length === 0 && (
                <p className="home-player-hud__no-pets">
                  {inventoryLoading ? "Loading your companions…" : "No available hatched pets. Hatch a pet in your inventory first."}
                </p>
              )}
              {petsToChoose.filter(pet=>!welcomeStarter||pet.inventoryId===welcomeStarter).map(pet => {
                const alreadyInOtherSlot = selectedPetIds.some((id, i) =>
                  id === pet.inventoryId && i !== pickerSlot);
                const selected = selectedPetIds[pickerSlot] === pet.inventoryId;
                const stars = typeof pet.rarity === "number" && Number.isFinite(pet.rarity)
                  ? Math.max(0, Math.min(5, Math.trunc(pet.rarity))) : 0;
                const level = typeof pet.petLevel === "number" && Number.isFinite(pet.petLevel)
                  ? Math.max(1, Math.trunc(pet.petLevel)) : null;
                return (
                  <button key={pet.inventoryId} type="button"
                    data-testid={`home-player-picker-pet-${pet.inventoryId}`}
                    className="home-player-hud__picker-pet"
                    disabled={alreadyInOtherSlot || !isReady || isSaving}
                    onClick={() => changePet(pet.inventoryId)}>
                    <img src={pet.hatchedImageUrl || pet.imageUrl || petPawIcon} alt="" draggable={false} />
                    <span className="home-player-hud__picker-name">{pet.petNickname || pet.name}</span>
                    <span className="home-player-hud__picker-rarity" role="img"
                      aria-label={`${stars} star${stars === 1 ? "" : "s"}`}>
                      {Array.from({ length: stars }, (_, i) => (
                        <img key={i} src={cardStarImg} alt="" draggable={false} />
                      ))}
                    </span>
                    <span className="home-player-hud__picker-level">{level === null ? "Level —" : `Lvl ${level}`}</span>
                    <small>{alreadyInOtherSlot ? "On team" : selected ? "Selected" : "Choose"}</small>
                  </button>
                );
              })}
            </div>
            {!welcomeStarter && pickerSlot < selectedPetIds.length && (
              <button type="button" data-testid="home-player-team-remove"
                className="home-player-hud__remove" disabled={!isReady || isSaving}
                onClick={() => changePet(null)}>Remove from team</button>
            )}
          </section>
        </div>
        </ViewportModalPortal>
      )}
    </div>
  );
}
