import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { currencyAssets } from "@/lib/currencyAssets";
import WorldBankPanel from "./WorldBankPanel";

type Accessory = { inventoryId: string; name: string; type: string; isListed: boolean; imageUrl: string | null; atkBoost?: number; defBoost?: number; healthBoost?: number };
type EquippedAccessory = Omit<Accessory, "inventoryId" | "type" | "isListed"> & { id: string; slot: number; accessoryInventoryId: string };
type Equipment = { equipped: EquippedAccessory[]; extraSlots: number };
const SLOT_COST = 3000;

/** The retired Closet also managed non-visual, stat-boosting accessories.
 * Keep those existing entitlements separate from the five adornment spaces. */
export default function WorldPetAccessoryPanel({petInventoryId, petName, userCoins, onClose}: {
  petInventoryId: string; petName: string; userCoins: number; onClose: () => void;
}) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<{action: "unequip"; item: EquippedAccessory} | {action: "unlock"} | null>(null);
  const [error, setError] = useState("");
  const equipment = useQuery<Equipment>({
    queryKey: ["/api/pet", petInventoryId, "accessories"],
    queryFn: async () => (await apiRequest("GET", `/api/pet/${petInventoryId}/accessories`)).json(),
    staleTime: 0, refetchOnMount: "always",
  });
  const inventory = useQuery<Accessory[]>({queryKey: ["/api/inventory"], staleTime: 0, refetchOnMount: "always"});
  const owned = useQuery<string[]>({
    queryKey: ["/api/user/equipped-accessory-ids"],
    queryFn: async () => (await apiRequest("GET", "/api/user/equipped-accessory-ids")).json(),
    staleTime: 0, refetchOnMount: "always",
  });
  const queries = [equipment,inventory,owned];
  const ready = queries.every(q => !q.isError && !q.isFetching && q.data !== undefined);
  const equipped = equipment.data?.equipped ?? [];
  const maxSlots = 3 + (equipment.data?.extraSlots ?? 0);
  const equippedAccessoryIdSet = new Set(owned.data ?? []);
  const available = (inventory.data ?? []).filter(item => !item.isListed && item.type?.trim().toLowerCase() === "accessory" && !equippedAccessoryIdSet.has(item.inventoryId));
  const mutation = useMutation({
    mutationFn: async (input: {action: "equip" | "unequip" | "unlock-accessory-slot"; accessoryInventoryId?: string}) =>
      (await apiRequest("POST", `/api/pet/${petInventoryId}/${input.action}`, input.accessoryInventoryId ? {accessoryInventoryId:input.accessoryInventoryId} : {})).json(),
    onSuccess: async result => {
      if (typeof result.coins === "number") qc.setQueryData<{coins:number}>(["/api/auth/me"], current => current ? {...current, coins:result.coins} : current);
      setConfirm(null);
      setError("");
      await Promise.all([
        qc.invalidateQueries({queryKey:["/api/pet", petInventoryId, "accessories"]}),
        qc.invalidateQueries({queryKey:["/api/user/equipped-accessory-ids"]}),
        qc.invalidateQueries({queryKey:["/api/inventory"]}),
        qc.invalidateQueries({queryKey:["/api/auth/me"]}),
      ]);
    },
    onError: (reason: Error) => setError(reason.message),
  });
  const busy = mutation.isPending;
  const stats = (item: Pick<Accessory,"atkBoost"|"defBoost"|"healthBoost">) => [
    item.atkBoost ? `ATK +${item.atkBoost}` : "", item.defBoost ? `DEF +${item.defBoost}` : "", item.healthBoost ? `HP +${item.healthBoost}` : "",
  ].filter(Boolean).join(" · ");
  return <WorldBankPanel title="Pet Accessories" onClose={onClose} closeLabel="Close accessories" busy={busy}>
    <div data-testid="world-pet-accessory-panel" className="space-y-3 pt-2 text-sm">
      <p>{petName} · {ready ? `${equipped.length}/${maxSlots} equipped` : "Accessories"}</p>
      {queries.some(q=>q.isError) ? <button type="button" className="game-message-choice" onClick={()=>queries.forEach(q=>void q.refetch())}>Could not load accessories · Retry</button> : !ready ? <p role="status">Loading accessories…</p> : <>
        <div aria-label="Equipped accessories" className="grid grid-cols-3 gap-2">
          {Array.from({length:5},(_,i)=>{
            const item=equipped.find(e=>e.slot===i);
            return <div key={i} className="rounded-lg border border-[#a7894b] p-1 text-center">
              {item ? <button type="button" data-testid={`world-accessory-remove-${item.accessoryInventoryId}`} disabled={busy} onClick={()=>{setError("");setConfirm({action:"unequip",item});}} className="w-full">
                {item.imageUrl&&<img src={item.imageUrl} alt="" className="mx-auto h-12 w-12 object-contain"/>}<span className="block text-xs">{item.name}</span><span className="block text-[10px]">{stats(item)}</span>
              </button> : i>=maxSlots ? <span className="block py-2 text-xs">Locked</span> : <span className="block py-2 text-xs">Empty</span>}
            </div>;
          })}
        </div>
        {maxSlots<5&&<button type="button" className="game-message-choice w-full" disabled={busy} onClick={()=>{setError("");setConfirm({action:"unlock"});}}>Unlock accessory space · <img src={currencyAssets.coin} alt="" aria-hidden="true" className="inline h-4 w-4 object-contain"/> {SLOT_COST.toLocaleString()}</button>}
        <h3 className="font-bold">Available accessories</h3>
        {available.length ? <div className="grid grid-cols-3 gap-2">{available.map(item=><button type="button" key={item.inventoryId} data-testid={`world-accessory-equip-${item.inventoryId}`} disabled={busy||equipped.length>=maxSlots} onClick={()=>{setError("");mutation.mutate({action:"equip",accessoryInventoryId:item.inventoryId});}} className="rounded-lg border border-[#a7894b] p-1 disabled:opacity-40">
          {item.imageUrl&&<img src={item.imageUrl} alt="" className="mx-auto h-12 w-12 object-contain"/>}<span className="block text-xs">{item.name}</span><span className="block text-[10px]">{stats(item)}</span>
        </button>)}</div> : <p>No available accessories.</p>}
      </>}
      {confirm&&<div role="group" aria-label="Confirm accessory action" className="space-y-2 rounded-lg border border-[#a7894b] p-2">
        <p>{confirm.action==="unlock" ? `Unlock an accessory slot for ${SLOT_COST.toLocaleString()} coins?` : `Remove ${confirm.item.name} from ${petName}?`}</p>
        <div className="flex gap-2"><button type="button" className="game-message-choice flex-1" disabled={busy} onClick={()=>setConfirm(null)}>Cancel</button>
          <button type="button" className="game-message-choice game-message-choice--primary flex-1" disabled={busy||!ready||(confirm.action==="unlock"&&userCoins<SLOT_COST)}
            onClick={()=>mutation.mutate(confirm.action==="unlock"?{action:"unlock-accessory-slot"}:{action:"unequip",accessoryInventoryId:confirm.item.accessoryInventoryId})}>Confirm</button></div>
      </div>}
      {error&&<p role="alert">{error}</p>}
    </div>
  </WorldBankPanel>;
}
