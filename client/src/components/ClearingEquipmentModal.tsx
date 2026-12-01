import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { ClearingEquipmentSlot, ClearingInventoryItem, ClearingLoadoutResponse } from "@shared/clearingEquipment";
import slotBorderUrl from "@assets/uploads/ClearingEquipmentBorder.png";
import popupBackgroundUrl from "@assets/uploads/ClearingEquipPopUp.png";
import bagIcon from "@assets/icon_bag.png";
import PlayerCharacterRenderer from "@/components/PlayerCharacterRenderer";
import { wardrobeLayers, type PlayerAvatarState } from "@/lib/playerAvatarWardrobe";
import { inventoryWeaponRotation } from "@/lib/clearingWeaponVisuals";

type DisplaySlot = ClearingEquipmentSlot;

const slotLayout: Array<{ slot: DisplaySlot; grid: string }> = [
  { slot: "helmet", grid: "col-start-2 row-start-1" },
  { slot: "weapon", grid: "col-start-1 row-start-2" },
  { slot: "armor", grid: "col-start-2 row-start-2" },
  { slot: "charm", grid: "col-start-3 row-start-2" },
  { slot: "boots", grid: "col-start-2 row-start-3" },
];

const isSupportedSlot = (_slot: DisplaySlot): _slot is ClearingEquipmentSlot => true;

export default function ClearingEquipmentModal({
  open,
  onOpenChange,
  inventory = [],
  loadout,
  onEquip,
  onUnequip,
  onOpenInventory,
  avatar, pending = false, loading = false, error, onRetry,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inventory?: ClearingInventoryItem[];
  loadout?: ClearingLoadoutResponse;
  onEquip: (inventoryId: string) => Promise<unknown>;
  onUnequip: (slot: ClearingEquipmentSlot) => Promise<unknown>;
  onOpenInventory: () => void;
  avatar?: PlayerAvatarState | null;
  pending?: boolean; loading?: boolean; error?: boolean; onRetry?: () => void;
}) {
  const [selectedSlot, setSelectedSlot] = useState<DisplaySlot | null>(null);
  const compatibleItems = useMemo(
    () => selectedSlot ? inventory.filter((item) => item.slot === selectedSlot && !item.isListed && item.quantity > 0) : [],
    [inventory, selectedSlot],
  );

  const setOpen = (next: boolean) => {
    if (!next) setSelectedSlot(null);
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        data-interactive
        data-testid="clearing-equipment-modal"
        aria-describedby={undefined}
        className="flex max-w-sm flex-col gap-2 overflow-y-auto rounded-xl border border-amber-500/65 bg-emerald-950 bg-cover bg-center p-4 text-amber-50 shadow-xl"
        style={{
          width: "min(92vw, 380px)",
          backgroundImage: `linear-gradient(rgba(5,30,20,.86),rgba(5,30,20,.92)),url(${popupBackgroundUrl})`,
          maxHeight: "calc(100dvh - max(24px, env(safe-area-inset-top)) - max(24px, env(safe-area-inset-bottom)))",
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <DialogTitle className="text-center font-serif text-xl tracking-wide text-amber-200 drop-shadow-[0_2px_2px_#000]">
          Armor
        </DialogTitle>

        {!selectedSlot && <div className="mx-auto flex w-full max-w-[19rem] items-center justify-center gap-3"><div className="min-w-0 flex-1 rounded-xl border border-amber-500/60 bg-emerald-950/80 px-3 py-1.5 text-center text-xs shadow-inner" data-testid="clearing-total-equipment-power"><b className="text-amber-200">Total Armor Power</b><br/><span className="text-emerald-100">{(loadout?.totals.atk??0)+(loadout?.totals.def??0)+Math.round((loadout?.totals.hp??0)*.05)} · ATK +{loadout?.totals.atk??0} · DEF +{loadout?.totals.def??0} · HP +{loadout?.totals.hp??0}</span></div><button type="button" aria-label="Open armor inventory" className="h-12 w-12 shrink-0 rounded-md border border-amber-500/30 bg-transparent p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-950" onClick={()=>{setOpen(false);onOpenInventory();}}><img src={bagIcon} alt="" className="h-full w-full object-contain"/></button></div>}

        {loading && <p role="status" className="text-center text-sm">Loading your armor…</p>}
        {error && <button type="button" className="rounded border border-amber-500 py-2 text-sm" onClick={onRetry}>Could not load armor. Try again.</button>}
        {!selectedSlot && avatar?.base && <div className="relative mx-auto h-28 w-28 shrink-0" data-testid="armor-avatar-preview">
          <PlayerCharacterRenderer parts={avatar.base.parts} clothingLayers={wardrobeLayers(avatar)} skinTone={avatar.skinTone} topTucked={avatar.topTucked} ariaLabel="Your equipped player character"/>
        </div>}
        {!selectedSlot && !avatar?.base && <p className="text-center text-xs text-amber-100/80">Your armor is saved to your player account. Design your character to see fitted armor.</p>}
        {!loading && !error && (!selectedSlot ? (
          <div className="mx-auto grid w-full max-w-[17rem] grid-cols-3 grid-rows-3 place-items-center gap-1" data-testid="clearing-equipment-slot-grid">
            {slotLayout.map(({ slot, grid }) => {
              const item = isSupportedSlot(slot) ? loadout?.[slot] : null;
              return (
                <button
                  key={slot}
                  type="button"
                  aria-label={`Equip ${slot}`}
                  className={`${grid} relative aspect-square w-full max-w-[72px] bg-contain bg-center bg-no-repeat transition-transform outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-950 active:scale-95`}
                  style={{ backgroundImage: `url(${slotBorderUrl})` }}
                  disabled={pending}
                  onClick={() => setSelectedSlot(slot)}
                >
                  {item?.imageUrl ? (
                    <img src={item.imageUrl} alt={item.name} className="absolute inset-[12%] h-[76%] w-[76%] object-contain" style={{transform:`rotate(${inventoryWeaponRotation(item.stableKey)}deg)`}} />
                  ) : (
                    <span aria-hidden className="absolute inset-0 flex items-center justify-center text-[clamp(24px,8vw,42px)] font-light text-amber-100 drop-shadow-[0_2px_2px_#000]">+</span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            <button type="button" className="mb-3 self-start rounded-lg border border-amber-500/70 bg-black/30 px-3 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300" onClick={() => setSelectedSlot(null)}>‹ Back</button>
            <h2 className="mb-2 text-center font-semibold capitalize">Choose {selectedSlot}</h2>
            <div className="max-h-[40dvh] space-y-2 overflow-y-auto overscroll-contain">
              {compatibleItems.map((item) => (
                <button
                  key={item.inventoryId}
                  type="button"
                  className="flex w-full items-center gap-3 rounded-xl border border-amber-500/60 bg-black/40 p-2 text-left"
                  disabled={pending || item.equipped}
                  onClick={() => { void onEquip(item.inventoryId).then(() => setSelectedSlot(null)).catch(() => {}); }}
                >
                  <span className="h-12 w-12 shrink-0">{item.imageUrl && <img src={item.imageUrl} alt="" className="h-full w-full object-contain" />}</span>
                  <span className="min-w-0 flex-1"><b className="block truncate">{item.name}</b><small>{"★".repeat(item.stars)} · ATK +{item.atkBonus} · DEF +{item.defBonus} · HP +{item.hpBonus}</small></span>
                  {item.equipped && <span className="text-xs text-amber-200">Equipped</span>}
                </button>
              ))}
              {!compatibleItems.length && <p className="py-10 text-center text-sm text-emerald-100">No compatible owned armor for this slot.</p>}
            </div>
            {isSupportedSlot(selectedSlot) && loadout?.[selectedSlot] && (
              <button type="button" className="mt-3 rounded-lg border border-amber-500 bg-black/35 py-2 text-sm" disabled={pending} onClick={() => { void onUnequip(selectedSlot).then(() => setSelectedSlot(null)).catch(() => {}); }}>Unequip current item</button>
            )}
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}
