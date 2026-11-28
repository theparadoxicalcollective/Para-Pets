import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { clientPointInStageElement } from "@/lib/stage";
import { AQUARIUM_STEP_MS, aquariumFishSize, confineAquariumFish, makeSwimmer, stepAquariumFish, type AqFishEntry, type SwimmingFish } from "@/lib/aquariumFishMotion";
import { fishArtFacingScale, isBottomFish } from "@/lib/fishSwimMotion";
import aquariumBg from "@assets/bg_aquarium.png";
import bayouAquariumBg from "@assets/C98FF13A-0E53-4BA8-9036-24139DA75818_1783394294636.png";
import volcanicAquariumBg from "@assets/731E39C0-FA17-469A-BD4E-7DCAF0456B7A_1783402475912.png";
import lockIcon from "@assets/Photoroom_20260706_104316_PM_1783395823714.png";
import coinIcon from "@assets/icon_coin.webp";
import fishInvIconPH from "@assets/icon_fish_inventory.png";

interface AqCaughtFish {
  id: string;
  shopItemId: string;
  caughtAt: string;
  inAquarium: boolean;
  aquariumSlot: string;
  item: { id: string; name: string; imageUrl: string | null; starRarity: number | null; facingDirection: string | null; fishSwimZone?: string | null; hasParts?: boolean; isSeaAnimal?: boolean } | null;
}

const EMPTY_FISH: AqCaughtFish[] = [];
const AQ_MAX = 30;
const AQ_TEAL = "#5eead4";
const BAYOU_PRICE = 20000;
const VOLCANIC_PRICE = 25000;

type AquariumSlot = "main" | "bayou" | "volcanic";

const AQUARIUM_CONFIG: Record<"bayou" | "volcanic", { label: string; price: number; bg: string; desc: string }> = {
  bayou:    { label: "Bayou Aquarium",    price: BAYOU_PRICE,    bg: bayouAquariumBg,    desc: "A murky second tank — 30 fish capacity" },
  volcanic: { label: "Volcanic Aquarium", price: VOLCANIC_PRICE, bg: volcanicAquariumBg, desc: "A smoldering deep-sea tank — 30 fish capacity" },
};

const FISH_PARTS_CANVAS = 500;
const FISH_RENDER_SIZE = 220;

const FISH_PART_ANIM: Record<string, { anim: string; duration: string; origin: string }> = {
  tail:           { anim: "fishTailWag",    duration: "0.55s", origin: "15% 50%" },
  top_fin:        { anim: "fishTopFinSway", duration: "2.6s",  origin: "50% 95%" },
  side_fin:       { anim: "fishSideFin",    duration: "3.2s",  origin: "10% 50%" },
  bottom_fin_1:   { anim: "fishFinDown",    duration: "1.4s",  origin: "50% 5%"  },
  bottom_fin_2:   { anim: "fishFinDown",    duration: "1.6s",  origin: "50% 5%"  },
  bottom_fin:     { anim: "fishFinDown",    duration: "1.4s",  origin: "50% 5%"  },
  head_fin:       { anim: "fishHeadFin",    duration: "1.8s",  origin: "50% 50%" },
  front_arm:      { anim: "fishLimbSwayA",  duration: "1.7s",  origin: "50% 0%"  },
  front_leg:      { anim: "fishLimbSwayB",  duration: "1.9s",  origin: "50% 0%"  },
  back_arm:       { anim: "fishLimbSwayA",  duration: "2.1s",  origin: "50% 0%"  },
  back_leg:       { anim: "fishLimbSwayB",  duration: "2.3s",  origin: "50% 0%"  },
  tail_1:         { anim: "fishTailSegA",   duration: "1.8s",  origin: "50% 0%"  },
  tail_2:         { anim: "fishTailSegB",   duration: "2.0s",  origin: "50% 0%"  },
  tail_3:         { anim: "fishTailSegA",   duration: "2.4s",  origin: "50% 0%"  },
  eyes_open:      { anim: "fishBlink",      duration: "3.4s",  origin: "50% 50%" },
};

const FISH_LAYER_ORDER_NORMAL: Record<string, number> = {
  tail: 1, body: 2, bottom_fin_2: 3, bottom_fin_1: 4, bottom_fin: 4,
  accessory: 5, side_fin: 6, top_fin: 7, head: 8, eyes_open: 9, head_accessory: 10, head_fin: 9,
};
const FISH_LAYER_ORDER_SEA_ANIMAL: Record<string, number> = {
  tail_3: 1, tail_2: 2, tail_1: 3, back_accessory: 4, back_leg: 5, back_arm: 6,
  body: 7, front_leg: 8, front_arm: 9, head: 10, eyes_open: 11, head_accessory: 12, tail: 1,
};
const fishEffectiveZ = (partType: string, fallbackZ: number, isSeaAnimal: boolean): number => {
  const table = isSeaAnimal ? FISH_LAYER_ORDER_SEA_ANIMAL : FISH_LAYER_ORDER_NORMAL;
  return table[partType] ?? fallbackZ;
};

interface FishPartData {
  id: string;
  partType: string;
  imageUrl: string;
  posX: number;
  posY: number;
  width: number;
  height: number;
  zIndex: number;
}

const FishPartsView = React.memo(function FishPartsView({ fishItemId, size, isSeaAnimal }: { fishItemId: string; size: number; isSeaAnimal: boolean }) {
  const { data: parts = [] } = useQuery<FishPartData[]>({
    queryKey: ["/api/fish-parts", fishItemId],
    queryFn: async () => {
      const res = await fetch(`/api/fish-parts/${fishItemId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load fish parts");
      return res.json();
    },
    staleTime: Infinity,
  });

  const scale = size / FISH_RENDER_SIZE;

  return (
    <div style={{ position: "relative", width: size, height: size, overflow: "visible", transform: "scaleX(var(--aquarium-fish-facing, 1))" }}>
      <div style={{ position: "absolute", top: 0, left: 0, width: FISH_RENDER_SIZE, height: FISH_RENDER_SIZE, transform: `scale(${scale})`, transformOrigin: "top left" }}>
        {[...parts]
          .sort((a, b) => fishEffectiveZ(a.partType, a.zIndex, isSeaAnimal) - fishEffectiveZ(b.partType, b.zIndex, isSeaAnimal))
          .map(part => {
            const anim = FISH_PART_ANIM[part.partType];
            const layerZ = fishEffectiveZ(part.partType, part.zIndex, isSeaAnimal);
            return (
              <img
                key={part.id}
                src={part.imageUrl}
                alt={part.partType}
                draggable={false}
                style={{
                  position: "absolute",
                  left: `${(part.posX / FISH_PARTS_CANVAS) * 100}%`,
                  top: `${(part.posY / FISH_PARTS_CANVAS) * 100}%`,
                  width: `${(part.width / FISH_PARTS_CANVAS) * 100}%`,
                  height: `${(part.height / FISH_PARTS_CANVAS) * 100}%`,
                  zIndex: layerZ,
                  objectFit: "contain",
                  pointerEvents: "none",
                  userSelect: "none",
                  ...(anim ? { animation: `${anim.anim} ${anim.duration} ease-in-out infinite${part.partType === "eyes_open" ? "" : " alternate"}`, transformOrigin: anim.origin, animationPlayState: "var(--aquarium-fish-play-state, running)" } : {}),
                }}
              />
            );
          })}
      </div>
    </div>
  );
});

// Fish positions stay in the existing image-independent tank percentages.
// Only the fish layer changes transforms each frame; the aquarium UI, bag,
// bubbles, and multipart artwork no longer re-render on every simulation tick.
const AquariumSwimmers = React.memo(function AquariumSwimmers({
  entries, readOnly, onSelect,
}: { entries: AqFishEntry[]; readOnly: boolean; onSelect: (fish: AqFishEntry) => void }) {
  const layerRef = useRef<HTMLDivElement>(null);
  const nodes = useRef(new Map<string, HTMLButtonElement>());
  const swimmers = useRef<{ previous: SwimmingFish[]; current: SwimmingFish[] }>({ previous: [], current: [] });
  const [tankSize, setTankSize] = useState({ width: 1, height: 1 });
  const tankSizeRef = useRef(tankSize);

  const paint = useCallback((fraction: number) => {
    const { width, height } = tankSizeRef.current;
    const { previous, current } = swimmers.current;
    current.forEach((fish, i) => {
      const node = nodes.current.get(fish.id);
      if (!node) return;
      const before = previous[i] ?? fish;
      const x = before.x + (fish.x - before.x) * fraction;
      const y = before.y + (fish.y - before.y) * fraction;
      node.style.transform = `translate3d(${x * width / 100}px, ${y * height / 100}px, 0) translate(-50%, ${isBottomFish(fish) ? "-100%" : "-50%"})`;
      // Mirror the art, not its hit target or its individual moving parts.
      const facing = String(fishArtFacingScale(fish.facingDirection, fish.facingRight));
      if (node.style.getPropertyValue("--aquarium-fish-facing") !== facing)
        node.style.setProperty("--aquarium-fish-facing", facing);
      const schooling = String(!!fish.schooling);
      if (node.dataset.fishSchooling !== schooling) node.dataset.fishSchooling = schooling;
      if (node.style.visibility !== "visible") node.style.visibility = "visible";
    });
  }, []);

  useLayoutEffect(() => {
    const element = layerRef.current;
    if (!element) return;
    const measure = () => {
      const width = Math.max(1, element.clientWidth), height = Math.max(1, element.clientHeight);
      if (width === tankSizeRef.current.width && height === tankSizeRef.current.height) return;
      tankSizeRef.current = { width, height };
      setTankSize(tankSizeRef.current);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    // Retain surviving fish on inventory refresh. New fish are initialized
    // once, and a resize only confines their existing positions.
    const existing = new Map(swimmers.current.current.map(f => [f.id, f]));
    const { width, height } = tankSizeRef.current;
    const current = entries.map(entry => {
      const swimmer = existing.get(entry.id);
      return confineAquariumFish(swimmer ? { ...swimmer, ...entry } : makeSwimmer(entry), width, height);
    });
    swimmers.current = { previous: current, current };
    paint(1);
  }, [entries, tankSize, paint]);

  const hasFish = entries.length > 0;
  useEffect(() => {
    if (!hasFish) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, tick = 0, lastTime: number | undefined, remainder = 0;
    const advance = (now: number) => {
      frame = 0;
      if (motion.matches || document.hidden) return;
      // Maintain the existing fixed simulation rate. Interpolate between
      // physics steps at the screen refresh rate, and never catch up a long
      // stall with a huge jump (e.g. returning to a phone's browser).
      if (lastTime !== undefined)
        remainder += Math.min(AQUARIUM_STEP_MS * 3, Math.max(0, now - lastTime));
      lastTime = now;
      const { width, height } = tankSizeRef.current;
      while (remainder >= AQUARIUM_STEP_MS) {
        const previous = swimmers.current.current;
        swimmers.current = { previous, current: stepAquariumFish(previous, ++tick, width, height) };
        remainder -= AQUARIUM_STEP_MS;
      }
      paint(remainder / AQUARIUM_STEP_MS);
      frame = window.requestAnimationFrame(advance);
    };
    const sync = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      lastTime = undefined;
      const paused = motion.matches || document.hidden;
      layerRef.current?.style.setProperty("--aquarium-fish-play-state", paused ? "paused" : "running");
      if (!paused) frame = window.requestAnimationFrame(advance);
    };
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", sync);
    sync();
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", sync);
    };
  }, [hasFish, paint]);

  return <div ref={layerRef} className="absolute inset-0 pointer-events-none" style={{ zIndex: 10 }}>
    {entries.map(f => {
      const fishSize = aquariumFishSize(f, tankSize.width, tankSize.height);
      return (
        <button
          key={f.id}
          ref={node => { if (node) nodes.current.set(f.id, node); else nodes.current.delete(f.id); }}
          onClick={() => { if (!readOnly) onSelect(f); }}
          title="Tap fish"
          data-aquarium-fish={f.id} data-fish-species={f.shopItemId} data-fish-zone={f.fishSwimZone ?? "full"} data-fish-rarity={f.starRarity ?? 1} data-fish-schooling="false"
          style={{
            position: "absolute", left: 0, top: 0, visibility: "hidden",
            width: fishSize, height: fishSize, pointerEvents: "auto",
            background: "none", border: "none", outline: "none",
            WebkitTapHighlightColor: "transparent",
            cursor: readOnly ? "default" : "pointer", padding: 0,
          }}
        >
          {f.hasParts
            ? <FishPartsView fishItemId={f.shopItemId} size={fishSize} isSeaAnimal={f.isSeaAnimal ?? false} />
            : f.imageUrl
              ? <img src={f.imageUrl} alt={f.name} style={{ width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none", userSelect: "none", transform: "scaleX(var(--aquarium-fish-facing, 1))" }} draggable={false} />
              : <img src={fishInvIconPH} alt="" style={{ width: 34, height: 34, objectFit: "contain", opacity: 0.7, pointerEvents: "none", userSelect: "none" }} draggable={false} />}
        </button>
      );
    })}
  </div>;
});

export function AquariumPage({ onClose, userId, readOnly = false }: { onClose: () => void; userId: string; readOnly?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const aqDefaultKey = `aquarium_default_${userId}`;
  const [activeAquarium, setActiveAquarium] = useState<AquariumSlot>(() => {
    try { return (localStorage.getItem(`aquarium_default_${userId}`) as AquariumSlot) ?? "main"; } catch { return "main"; }
  });
  const [defaultAquarium, setDefaultAquarium] = useState<AquariumSlot>(() => {
    try { return (localStorage.getItem(`aquarium_default_${userId}`) as AquariumSlot) ?? "main"; } catch { return "main"; }
  });

  const { data: favoriteData } = useQuery<{ aquarium: AquariumSlot }>({
    queryKey: ["/api/aquarium/favorite"],
    enabled: !readOnly,
  });
  const { data: visitorData } = useQuery<{ aquarium: AquariumSlot; fish: AqCaughtFish[] }>({
    queryKey: ["/api/users", userId, "aquarium"],
    queryFn: async () => {
      const res = await fetch(`/api/users/${userId}/aquarium`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load aquarium");
      return res.json();
    },
    enabled: readOnly,
  });

  useEffect(() => {
    const favorite = readOnly ? visitorData?.aquarium : favoriteData?.aquarium;
    if (favorite) {
      setActiveAquarium(favorite);
      setDefaultAquarium(favorite);
    }
  }, [favoriteData?.aquarium, readOnly, visitorData?.aquarium]);
  const [showPanel, setShowPanel] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<AqFishEntry | null>(null);
  const [dragging, setDragging] = useState<{ fish: AqFishEntry; gx: number; gy: number } | null>(null);
  const draggingRef = useRef<typeof dragging>(null);
  draggingRef.current = dragging;
  const dragMovedRef = useRef(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  // Purchase modal states
  const [showBuyModal, setShowBuyModal] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  const handleSetDefault = useCallback((slot: AquariumSlot) => {
    if (readOnly) return;
    try { localStorage.setItem(aqDefaultKey, slot); } catch {}
    setDefaultAquarium(slot);
    apiRequest("PATCH", "/api/aquarium/favorite", { aquarium: slot }).then(() => {
      queryClient.invalidateQueries({ queryKey: ["/api/aquarium/favorite"] });
    });
  }, [aqDefaultKey, queryClient, readOnly]);

  const { data: ownFishInventory = EMPTY_FISH } = useQuery<AqCaughtFish[]>({
    queryKey: ["/api/fishing/inventory"],
    staleTime: 30000,
    enabled: !readOnly,
  });
  const fishInventory = readOnly ? (visitorData?.fish ?? EMPTY_FISH) : ownFishInventory;

  const { data: unlocksData } = useQuery<{ unlocks: string[] }>({
    queryKey: ["/api/aquarium/unlocks"],
    staleTime: 60000,
    enabled: !readOnly,
  });

  const { data: currentUser } = useQuery<{ coins: number }>({
    queryKey: ["/api/auth/me"],
    staleTime: 30000,
    enabled: !readOnly,
  });

  const unlocks = unlocksData?.unlocks ?? [];
  const bayouUnlocked = unlocks.includes("bayou");
  const volcanicUnlocked = unlocks.includes("volcanic");

  const aquariumFish = React.useMemo<AqFishEntry[]>(() =>
    fishInventory
      .filter(f => f.inAquarium && f.item && (f.aquariumSlot ?? "main") === activeAquarium)
      .map(f => ({
        id: f.id,
        shopItemId: f.shopItemId,
        name: f.item?.name ?? "Fish",
        imageUrl: f.item?.imageUrl ?? null,
        starRarity: f.item?.starRarity ?? null,
        facingDirection: f.item?.facingDirection ?? null,
        fishSwimZone: f.item?.fishSwimZone ?? null,
        hasParts: f.item?.hasParts ?? false,
        isSeaAnimal: f.item?.isSeaAnimal ?? false,
      })),
  [fishInventory, activeAquarium]);

  const aquariumFishRef = useRef(aquariumFish);
  aquariumFishRef.current = aquariumFish;

  const addFishMutation = useMutation({
    mutationFn: async ({ shopItemId, slot }: { shopItemId: string; slot: AquariumSlot }) => {
      const res = await apiRequest("POST", "/api/fishing/aquarium/add", { shopItemId, slot });
      return res.json() as Promise<{ ok: boolean; fishId: string }>;
    },
    onMutate: async ({ shopItemId, slot }) => {
      await queryClient.cancelQueries({ queryKey: ["/api/fishing/inventory"] });
      const prev = queryClient.getQueryData<AqCaughtFish[]>(["/api/fishing/inventory"]);
      queryClient.setQueryData<AqCaughtFish[]>(["/api/fishing/inventory"], old => {
        if (!old) return old;
        let marked = false;
        return old.map(f => {
          if (!marked && f.shopItemId === shopItemId && !f.inAquarium) {
            marked = true;
            return { ...f, inAquarium: true, aquariumSlot: slot };
          }
          return f;
        });
      });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(["/api/fishing/inventory"], ctx.prev);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/fishing/inventory"] });
    },
  });

  const removeFishMutation = useMutation({
    mutationFn: async ({ shopItemId, slot }: { shopItemId: string; slot: AquariumSlot }) => {
      const res = await apiRequest("POST", "/api/fishing/aquarium/remove", { shopItemId, slot });
      return res.json();
    },
    onMutate: async ({ shopItemId, slot }) => {
      await queryClient.cancelQueries({ queryKey: ["/api/fishing/inventory"] });
      const prev = queryClient.getQueryData<AqCaughtFish[]>(["/api/fishing/inventory"]);
      queryClient.setQueryData<AqCaughtFish[]>(["/api/fishing/inventory"], old => {
        if (!old) return old;
        let unmarked = false;
        return old.map(f => {
          if (!unmarked && f.shopItemId === shopItemId && f.inAquarium && (f.aquariumSlot ?? "main") === slot) {
            unmarked = true;
            return { ...f, inAquarium: false, aquariumSlot: "main" };
          }
          return f;
        });
      });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(["/api/fishing/inventory"], ctx.prev);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/fishing/inventory"] });
    },
  });

  const unlockAquariumMutation = useMutation({
    mutationFn: async (aquariumId: string) => {
      const res = await apiRequest("POST", "/api/aquarium/unlock", { aquariumId });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.message ?? "Failed to unlock");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/aquarium/unlocks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      setShowConfirmModal(false);
      setShowBuyModal(false);
    },
  });

  const addFish = useCallback((fish: Omit<AqFishEntry, "id">) => {
    const current = aquariumFishRef.current;
    if (current.length >= AQ_MAX) return;
    addFishMutation.mutate({ shopItemId: fish.shopItemId, slot: activeAquarium });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addFishMutation, activeAquarium]);

  const removeFish = useCallback((shopItemId: string) => {
    removeFishMutation.mutate({ shopItemId, slot: activeAquarium });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [removeFishMutation, activeAquarium]);

  const onFishPointerDown = useCallback((e: React.PointerEvent, fish: Omit<AqFishEntry, "id">) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragMovedRef.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    setDragging({ fish: { ...fish, id: "drag" }, gx: e.clientX, gy: e.clientY });
  }, []);

  const onContainerPointerMove = useCallback((e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    if (!dragMovedRef.current && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 8) dragMovedRef.current = true;
    }
    setDragging(prev => prev ? { ...prev, gx: e.clientX, gy: e.clientY } : null);
  }, []);

  const onContainerPointerUp = useCallback((e: React.PointerEvent) => {
    const d = draggingRef.current;
    if (!d) return;
    const container = containerRef.current;
    if (container && dragMovedRef.current) {
      const { y } = clientPointInStageElement(container, e.clientX, e.clientY);
      const py = (y / container.offsetHeight) * 100;
      if (py < 78) addFish(d.fish);
    }
    dragMovedRef.current = false;
    dragStartRef.current = null;
    setDragging(null);
  }, [addFish]);

  const grouped = React.useMemo(() => {
    const map = new Map<string, { item: AqCaughtFish["item"]; count: number }>();
    for (const cf of fishInventory) {
      if (cf.inAquarium) continue;
      const ex = map.get(cf.shopItemId);
      if (ex) ex.count++; else map.set(cf.shopItemId, { item: cf.item, count: 1 });
    }
    return Array.from(map.entries());
  }, [fishInventory]);

  const currentBg = activeAquarium === "volcanic" ? volcanicAquariumBg : activeAquarium === "bayou" ? bayouAquariumBg : aquariumBg;
  const title = activeAquarium === "volcanic" ? "VOLCANIC AQUARIUM" : activeAquarium === "bayou" ? "BAYOU AQUARIUM" : "AQUARIUM";
  const isLocked = !readOnly && ((activeAquarium === "bayou" && !bayouUnlocked) || (activeAquarium === "volcanic" && !volcanicUnlocked));
  const userCoins = currentUser?.coins ?? 0;
  const lockedConfig = activeAquarium !== "main" ? AQUARIUM_CONFIG[activeAquarium] : null;

  return (
    <div
      ref={containerRef}
      data-testid="aquarium-page"
      data-viewport-visual-owner="backdrop"
      className="absolute inset-0 z-40 overflow-hidden"
      style={{ background: "#010810", touchAction: "none" }}
      onPointerMove={onContainerPointerMove}
      onPointerUp={onContainerPointerUp}
    >
      <div data-testid="aquarium-viewport-backdrop" className="absolute inset-0 overflow-hidden" style={{ background: "#010810" }}>
          {/* Backgrounds — all three stacked, cross-fade via opacity so there's no flash on switch */}
          {([["main", aquariumBg], ["bayou", bayouAquariumBg], ["volcanic", volcanicAquariumBg]] as const).map(([slot, src]) => (
            <img
              key={slot}
              src={src}
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
              draggable={false}
              style={{
                opacity: activeAquarium === slot ? 1 : 0,
                transition: "opacity 0.35s ease",
                pointerEvents: "none",
              }}
            />
          ))}

          {/* Dark gradient belongs to the visual scene, not the coordinate layer. */}
          <div className="absolute inset-0 pointer-events-none" style={{
            background: "linear-gradient(180deg,rgba(1,8,16,0.55) 0%,transparent 25%,transparent 72%,rgba(1,8,16,0.65) 100%)",
          }}/>
      </div>

      {/* Rising bubbles (hidden when locked) */}
      {!isLocked && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 5 }}>
          {([
            { left: "8%",  size: 5,  dur: "6.2s", delay: "0s"    },
            { left: "14%", size: 4,  dur: "7.8s", delay: "1.4s"  },
            { left: "21%", size: 7,  dur: "5.5s", delay: "0.6s"  },
            { left: "28%", size: 4,  dur: "8.4s", delay: "3.1s"  },
            { left: "34%", size: 6,  dur: "6.9s", delay: "0.2s"  },
            { left: "40%", size: 5,  dur: "7.3s", delay: "4.8s"  },
            { left: "47%", size: 9,  dur: "5.8s", delay: "1.9s"  },
            { left: "53%", size: 4,  dur: "9.1s", delay: "0.4s"  },
            { left: "58%", size: 6,  dur: "6.6s", delay: "5.5s"  },
            { left: "64%", size: 5,  dur: "7.0s", delay: "2.7s"  },
            { left: "70%", size: 4,  dur: "8.7s", delay: "0.9s"  },
            { left: "75%", size: 7,  dur: "6.1s", delay: "3.8s"  },
            { left: "81%", size: 5,  dur: "7.5s", delay: "1.1s"  },
            { left: "87%", size: 4,  dur: "9.3s", delay: "6.2s"  },
            { left: "11%", size: 6,  dur: "8.0s", delay: "7.0s"  },
            { left: "44%", size: 4,  dur: "6.4s", delay: "2.3s"  },
            { left: "61%", size: 5,  dur: "7.9s", delay: "4.1s"  },
            { left: "90%", size: 6,  dur: "5.6s", delay: "0.7s"  },
          ] as const).map((b, i) => (
            <div key={i} style={{
              position: "absolute", bottom: "5%", left: b.left,
              width: b.size, height: b.size, borderRadius: "50%",
              background: "radial-gradient(circle at 35% 35%, rgba(255,255,255,0.75), rgba(94,234,212,0.25))",
              border: "0.5px solid rgba(94,234,212,0.35)",
              animation: `aquaBubbleRise ${b.dur} ease-in infinite`,
              animationDelay: b.delay,
            }}/>
          ))}
        </div>
      )}

      {/* Swimming fish */}
      {!isLocked && <AquariumSwimmers entries={aquariumFish} readOnly={readOnly} onSelect={setPendingRemove} />}

      {/* Locked overlay for Bayou */}
      {isLocked && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center z-20 cursor-pointer"
          style={{ background: "rgba(1,8,16,0.72)", backdropFilter: "blur(2px)" }}
          onClick={() => setShowBuyModal(true)}
        >
          <img
            src={lockIcon}
            alt="Locked"
            style={{ width: 200, height: "auto", objectFit: "contain", animation: "aqLockPulse 3s ease-in-out infinite", filter: "drop-shadow(0 0 18px rgba(212,168,67,0.55))" }}
            draggable={false}
          />
        </div>
      )}

      {/* Header title */}
      <div className="absolute top-0 left-0 right-0 flex flex-col items-center pointer-events-none"
        style={{ paddingTop: "env(safe-area-inset-top, 16px)", marginTop: 16, animation: "aqSlideIn 0.5s ease-out" }}>
        <h2 className="font-fantasy text-base tracking-[0.3em]" style={{ color: AQ_TEAL, textShadow: "0 0 16px rgba(94,234,212,0.7),0 0 32px rgba(94,234,212,0.3)" }}>{title}</h2>
        <div style={{ height: 1, width: 80, marginTop: 4, background: "linear-gradient(90deg,transparent,rgba(94,234,212,0.5),transparent)" }}/>
      </div>

      {/* Close button — simple glowing control with a full touch target */}
      <button
        data-testid="button-close-aquarium"
        aria-label="Close aquarium"
        onClick={onClose}
        className="absolute z-50 active:scale-90 transition-transform"
        style={{
          top: "calc(env(safe-area-inset-top, 0px) + 8px)", right: 8,
          width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center",
          background: "rgba(2,18,30,0.28)", border: "1px solid rgba(180,255,246,0.22)", borderRadius: "50%",
          color: "#e7fffb", cursor: "pointer", padding: 0,
          boxShadow: "0 0 12px rgba(94,234,212,0.22), 0 2px 10px rgba(0,0,0,0.55)",
        }}
      >
        <X aria-hidden size={23} strokeWidth={2.25} style={{ filter: "drop-shadow(0 0 5px rgba(94,234,212,0.75))" }} />
      </button>

      {/* Star button — top-left, sets current aquarium as the default (opens first) */}
      {!readOnly && <button
        data-testid="button-aquarium-set-default"
        onClick={() => handleSetDefault(activeAquarium)}
        className="absolute z-50 transition-transform active:scale-90"
        style={{ top: "calc(env(safe-area-inset-top, 0px) + 10px)", left: 10, background: "none", border: "none", cursor: "pointer", padding: 4 }}
        title={activeAquarium === defaultAquarium ? "Default aquarium" : "Set as default"}
      >
        <span style={{
          fontSize: 28,
          lineHeight: 1,
          display: "block",
          color: activeAquarium === defaultAquarium ? "#ffd700" : "rgba(180,180,180,0.45)",
          textShadow: activeAquarium === defaultAquarium
            ? "0 0 10px rgba(255,215,0,0.65), 0 2px 8px rgba(0,0,0,0.9)"
            : "0 2px 8px rgba(0,0,0,0.9)",
          transition: "color 0.25s ease, text-shadow 0.25s ease",
        }}>★</span>
      </button>}

      {/* Right arrow — smaller visible icon, generous touch target */}
      {!readOnly && <button
        data-testid="button-aquarium-next"
        aria-label="Next aquarium"
        onClick={() => { setActiveAquarium(activeAquarium === "main" ? "bayou" : "volcanic"); setShowPanel(false); }}
        className="absolute z-30 active:scale-90 transition-transform"
        style={{
          right: 4, top: "50%", transform: "translateY(-50%)",
          width: 46, height: 58, display: "flex", alignItems: "center", justifyContent: "center",
          background: "rgba(2,18,30,0.18)", border: "none", borderRadius: 18, color: "#e7fffb", cursor: "pointer", padding: 0,
          opacity: activeAquarium === "volcanic" ? 0 : 1,
          pointerEvents: activeAquarium === "volcanic" ? "none" : "auto",
          transition: "opacity 0.2s ease",
        }}
        aria-hidden={activeAquarium === "volcanic"}
      >
        <ChevronRight aria-hidden size={29} strokeWidth={2.25} style={{ filter: "drop-shadow(0 0 5px rgba(94,234,212,0.9)) drop-shadow(0 2px 5px rgba(0,0,0,0.8))" }} />
      </button>}

      {/* Left arrow — smaller visible icon, generous touch target */}
      {!readOnly && <button
        data-testid="button-aquarium-prev"
        aria-label="Previous aquarium"
        onClick={() => { setActiveAquarium(activeAquarium === "volcanic" ? "bayou" : "main"); setShowPanel(false); }}
        className="absolute z-30 active:scale-90 transition-transform"
        style={{
          left: 4, top: "50%", transform: "translateY(-50%)",
          width: 46, height: 58, display: "flex", alignItems: "center", justifyContent: "center",
          background: "rgba(2,18,30,0.18)", border: "none", borderRadius: 18, color: "#e7fffb", cursor: "pointer", padding: 0,
          opacity: activeAquarium === "main" ? 0 : 1,
          pointerEvents: activeAquarium === "main" ? "none" : "auto",
          transition: "opacity 0.2s ease",
        }}
        aria-hidden={activeAquarium === "main"}
      >
        <ChevronLeft aria-hidden size={29} strokeWidth={2.25} style={{ filter: "drop-shadow(0 0 5px rgba(94,234,212,0.9)) drop-shadow(0 2px 5px rgba(0,0,0,0.8))" }} />
      </button>}


      {/* Fish count */}
      {aquariumFish.length > 0 && !isLocked && (
        <div className="absolute pointer-events-none" style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 88px)", left: 0, right: 0, display: "flex", justifyContent: "center" }}>
          <span className="font-fantasy text-[9px] tracking-widest" style={{ color: "rgba(94,234,212,0.45)" }}>
            {aquariumFish.length}/{AQ_MAX} fish{readOnly ? " · view only" : " · tap a fish to release it"}
          </span>
        </div>
      )}

      {/* Fish bag button (hidden when locked) */}
      {!readOnly && !isLocked && (
        <div className="absolute bottom-0 left-0 right-0 flex justify-center z-30"
          style={{ paddingBottom: "max(env(safe-area-inset-bottom, 0px), 8px)", paddingTop: 8 }}>
          <button
            data-testid="button-aquarium-fish-bag"
            onClick={() => setShowPanel(p => !p)}
            className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
            style={{ background: "none", border: "none", cursor: "pointer" }}
          >
            <div className="w-14 h-14 rounded-xl flex items-center justify-center" style={{
              background: showPanel ? "rgba(94,234,212,0.18)" : "rgba(1,12,30,0.88)",
              border: `2px solid ${showPanel ? "rgba(94,234,212,0.75)" : "rgba(94,234,212,0.38)"}`,
              boxShadow: showPanel ? "0 0 14px rgba(94,234,212,0.35)" : "0 2px 10px rgba(0,0,0,0.6)",
            }}>
              <img src={fishInvIconPH} alt="Fish Bag" style={{ width: 34, height: 34, objectFit: "contain" }} />
            </div>
            <span className="font-fantasy text-[9px] tracking-widest" style={{ color: "rgba(94,234,212,0.7)" }}>FISH BAG</span>
          </button>
        </div>
      )}

      {/* Fish bag panel */}
      {showPanel && !isLocked && (
        <div
          className="absolute left-0 right-0 z-40 rounded-t-2xl"
          style={{
            bottom: "max(calc(env(safe-area-inset-bottom, 0px) + 80px), 88px)",
            background: "rgba(2,10,24,0.97)",
            border: "1px solid rgba(94,234,212,0.28)",
            backdropFilter: "blur(14px)",
            animation: "aqPanelUp 0.25s ease-out",
            maxHeight: "calc(46*var(--vh))",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div className="flex items-center justify-between px-4 py-3 flex-shrink-0" style={{ borderBottom: "1px solid rgba(94,234,212,0.18)" }}>
            <div>
              <h4 className="font-fantasy text-xs tracking-widest" style={{ color: AQ_TEAL }}>Fish Collection</h4>
              <p className="font-fantasy text-[9px] mt-0.5" style={{ color: "rgba(94,234,212,0.42)" }}>
                {aquariumFish.length}/{AQ_MAX} in aquarium
              </p>
            </div>
            <button onClick={() => setShowPanel(false)} style={{ color: "rgba(94,234,212,0.55)", background: "none", border: "none", cursor: "pointer", fontSize: 20, lineHeight: 1, padding: 4 }}>✕</button>
          </div>
          <div className="overflow-y-auto p-3" style={{ scrollbarWidth: "thin" }}>
            {grouped.length === 0 ? (
              <p className="font-fantasy text-[10px] text-center py-6" style={{ color: "rgba(94,234,212,0.38)" }}>
                No fish caught yet — cast your line!
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {grouped.map(([shopItemId, { item, count }]) => {
                  // `count` is already the number of unplaced fish. Comparing it to
                  // inTank wrongly disables a fish type whenever some are displayed.
                  const inTank = aquariumFish.filter(f => f.shopItemId === shopItemId).length;
                  const canAdd = aquariumFish.length < AQ_MAX && count > 0;
                  return (
                    <div
                      key={shopItemId}
                      className="flex flex-col items-center gap-1 p-2 rounded-xl select-none"
                      style={{
                        background: inTank > 0 ? "rgba(94,234,212,0.1)" : "rgba(0,0,0,0.28)",
                        border: `1.5px solid ${inTank > 0 ? "rgba(94,234,212,0.45)" : "rgba(94,234,212,0.14)"}`,
                        opacity: canAdd ? 1 : 0.4,
                        touchAction: "none",
                        cursor: canAdd ? "grab" : "default",
                      }}
                      onPointerDown={canAdd ? (e) => onFishPointerDown(e, { shopItemId, name: item?.name || "Fish", imageUrl: item?.imageUrl || null, starRarity: item?.starRarity || null, facingDirection: item?.facingDirection || null, fishSwimZone: item?.fishSwimZone ?? null, hasParts: item?.hasParts ?? false }) : undefined}
                      onClick={canAdd ? () => addFish({ shopItemId, name: item?.name || "Fish", imageUrl: item?.imageUrl || null, starRarity: item?.starRarity || null, facingDirection: item?.facingDirection || null, fishSwimZone: item?.fishSwimZone ?? null, hasParts: item?.hasParts ?? false }) : undefined}
                    >
                      <div style={{ width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                        {item?.imageUrl
                          ? <img src={item.imageUrl} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                          : <img src={fishInvIconPH} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain", opacity: 0.7 }} />}
                      </div>
                      <span className="font-fantasy text-[8px] text-center leading-tight w-full truncate" style={{ color: "rgba(94,234,212,0.82)" }}>{item?.name || "Unknown"}</span>
                      <div className="flex items-center gap-1">
                        <span className="font-fantasy text-[7px]" style={{ color: "rgba(94,234,212,0.48)" }}>×{count}</span>
                        {inTank > 0 && <span className="font-fantasy text-[7px]" style={{ color: "rgba(94,234,212,0.6)", fontWeight: "bold" }}>✓</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Remove fish modal */}
      {pendingRemove && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center"
          style={{ background: "rgba(1,8,16,0.55)", backdropFilter: "blur(3px)" }}
          onClick={() => setPendingRemove(null)}
        >
          <div
            className="rounded-2xl overflow-hidden flex flex-col items-center"
            style={{
              background: "linear-gradient(160deg, rgba(3,14,32,0.98), rgba(2,10,24,0.98))",
              border: "1.5px solid rgba(94,234,212,0.35)",
              boxShadow: "0 0 32px rgba(94,234,212,0.15), 0 8px 32px rgba(0,0,0,0.7)",
              width: 220, padding: "22px 20px 18px",
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ width: 60, height: 60, marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "center", filter: "drop-shadow(0 0 10px rgba(94,234,212,0.5))" }}>
              {pendingRemove.imageUrl
                ? <img src={pendingRemove.imageUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} draggable={false} />
                : <img src={fishInvIconPH} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", opacity: 0.7 }} draggable={false} />}
            </div>
            <p className="font-fantasy text-[11px] tracking-wider text-center mb-1" style={{ color: AQ_TEAL }}>{pendingRemove.name}</p>
            {pendingRemove.starRarity && pendingRemove.starRarity > 0 && (
              <div className="flex gap-0.5 mb-2">
                {Array.from({ length: pendingRemove.starRarity }).map((_, i) => (
                  <span key={i} style={{ fontSize: 12, color: "#f0c040", textShadow: "0 0 6px rgba(240,192,64,0.7)" }}>★</span>
                ))}
              </div>
            )}
            <p className="font-fantasy text-[9px] tracking-widest text-center mb-5" style={{ color: "rgba(94,234,212,0.45)" }}>
              Return this fish to your bag?
            </p>
            <button
              data-testid="button-return-fish-to-bag"
              onClick={() => { removeFish(pendingRemove.shopItemId); setPendingRemove(null); }}
              className="w-full rounded-xl py-2.5 font-fantasy text-xs tracking-widest transition-transform active:scale-95 mb-2"
              style={{ background: "linear-gradient(135deg, rgba(94,234,212,0.22), rgba(56,189,248,0.18))", border: "1.5px solid rgba(94,234,212,0.55)", color: AQ_TEAL, cursor: "pointer", boxShadow: "0 0 12px rgba(94,234,212,0.2)" }}
            >
              Return to Bag
            </button>
            <button
              data-testid="button-keep-fish-in-aquarium"
              onClick={() => setPendingRemove(null)}
              className="w-full rounded-xl py-2 font-fantasy text-xs tracking-widest transition-transform active:scale-95"
              style={{ background: "transparent", border: "1px solid rgba(94,234,212,0.18)", color: "rgba(94,234,212,0.45)", cursor: "pointer" }}
            >
              Keep Swimming
            </button>
          </div>
        </div>
      )}

      {/* Buy modal */}
      {showBuyModal && !showConfirmModal && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center"
          style={{ background: "rgba(1,8,16,0.65)", backdropFilter: "blur(4px)" }}
          onClick={() => setShowBuyModal(false)}
        >
          <div
            className="rounded-2xl flex flex-col items-center"
            style={{
              background: "linear-gradient(160deg, rgba(3,14,32,0.99), rgba(2,10,24,0.99))",
              border: "1.5px solid rgba(94,234,212,0.35)",
              boxShadow: "0 0 40px rgba(94,234,212,0.15), 0 8px 40px rgba(0,0,0,0.8)",
              width: 260, padding: "28px 24px 22px",
            }}
            onClick={e => e.stopPropagation()}
          >
            <img src={lockedConfig?.bg} alt="" style={{ width: "100%", height: 120, objectFit: "cover", borderRadius: 10, marginBottom: 14, filter: "brightness(0.85)" }} draggable={false} />
            <p className="font-fantasy text-sm tracking-widest text-center mb-1" style={{ color: AQ_TEAL }}>{lockedConfig?.label}</p>
            <p className="font-fantasy text-[9px] tracking-wider text-center mb-4 px-2" style={{ color: "rgba(94,234,212,0.5)" }}>{lockedConfig?.desc}</p>
            <div className="flex items-center gap-2 mb-1">
              <img src={coinIcon} alt="coins" style={{ width: 26, height: 26, objectFit: "contain", filter: "drop-shadow(0 0 6px rgba(255,215,0,0.55))" }} draggable={false} />
              <span className="font-fantasy text-lg" style={{ color: "#ffd700" }}>{(lockedConfig?.price ?? 0).toLocaleString()}</span>
            </div>
            <p className="font-fantasy text-[9px] mb-5" style={{ color: userCoins >= (lockedConfig?.price ?? 0) ? "rgba(94,234,212,0.55)" : "rgba(220,80,80,0.8)" }}>
              Your balance: {userCoins.toLocaleString()} coins
            </p>
            <button
              data-testid="button-buy-aquarium"
              disabled={userCoins < (lockedConfig?.price ?? 0)}
              onClick={() => { setShowBuyModal(false); setShowConfirmModal(true); }}
              className="w-full rounded-xl py-2.5 font-fantasy text-xs tracking-widest transition-transform active:scale-95 mb-2"
              style={{
                background: userCoins >= (lockedConfig?.price ?? 0) ? "linear-gradient(135deg, rgba(94,234,212,0.25), rgba(56,189,248,0.2))" : "rgba(40,40,60,0.8)",
                border: `1.5px solid ${userCoins >= (lockedConfig?.price ?? 0) ? "rgba(94,234,212,0.6)" : "rgba(94,234,212,0.2)"}`,
                color: userCoins >= (lockedConfig?.price ?? 0) ? AQ_TEAL : "rgba(94,234,212,0.3)",
                cursor: userCoins >= (lockedConfig?.price ?? 0) ? "pointer" : "not-allowed",
                boxShadow: userCoins >= (lockedConfig?.price ?? 0) ? "0 0 12px rgba(94,234,212,0.2)" : "none",
              }}
            >
              {userCoins >= (lockedConfig?.price ?? 0) ? "Buy" : "Not Enough Coins"}
            </button>
            <button
              onClick={() => setShowBuyModal(false)}
              className="w-full rounded-xl py-2 font-fantasy text-xs tracking-widest transition-transform active:scale-95"
              style={{ background: "transparent", border: "1px solid rgba(94,234,212,0.18)", color: "rgba(94,234,212,0.45)", cursor: "pointer" }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Confirm purchase modal */}
      {showConfirmModal && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center"
          style={{ background: "rgba(1,8,16,0.65)", backdropFilter: "blur(4px)" }}
        >
          <div
            className="rounded-2xl flex flex-col items-center"
            style={{
              background: "linear-gradient(160deg, rgba(3,14,32,0.99), rgba(2,10,24,0.99))",
              border: "1.5px solid rgba(94,234,212,0.35)",
              boxShadow: "0 0 40px rgba(94,234,212,0.15), 0 8px 40px rgba(0,0,0,0.8)",
              width: 260, padding: "28px 24px 22px",
            }}
          >
            <p className="font-fantasy text-base tracking-widest text-center mb-2" style={{ color: AQ_TEAL }}>Are you sure?</p>
            <p className="font-fantasy text-[10px] text-center mb-2 px-2" style={{ color: "rgba(94,234,212,0.55)" }}>
              This will spend
            </p>
            <div className="flex items-center gap-2 mb-5">
              <img src={coinIcon} alt="coins" style={{ width: 24, height: 24, objectFit: "contain", filter: "drop-shadow(0 0 6px rgba(255,215,0,0.55))" }} draggable={false} />
              <span className="font-fantasy text-lg" style={{ color: "#ffd700" }}>{(lockedConfig?.price ?? 0).toLocaleString()} coins</span>
            </div>
            {unlockAquariumMutation.isError && (
              <p className="font-fantasy text-[9px] text-center mb-3" style={{ color: "rgba(220,80,80,0.9)" }}>
                {(unlockAquariumMutation.error as Error)?.message ?? "Something went wrong"}
              </p>
            )}
            <button
              data-testid="button-confirm-buy-aquarium"
              disabled={unlockAquariumMutation.isPending}
              onClick={() => unlockAquariumMutation.mutate(activeAquarium)}
              className="w-full rounded-xl py-2.5 font-fantasy text-xs tracking-widest transition-transform active:scale-95 mb-2"
              style={{
                background: "linear-gradient(135deg, rgba(94,234,212,0.25), rgba(56,189,248,0.2))",
                border: "1.5px solid rgba(94,234,212,0.6)",
                color: AQ_TEAL, cursor: unlockAquariumMutation.isPending ? "wait" : "pointer",
                boxShadow: "0 0 12px rgba(94,234,212,0.2)",
                opacity: unlockAquariumMutation.isPending ? 0.6 : 1,
              }}
            >
              {unlockAquariumMutation.isPending ? "Purchasing…" : "Confirm"}
            </button>
            <button
              onClick={() => { setShowConfirmModal(false); setShowBuyModal(true); }}
              disabled={unlockAquariumMutation.isPending}
              className="w-full rounded-xl py-2 font-fantasy text-xs tracking-widest transition-transform active:scale-95"
              style={{ background: "transparent", border: "1px solid rgba(94,234,212,0.18)", color: "rgba(94,234,212,0.45)", cursor: "pointer" }}
            >
              Go Back
            </button>
          </div>
        </div>
      )}

      {/* Dragging ghost */}
      {dragging && (
        <div className="fixed pointer-events-none" style={{
          zIndex: 9999,
          left: dragging.gx - 27, top: dragging.gy - 27,
          width: 54, height: 54,
          background: "rgba(1,12,30,0.92)",
          border: "2px solid rgba(94,234,212,0.7)",
          borderRadius: 12,
          boxShadow: "0 0 18px rgba(94,234,212,0.4)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          {dragging.fish.imageUrl
            ? <img src={dragging.fish.imageUrl} alt="" style={{ width: 40, height: 40, objectFit: "contain" }} draggable={false} />
            : <img src={fishInvIconPH} alt="" style={{ width: 40, height: 40, objectFit: "contain", opacity: 0.7 }} draggable={false} />}
        </div>
      )}
    </div>
  );
}
