import { useEffect, useState } from "react";
import WorldCostumeBarArtwork, { costumeBarSlotStyle } from "@/components/world/WorldCostumeBarArtwork";
import type { CostumeBarConfig } from "@shared/worlds/worldCostumeShop";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import { Lock, Sparkles } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { currencyAssets } from "@/lib/currencyAssets";
import { isFireflyCluster } from "@shared/worlds/lonelleQuest";
import type { CostumePlacement } from "@shared/costumeFeature";
import { COSTUME_SLOT_COUNT, getAdornmentSlotDefinition, isRetiredQuestScarf, getCostumeSlotUnlockCost, getUnlockedCostumeSlotCount } from "@shared/costumeFeature";

interface InventoryCostume {
  inventoryId: string;
  shopItemId: string;
  name: string;
  type: string;
  adornmentSlot?: string | null;
  imageUrl: string | null;
  quantity: number;
  isListed: boolean;
}

interface EquippedCostume {
  id: string;
  slot: number;
  copyIndex: number;
  costumeInventoryId: string;
  name: string;
  imageUrl: string | null;
  placements: CostumePlacement[];
}

interface CostumeResponse {
  equipped: EquippedCostume[];
  extraSlots: number;
  fittedShopItemIds: string[];
}

function equipErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const response = raw.replace(/^\d{3}:\s*/, "");
  try {
    const parsed = JSON.parse(response) as { message?: unknown };
    if (typeof parsed.message === "string" && parsed.message) return parsed.message;
  } catch { /* Network errors are already plain text. */ }
  return response || "This adornment could not be equipped.";
}

interface Props {
  petInventoryId: string;
  petName: string;
  userCoins: number;
  deviceSurface?: boolean;
  bar: CostumeBarConfig;
  tutorialRewardId?:string;
  onTutorialEquipped?:()=>void;
  onTutorialPickerChange?:(open:boolean)=>void;
}

export default function PetCostumeEquipmentSection({ petInventoryId, petName, userCoins, deviceSurface = false, bar, tutorialRewardId, onTutorialEquipped, onTutorialPickerChange }: Props) {
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  useEffect(()=>{onTutorialPickerChange?.(selectedSlot===3);},[selectedSlot,onTutorialPickerChange]);
  const [equipError, setEquipError] = useState<string | null>(null);
  const [removeCostume, setRemoveCostume] = useState<EquippedCostume | null>(null);
  const [unlockSlot, setUnlockSlot] = useState<number | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data, isError, refetch } = useQuery<CostumeResponse>({
    queryKey: ["/api/pet", petInventoryId, "costumes", "picker"],
    queryFn: async () => (await apiRequest("GET", `/api/pet/${petInventoryId}/costumes?includeFittings=1`)).json(),
    staleTime: 0,
  });
  const equipped = data?.equipped ?? [];
  const unlockedCount = getUnlockedCostumeSlotCount(data?.extraSlots ?? 0);

  const { data: inventory = [] } = useQuery<InventoryCostume[]>({ queryKey: ["/api/inventory"], staleTime: 0 });
  const { data: equippedCounts = {} } = useQuery<Record<string, number>>({ queryKey: ["/api/user/equipped-costume-counts"], staleTime: 0 });
  const selectedSlotDefinition = selectedSlot ? getAdornmentSlotDefinition(selectedSlot) : undefined;
  const available = inventory.filter((item) =>
    item.type === "costume"
    && !item.isListed
    && item.quantity > (equippedCounts[item.inventoryId] ?? 0)
    && (!selectedSlotDefinition || !item.adornmentSlot || item.adornmentSlot === selectedSlotDefinition.key
      || (selectedSlot === 3 && (isRetiredQuestScarf(item.name)||isFireflyCluster(item.name))))
    && (!tutorialRewardId || selectedSlot!==3 || item.inventoryId===tutorialRewardId)
  );

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/pet", petInventoryId, "costumes"] });
    queryClient.invalidateQueries({ queryKey: ["/api/user/equipped-costume-counts"] });
    queryClient.invalidateQueries({ queryKey: ["/api/inventory"] });
  };

  const equip = useMutation({
    mutationFn: async ({ costumeInventoryId, slot }: { costumeInventoryId: string; slot: number }) =>
      (await apiRequest("POST", `/api/pet/${petInventoryId}/costumes/equip`, { costumeInventoryId, slot })).json(),
    onSuccess: (_,variables) => { setEquipError(null); setSelectedSlot(null); refresh(); if(variables.slot===3&&variables.costumeInventoryId===tutorialRewardId)onTutorialEquipped?.(); },
    onError: (error: unknown) => setEquipError(equipErrorMessage(error)),
  });

  const unequip = useMutation({
    mutationFn: async (equippedCostumeId: string) =>
      (await apiRequest("POST", `/api/pet/${petInventoryId}/costumes/unequip`, { equippedCostumeId })).json(),
    onSuccess: () => { setRemoveCostume(null); refresh(); },
    onError: (error: any) => toast({ title: "Could not unequip adornment", description: error?.message || "This adornment could not be removed.", variant: "destructive" }),
  });

  const unlock = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/pet/${petInventoryId}/costumes/unlock`, {})).json(),
    onSuccess: (result: { extraSlots: number; coins: number }) => {
      queryClient.setQueryData<CostumeResponse>(["/api/pet", petInventoryId, "costumes", "picker"], current =>
        current ? { ...current, extraSlots: result.extraSlots } : current,
      );
      queryClient.setQueryData<{ coins: number }>(["/api/auth/me"], current =>
        current ? { ...current, coins: result.coins } : current,
      );
      setUnlockSlot(null);
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      refresh();
    },
    onError: (error: any) => toast({ title: "Could not unlock adornment slot", description: error?.message || "The slot could not be unlocked.", variant: "destructive" }),
  });

  const requestLockedSlot = (slot: number) => {
    if (slot !== unlockedCount + 1) {
      toast({ title: "Unlock the previous adornment slot first." });
      return;
    }
    setUnlockSlot(slot);
  };

  const openAdornmentPicker = (slot: number) => {
    setEquipError(null);
    setSelectedSlot(slot);
  };

  const slots = Array.from({ length: COSTUME_SLOT_COUNT }, (_, index) => {
    const slot = index + 1;
    const locked = slot > unlockedCount;
    const costume = equipped.find((item) => item.slot === slot);
    const price = getCostumeSlotUnlockCost(slot);
    const slotDefinition = getAdornmentSlotDefinition(slot)!;
    return (
      <button
        key={slot}
        type="button"
        data-testid={`slot-costume-${slot}`}
        aria-label={locked ? `Unlock ${slotDefinition.label} adornment space` : costume ? `Unequip ${costume.name} from ${slotDefinition.label}` : `Choose adornment for ${slotDefinition.label}`}
        disabled={!data || isError || (!!tutorialRewardId&&slot!==3)}
        onClick={() => {if(tutorialRewardId&&slot===3&&costume?.costumeInventoryId===tutorialRewardId){onTutorialEquipped?.();return;} locked ? requestLockedSlot(slot) : costume ? setRemoveCostume(costume) : openAdornmentPicker(slot);}}
        className="pointer-events-auto flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-lg touch-manipulation focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200 active:brightness-125 disabled:pointer-events-none"
        style={{ ...costumeBarSlotStyle(slot), background: data && (locked || costume) ? "rgba(8,12,9,.85)" : "transparent" }}
      >
        {!data || isError ? null : locked ? <>
          <Lock aria-hidden="true" className="h-[36%] w-[36%] shrink-0 text-[#e5bf69]" />
          <span data-testid={`costume-slot-price-${slot}`} className="flex items-center justify-center gap-0.5 font-fantasy text-[#ffe1a0]" style={{ fontSize: "clamp(7px, 2.5cqw, 15px)", lineHeight: 1.15 }}>
            <img src={currencyAssets.coin} alt="" className="object-contain" style={{width:"1em",height:"1em"}}/>{price.toLocaleString()}
          </span>
        </> : costume ? <>
          <div className="grid h-[76%] w-[90%] place-items-center overflow-hidden">
            {costume.imageUrl ? <img src={costume.imageUrl} alt={costume.name} className="h-full w-full object-contain" draggable={false}/> : <Sparkles className="h-1/2 w-1/2 text-[#e6c873]"/>}
          </div>
          <span className="max-w-[94%] truncate text-[#ffe1a0] font-fantasy" style={{ fontSize: "clamp(7px, 2cqw, 12px)" }}>{costume.name}</span>
        </> : null}

      </button>
    );
  });

  return (
    <section
      data-testid="section-costume-equipment"
      aria-label="Adornment slots"
      className="w-full pointer-events-none"
    >
        <div className="pointer-events-auto mx-auto w-fit max-w-full rounded-full bg-black/75 px-2 py-1 text-center text-[10px] font-fantasy text-[#ffe1a0]">
          {isError ? <button type="button" onClick={() => void refetch()}>Could not load adornments · Retry</button>
            : data ? <>{petName} · ADORNMENTS · {equipped.length}/{unlockedCount}</> : <span role="status">Loading adornments…</span>}
        </div>
        <WorldCostumeBarArtwork config={bar} fill>{slots}</WorldCostumeBarArtwork>
      {selectedSlot && <ViewportModalPortal enabled={deviceSurface}><div data-testid="adornment-inventory-picker" data-selected-slot={selectedSlot} className="fixed inset-0 z-[1000] grid place-items-center px-5 py-8" style={{ position: deviceSurface ? "absolute" : "fixed", background: "rgba(2,5,3,.94)" }}>
        <div className="max-h-full w-full max-w-[380px] overflow-y-auto rounded-2xl p-5" style={{ background: "#07120d", border: "1px solid rgba(202,164,76,.48)", boxShadow: "0 0 30px rgba(0,0,0,.72)" }}>
          <div className="mb-4 flex items-start justify-between gap-3"><div><p className="font-fantasy text-sm" style={{ color: "#ead9a8" }}>Choose Adornment</p><p className="mt-1 font-fantasy text-[9px]" style={{ color: "rgba(200,220,200,.58)" }}>Equip to {getAdornmentSlotDefinition(selectedSlot)?.label}</p></div><button type="button" data-testid="button-close-adornment-inventory" aria-label="Close adornment inventory" onClick={() => { setEquipError(null); setSelectedSlot(null); }} className="rounded-lg px-3 py-2 text-xs" style={{ color: "#dfc27d", border: "1px solid rgba(202,164,76,.32)" }}>CLOSE</button></div>
          {equipError && <p role="alert" data-testid="adornment-equip-error" className="mb-3 rounded-lg border border-red-300/40 bg-red-950/70 px-3 py-2 text-[11px] text-red-100">{equipError}</p>}
          {available.length ? <div className="grid grid-cols-3 gap-2" data-testid="costume-slot-inventory">{available.map((item) => {
            const remaining = item.quantity - (equippedCounts[item.inventoryId] ?? 0);
            const fitted = !data?.fittedShopItemIds || data.fittedShopItemIds.includes(item.shopItemId)
              || (selectedSlot === 3 && isRetiredQuestScarf(item.name))
              || item.name.trim().toLowerCase() === "firefly cluster";
            return <button key={item.inventoryId} type="button" data-testid={`bag-costume-${item.inventoryId}`} disabled={equip.isPending || !fitted} onClick={() => { setEquipError(null); equip.mutate({ costumeInventoryId: item.inventoryId, slot: selectedSlot }); }} className="flex flex-col items-center gap-1 rounded-xl p-2 active:scale-95 disabled:opacity-60" style={{ background: "rgba(7,14,11,.9)", border: "1px solid rgba(202,164,76,.26)" }}><div className="grid h-12 w-12 place-items-center overflow-hidden rounded-lg" style={{ background: "rgba(0,0,0,.48)" }}>{item.imageUrl ? <img src={item.imageUrl} alt={item.name} className="h-full w-full object-contain" /> : <Sparkles size={24} style={{ color: "#dfc27d" }} />}</div><span className="w-full truncate font-fantasy text-[7px]" style={{ color: "rgba(239,226,194,.8)" }}>{item.name}</span>{!fitted ? <span className="text-center text-[8px] text-amber-200">Not fitted for this pet</span> : remaining > 1 && <span className="font-fantasy text-[7px]" style={{ color: "#a7f3d0" }}>×{remaining}</span>}</button>;
          })}</div> : <p className="py-8 text-center font-fantasy text-[10px]" style={{ color: "rgba(255,255,255,.32)" }}>No available adornments in your bag</p>}
        </div>
      </div></ViewportModalPortal>}

      {removeCostume && <ViewportModalPortal enabled={deviceSurface}><div className="fixed inset-0 z-[1000] grid place-items-center px-8" style={{ position: deviceSurface ? "absolute" : "fixed", background: "rgba(2,5,3,.94)" }}><div className="w-full max-w-[320px] rounded-2xl p-6 text-center" style={{ background: "#07120d", border: "1px solid rgba(202,164,76,.46)" }}><p className="mb-2 font-fantasy text-sm" style={{ color: "#ead9a8" }}>Unequip Adornment?</p><p className="mb-5 font-fantasy text-[11px]" style={{ color: "rgba(200,220,200,.58)" }}>Remove {removeCostume.name} from {petName}?</p><div className="flex gap-3"><button type="button" data-testid="button-cancel-unequip-adornment" onClick={() => setRemoveCostume(null)} className="flex-1 rounded-xl py-3" style={{ color: "#aaa", border: "1px solid #ffffff18" }}>CANCEL</button><button type="button" data-testid={removeCostume.slot === 3 ? "button-confirm-unequip-adornment" : undefined} disabled={unequip.isPending} onClick={() => unequip.mutate(removeCostume.id)} className="flex-1 rounded-xl py-3 disabled:opacity-40" style={{ color: "#fca5a5", border: "1px solid #f8717155" }}>UNEQUIP</button></div></div></div></ViewportModalPortal>}

      {unlockSlot && <ViewportModalPortal enabled={deviceSurface}><div className="fixed inset-0 z-[1000] grid place-items-center px-8" style={{ position: deviceSurface ? "absolute" : "fixed", background: "rgba(2,5,3,.94)" }}><div className="w-full max-w-[320px] rounded-2xl p-6 text-center" style={{ background: "#07120d", border: "1px solid rgba(240,192,64,.42)" }}><p className="mb-2 font-fantasy text-sm" style={{ color: "#fde68a" }}>Unlock Adornment Slot {unlockSlot}?</p><p className="mb-1 font-fantasy text-base font-bold" style={{ color: "#fbbf24" }}>{getCostumeSlotUnlockCost(unlockSlot).toLocaleString()} coins</p>{userCoins < getCostumeSlotUnlockCost(unlockSlot) && <p className="mb-3 font-fantasy text-[10px]" style={{ color: "#f87171" }}>Not enough coins</p>}<div className="mt-5 flex gap-3"><button type="button" onClick={() => setUnlockSlot(null)} className="flex-1 rounded-xl py-3" style={{ color: "#aaa", border: "1px solid #ffffff18" }}>CANCEL</button><button type="button" disabled={unlock.isPending || userCoins < getCostumeSlotUnlockCost(unlockSlot)} onClick={() => unlock.mutate()} className="flex-1 rounded-xl py-3 disabled:opacity-40" style={{ color: "#fde68a", border: "1px solid #fbbf2455" }}>UNLOCK</button></div></div></div></ViewportModalPortal>}
    </section>
  );
}
