import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { adminBankUrl, playerBankUrl, parseBankSettings, type BankConfig, type BankSettings } from "@shared/worlds/worldBanks";
import { isRetiredWorldNpc } from "@shared/worlds/worldNpcNames";
import type { WorldScenePlacement } from "@shared/worlds/worldSceneContent";
import { bankRequest, useAdminWorldBank } from "@/lib/worldBankApi";
import WorldBankPanel from "@/components/world/WorldBankPanel";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import WorldBankExchangeAdmin from "./WorldBankExchangeAdmin";
import { useWorldNpcCatalog } from "./WorldNpcCatalog";

const field = "min-h-10 w-full min-w-0 rounded-md border border-[#b99a4c]/60 bg-[#1c3a29] px-2 text-base text-amber-100";
const button = "min-h-11 rounded-lg border border-[#b99a4c]/70 bg-[#244b33] px-3 py-2 text-xs font-semibold text-[#ffe2a0] disabled:opacity-40";
type Props = { worldId: string; building: WorldScenePlacement };
function useSaveBank({ worldId, building }: Props) {
  const query = useAdminWorldBank(worldId, building.id);
  const cache = useQueryClient();
  const url = adminBankUrl(worldId, building.id);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const save = async (enabled: boolean, settings?: BankSettings) => {
    if (busy || query.data === undefined) return false;
    setBusy(true); setError("");
    try {
      const saved = await bankRequest<BankConfig | null>(url, "PUT", { enabled, revision: query.data?.revision ?? 0, settings });
      cache.setQueryData([url], saved);
      void cache.invalidateQueries({ queryKey: ["/api/admin/world-editor/" + worldId + "/buildings/" + building.id + "/buttons"] });
      void cache.invalidateQueries({ queryKey: [playerBankUrl(worldId, building.id)] });
      void cache.invalidateQueries({ queryKey: [playerBankUrl(worldId, building.id) + "/lock-boxes"] });
      void cache.invalidateQueries({ queryKey: [url + "/lock-boxes/layout"] });
      void cache.invalidateQueries({ queryKey: ["/api/worlds", worldId, "player-scene"] });
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bank settings could not be saved.");
      void query.refetch();
      return false;
    } finally { setBusy(false); }
  };
  return { query, save, busy, error };
}
export function WorldBankToggle(props: Props) {
  const { query, save, busy, error } = useSaveBank(props);
  const unavailable = props.building.isShop || !!props.building.legacyLocationId;
  return <div className="space-y-1">
    <label className="flex items-center justify-between rounded-lg border border-[#b99a4c]/55 p-3 text-xs">
      <span>Is Bank · {query.data ? "ON" : "OFF"}</span>
      <input type="checkbox" role="switch" aria-label="Is Bank building" checked={!!query.data}
        disabled={busy || query.data === undefined || (unavailable && !query.data)} onChange={e => void save(e.target.checked)} />
    </label>
    {query.isError ? <button type="button" className={button} onClick={() => void query.refetch()}>Retry loading bank</button>
      : <p className="text-[11px] text-amber-100/70">{unavailable ? "Turn off Shop or unlink the old-world page first." : "Enter the bank to configure prices, banker and room buttons."}</p>}
    {error && <p role="alert" className="text-xs text-amber-200">{error}</p>}
  </div>;
}
export function WorldBankRoomTools(props: Props & { buttonClass: string; onMoveBanker?: () => void }) {
  const { query, save, busy, error } = useSaveBank(props);
  const [mode, setMode] = useState<"settings" | "banker" | "exchange" | null>(null);
  const config = query.data;
  if (!config) return null;
  return <>
    <button type="button" className={props.buttonClass} onClick={() => setMode("settings")}>Bank Settings</button>
    <button type="button" className={props.buttonClass} onClick={() => setMode("banker")}>{config.bankerNpcId ? "Edit Banker" : "+ Add Banker"}</button>
    {config.bankerNpcId && props.onMoveBanker && <button type="button" className={props.buttonClass} onClick={props.onMoveBanker}>Move Banker</button>}
    {mode && <ViewportModalPortal>
      {mode === "exchange" ? <WorldBankExchangeAdmin onClose={() => setMode(null)}/> : <WorldBankAdminForm onExchange={() => setMode("exchange")} key={mode + ":" + config.revision} mode={mode} config={config} busy={busy} error={error}
        onClose={() => setMode(null)} onSave={async settings => { if (await save(true, settings)) { setMode(null); if (mode === "banker" && settings.bankerNpcId) props.onMoveBanker?.(); } }} />}
    </ViewportModalPortal>}
  </>;
}
function WorldBankAdminForm({ mode, config, busy, error, onClose, onSave, onExchange }: {
  mode: "settings" | "banker"; config: BankConfig; busy: boolean; error: string; onClose: () => void; onExchange: () => void; onSave: (settings: BankSettings) => Promise<void>;
}) {
  const [opening, setOpening] = useState(String(config.accountOpeningPrice));
  const [price, setPrice] = useState(String(config.lockBoxPrice));
  const [count, setCount] = useState(String(config.lockBoxCount));
  const [npcId, setNpcId] = useState(config.bankerNpcId ?? "");
  const catalog = useWorldNpcCatalog(mode === "banker");
  const npcs = catalog.data?.filter(npc => !isRetiredWorldNpc(npc.name)) ?? [];
  const npc = npcs.find(n => n.id === npcId);
  const values = parseBankSettings({ accountOpeningPrice: Number(opening), lockBoxPrice: Number(price), lockBoxCount: Number(count), bankerNpcId: npcId || null });
  const validNpc = mode !== "banker" || !npcId || !!npc;
  return <WorldBankPanel title={mode === "settings" ? "Bank settings" : "Choose your banker"} busy={busy} onClose={onClose}>
    <form className="space-y-2 pt-2 text-xs" onSubmit={e => { e.preventDefault(); if (values && validNpc) void onSave(values); }}>
      {mode === "settings" ? <>
        <label className="block space-y-1">Minimum account opening fee (coins)
          <input aria-label="Account opening price" type="number" min={100} max={2147483647} step={1} required className={field} value={opening} onChange={e => setOpening(e.target.value)}/></label>
        <p className="text-[11px] text-amber-100/70">The next account costs at least 200 coins more than the last fee paid across all worlds.</p>
        <label className="block space-y-1">Lock box price (coins)
          <input aria-label="Lock box price" type="number" min={1} max={2147483647} step={1} required className={field} value={price} onChange={e => setPrice(e.target.value)}/></label>
        <label className="block space-y-1">Number of lock boxes
          <input aria-label="Number of lock boxes" type="number" min={1} max={100} step={1} required className={field} value={count} onChange={e => setCount(e.target.value)}/></label>
        <p className="text-[11px] text-amber-100/70">Changing the count resets the numbered grid (not ownership or contents). You cannot remove a box a player owns. Adjust its corners in Room Buttons.</p>
        <button type="button" disabled={busy} className={button + " w-full"} onClick={onExchange}>Exchange settings (all banks)</button>
      </> : <>
        <p>Choose an NPC already saved in Admin → NPCs. Their portrait will appear in the room with a breathing animation. After saving, drag it into place.</p>
        {catalog.isLoading ? <p role="status">Loading NPCs…</p> : catalog.isError ? <button type="button" className={button} onClick={() => void catalog.refetch()}>Retry loading NPCs</button>
          : <label className="block space-y-1">Banker
            <select aria-label="Banker NPC" className={field} value={npcId} onChange={e => setNpcId(e.target.value)}>
              <option value="">No banker assigned</option>
              {!!npcId && !npc && <option value={npcId}>Unavailable NPC — choose another</option>}
              {npcs.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select></label>}
        {npc && <div className="flex items-center gap-2 rounded-lg bg-[#183b28] p-2">
          <img src={npc.imageUrl ?? ""} alt="" className="h-20 w-20 object-contain"/><span className="font-semibold">{npc.name}</span>
        </div>}
      </>}
      {error && <p role="alert" className="text-amber-200">{error}</p>}
      <button type="submit" className={button + " w-full"} disabled={busy || !values || !validNpc || (mode === "banker" && catalog.isFetching)}>{busy ? "Saving…" : mode === "banker" ? "Save Banker" : "Save Settings"}</button>
    </form>
  </WorldBankPanel>;
}
