import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { DEFAULT_BANKER_PLACEMENT } from "@shared/worlds/worldBanks";
import { type HatcheryNpcConfig } from "@shared/worlds/worldHatchery";
import type { RoomButtonScene } from "@shared/worlds/worldRoomButtons";
import { isRetiredWorldNpc } from "@shared/worlds/worldNpcNames";
import { roomButtonsUrl, useWorldRoomButtons } from "./WorldCostumeShopControls";
import { useWorldNpcCatalog } from "./WorldNpcCatalog";
import WorldBankPanel from "@/components/world/WorldBankPanel";
import ViewportModalPortal from "@/components/ViewportModalPortal";

export function useHatcheryNpcSettings(worldId: string, buildingId: string, enabled = true) {
  const query = useWorldRoomButtons(worldId, buildingId, enabled);
  const cache = useQueryClient(), url = roomButtonsUrl(worldId, buildingId);
  const sending = useRef(false);
  const [busy,setBusy] = useState(false), [error,setError] = useState("");
  const save = async (hatcheryNpc: HatcheryNpcConfig | null, base = query.data) => {
    if (!base || base.roomPurpose !== "hatchery" || sending.current) return false;
    sending.current = true; setBusy(true); setError("");
    try {
      const next: RoomButtonScene = await (await apiRequest("PUT", url, {
        revision: base.revision, buttons: base.buttons, hatcheryNpc,
      })).json();
      cache.setQueryData([url], next);
      void cache.invalidateQueries({queryKey:["/api/worlds",worldId,"player-scene"]});
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save hatchery NPC.");
      void query.refetch();
      return false;
    } finally { sending.current = false; setBusy(false); }
  };
  return { query,save,busy,error };
}

export function WorldHatcheryNpcRoomTools({worldId,buildingId,buttonClass,onMoveNpc}:{
  worldId:string; buildingId:string; buttonClass:string; onMoveNpc:()=>void;
}) {
  const {query,save,busy,error} = useHatcheryNpcSettings(worldId,buildingId);
  const config = query.data?.hatcheryNpc;
  const [base,setBase] = useState<RoomButtonScene|null>(null);
  const [npcId,setNpcId] = useState("");
  const catalog = useWorldNpcCatalog();
  const npcs = (catalog.data ?? []).filter(n=>n.imageUrl && !isRetiredWorldNpc(n.name));
  const npc = npcs.find(n=>n.id===npcId);
  if (query.data?.roomPurpose !== "hatchery") return null;
  return <>
    <button type="button" className={buttonClass} onClick={()=>{
      setNpcId(config?.npcId ?? "");setBase(query.data!);
    }}>{config ? "Edit Hatchery NPC" : "+ Add Hatchery NPC"}</button>
    {config && <button type="button" className={buttonClass} onClick={onMoveNpc}>Move Hatchery NPC</button>}
    {base && <ViewportModalPortal><WorldBankPanel title="Choose Hatchery NPC" busy={busy} onClose={()=>setBase(null)}>
      <div className="space-y-3 pt-3 text-sm">
        <p>Choose the NPC who will speak to players in this hatchery. Place and resize their artwork after saving.</p>
        {catalog.isError ? <button type="button" className={buttonClass} onClick={()=>void catalog.refetch()}>Retry loading NPCs</button> :
          <select aria-label="Hatchery NPC" value={npcId} disabled={busy || catalog.isFetching}
            onChange={e=>setNpcId(e.target.value)} className="w-full rounded-lg border border-amber-300/50 bg-[#173b2a] p-2 text-amber-100">
            <option value="">No NPC assigned</option>
            {!!npcId && !npc && <option value={npcId}>Unavailable NPC — choose another</option>}
            {npcs.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}
          </select>}
        {npc && <img src={npc.imageUrl ?? ""} alt={npc.name} className="mx-auto h-24 object-contain"/>}
        {error && <p role="alert">{error}</p>}
        <button type="button" className={buttonClass+" w-full"} disabled={busy || catalog.isFetching || (!!npcId && !npc)}
          onClick={async()=>{
            const {xPct,yPct,size,flipped} = base.hatcheryNpc?.position ?? DEFAULT_BANKER_PLACEMENT;
            if(await save(npcId ? {npcId,position:{xPct,yPct,size,flipped}} : null,base)){
              setBase(null);if(npcId)onMoveNpc();
            }
          }}>{busy?"Saving…":"Save Hatchery NPC"}</button>
      </div>
    </WorldBankPanel></ViewportModalPortal>}
  </>;
}
