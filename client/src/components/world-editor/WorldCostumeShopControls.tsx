import { worldMiniGameActivities, parseWorldMiniGameActivity, type WorldSceneAction } from "@shared/worlds/worldSceneActions";
import { parseAttractionSceneId } from "@shared/worlds/worldAttractions";
import { ROOM_PURPOSES, type RoomPurpose } from "@shared/worlds/worldHatchery";
import WorldCostumeBarArtwork from "@/components/world/WorldCostumeBarArtwork";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { DEFAULT_COSTUME_SHOP, DEFAULT_COSTUME_BED_POSITION, COSTUME_BAR_COLORS, COSTUME_BAR_MIN_SIZE, COSTUME_BAR_MAX_SIZE, type CostumeBarConfig, type CostumeShopConfig } from "@shared/worlds/worldCostumeShop";
import { BANKER_MIN_SIZE, BANKER_MAX_SIZE, type BankerPosition } from "@shared/worlds/worldBanks";
import { WORLD_ARTWORK_ACCEPT } from "@shared/worlds/worldSceneContent";
import { readWorldArtwork } from "@/lib/worldArtworkUpload";
import type { RoomButtonScene } from "@shared/worlds/worldRoomButtons";
import type { WorldScenePlacement } from "@shared/worlds/worldSceneContent";
import { useAdminWorldBank } from "@/lib/worldBankApi";
import { useWorldNpcCatalog } from "./WorldNpcCatalog";
import { isRetiredWorldNpc } from "@shared/worlds/worldNpcNames";
import WorldBankPanel from "@/components/world/WorldBankPanel";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import WorldBuildingTypeCheckbox from "./WorldBuildingTypeCheckbox";
import { WorldBankToggle } from "./WorldBankAdminControls";

export const roomButtonsUrl = (worldId: string, buildingId: string) =>
  "/api/admin/world-editor/" + worldId + "/buildings/" + buildingId + "/buttons";

export function useWorldRoomButtons(worldId: string, buildingId: string, enabled = true) {
  const url = roomButtonsUrl(worldId, buildingId);
  return useQuery<RoomButtonScene>({ queryKey: [url], enabled,
    queryFn: async () => (await apiRequest("GET", url)).json(), staleTime: 0 });
}
export function useCostumeShopSettings(worldId: string, buildingId: string, enabled = true) {
  const query = useWorldRoomButtons(worldId, buildingId, enabled);
  const cache = useQueryClient(), url = roomButtonsUrl(worldId, buildingId);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const save = async (costumeShop: CostumeShopConfig | null, base = query.data, buttons = base?.buttons, bedUpload?: {bedImageData:string;bedPosition:BankerPosition}) => {
    if (!base || busy) return false;
    setBusy(true); setError("");
    try {
      const next: RoomButtonScene = await (await apiRequest("PUT", url, {
        revision: base.revision, buttons, costumeShop, ...bedUpload,
      })).json();
      cache.setQueryData([url], next);
      void cache.invalidateQueries({queryKey: ["/api/worlds", worldId, "player-scene"]});
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save costume shop.");
      void query.refetch(); return false;
    } finally { setBusy(false); }
  };
  return { query, save, busy, error };
}

export function WorldBuildingTypes({ worldId, building, busy: outerBusy, onShopChange }: {
  worldId: string; building: WorldScenePlacement; busy: boolean; onShopChange: (checked: boolean) => void;
}) {
  const { query, save, busy, error } = useCostumeShopSettings(worldId, building.id);
  const bank = useAdminWorldBank(worldId, building.id);
  const costume = query.data?.costumeShop;
  const purpose = query.data?.roomPurpose;
  const cache = useQueryClient();
  const [purposeBusy,setPurposeBusy] = useState(false), [purposeError,setPurposeError] = useState("");
  const savePurpose = async (roomPurpose: RoomPurpose | null) => {
    if (!query.data || purposeBusy) return;
    setPurposeBusy(true);setPurposeError("");
    try {
      const url=roomButtonsUrl(worldId,building.id);
      const next=await (await apiRequest("PUT",url,{revision:query.data.revision,buttons:query.data.buttons,roomPurpose})).json();
      cache.setQueryData([url],next);
      void cache.invalidateQueries({queryKey:["/api/admin/world-editor",worldId,"scene"]});
      void cache.invalidateQueries({queryKey:["/api/worlds",worldId,"player-scene"]});
    } catch(err) { setPurposeError(err instanceof Error?err.message:"Could not save building type.");void query.refetch(); }
    finally {setPurposeBusy(false);}
  };
  const activities = worldMiniGameActivities(worldId);
  const saveActivity = async (miniGameActivity: WorldSceneAction | null) => {
    if (!query.data || purposeBusy) return;
    setPurposeBusy(true); setPurposeError("");
    try {
      const url = roomButtonsUrl(worldId, building.id);
      const next = await (await apiRequest("PUT", url, {revision: query.data.revision, buttons: query.data.buttons, miniGameActivity})).json();
      cache.setQueryData([url], next);
      // Update the selected facade immediately, then reconcile the saved scene.
      cache.setQueryData<import("@shared/worlds/worldSceneContent").WorldSceneContent>(["/api/admin/world-editor", worldId, "scene"], current =>
        current ? {...current, placements: current.placements.map(p => p.id === building.id
          ? {...p, roomPurpose: next.roomPurpose, miniGameActivity: next.miniGameActivity} : p)} : current);
      void cache.invalidateQueries({queryKey:["/api/admin/world-editor", worldId, "scene"]});
      void cache.invalidateQueries({queryKey:["/api/worlds", worldId, "player-scene"]});
    } catch (err) { setPurposeError(err instanceof Error ? err.message : "Could not save activity."); void query.refetch(); }
    finally { setPurposeBusy(false); }
  };
  const loading = query.data === undefined || bank.data === undefined;
  return <div className="space-y-2">
    <WorldBuildingTypeCheckbox label="Shop" ariaLabel="Is Shop building" checked={building.isShop}
      disabled={outerBusy || busy || purposeBusy || loading || !!purpose || !!costume || !!bank.data} onChange={onShopChange}/>
    <WorldBankToggle worldId={worldId} building={building} costumeShop={!!costume || !!purpose} disabled={outerBusy || busy || purposeBusy || loading}/>
    <WorldBuildingTypeCheckbox label="Costume Shop" checked={!!costume}
      disabled={outerBusy || busy || purposeBusy || loading || !!purpose || (!costume && (!!bank.data || building.isShop || !!building.legacyLocationId))}
      onChange={checked => void save(checked ? DEFAULT_COSTUME_SHOP : null)}/>
    {ROOM_PURPOSES.filter(type=>type!=="attraction"||!parseAttractionSceneId(worldId)).map(type=><WorldBuildingTypeCheckbox key={type} label={type==="hatchery"?"Hatchery":type==="mini_game"?"Mini Game":"Attraction"} checked={purpose===type}
      disabled={outerBusy||busy||purposeBusy||loading||(!purpose&&(!!costume||!!bank.data||building.isShop||!!building.legacyLocationId))|| (!!purpose&&purpose!==type)}
      onChange={checked=>void savePurpose(checked?type:null)}/>)}
    {purpose==="mini_game" && <div className="space-y-1 rounded-md border border-amber-500/40 p-2">
      <label className="block text-xs font-semibold" htmlFor={"activity-"+building.id}>Door activity</label>
      <select id={"activity-"+building.id} data-testid="world-mini-game-activity"
        className="min-h-11 w-full rounded-md border border-[#b99a4c]/65 bg-[#132a20] px-2 text-base text-amber-100"
        value={query.data?.miniGameActivity ?? ""} disabled={outerBusy || busy || purposeBusy || loading || !activities.length}
        onChange={event=>void saveActivity(parseWorldMiniGameActivity(worldId,event.target.value))}>
        <option value="">Use interior room (no activity linked)</option>
        {activities.map(activity=><option key={activity.id} value={activity.id}>{activity.label}</option>)}
      </select>
      <p className="text-xs text-amber-100/70">{activities.length ? "Choose an activity, then add and position an exterior building door. Linked activities do not need interior artwork." : "No existing activities are available in this world."}</p>
    </div>}
    {purpose==="attraction"&&<p className="text-xs text-amber-100/70">Enter Building to edit its own mini-world. Interior background artwork is not required.</p>}
    {purpose==="hatchery"&&<p className="text-xs text-amber-100/70">Enter the room to add and resize Hatching Spots.</p>}
    {purposeError&&<p role="alert" className="text-xs text-amber-200">{purposeError}</p>}
    {query.isError && <button type="button" onClick={() => void query.refetch()} className="text-xs underline">Retry loading building types</button>}
    {error && <p role="alert" className="text-xs text-amber-200">{error}</p>}
    {building.isShop && <p className="text-[11px] text-amber-100/65">Enter the building and use + Add Item to place merchandise and position price tags.</p>}
    {costume && <p className="text-xs text-amber-100/70">Enter the room to position Select Pet, customize the Costume Bar, upload a Mini Pet bed, and choose the shop owner.</p>}
  </div>;
}

export function WorldCostumeShopRoomTools({ worldId, buildingId, buttonClass, onMoveOwner, onRoomButtons }: {
  worldId: string; buildingId: string; buttonClass: string; onMoveOwner: () => void; onRoomButtons: () => void;
}) {
  const { query, busy, error, save } = useCostumeShopSettings(worldId, buildingId);
  const [bedOpen,setBedOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [npcId, setNpcId] = useState("");
  const [barDraft, setBarDraft] = useState<CostumeBarConfig | null>(null);
  const catalog = useWorldNpcCatalog(choosing);
  const config = query.data?.costumeShop;
  if (!config) return null;
  const npcs = catalog.data?.filter(n => !isRetiredWorldNpc(n.name)) ?? [];
  const npc = npcs.find(n => n.id === npcId);
  return <>
    <button type="button" className={buttonClass} onClick={onRoomButtons}>Move / Resize Select Pet</button>
    <button type="button" className={buttonClass} onClick={() => setBarDraft({...config.bar})}>Costume Bar</button>
    {barDraft && <ViewportModalPortal><WorldBankPanel title="Costume Bar" busy={busy} onClose={() => setBarDraft(null)}>
      <div className="space-y-3 pt-3 text-sm">
        <p>Choose a color and size. Hide the room tools to drag the bar to a new position.</p>
        <div className="rounded-lg bg-black/35 p-2">
          <WorldCostumeBarArtwork config={barDraft}/>
        </div>
        <div className="grid grid-cols-4 gap-1" aria-label="Costume bar color">
          {COSTUME_BAR_COLORS.map(color => <button type="button" key={color} aria-pressed={barDraft.color === color}
            disabled={busy} className={buttonClass + " capitalize " + (barDraft.color === color ? " ring-2 ring-[#f5d77b]" : "")}
            onClick={() => setBarDraft({...barDraft,color})}>{color}</button>)}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Decrease costume bar size" className={buttonClass + " w-12"} disabled={busy || barDraft.size <= COSTUME_BAR_MIN_SIZE}
            onClick={() => setBarDraft({...barDraft,size:Math.max(COSTUME_BAR_MIN_SIZE,barDraft.size-5)})}>−</button>
          <label className="flex-1 text-center">Size · {barDraft.size}%<input type="range" aria-label="Costume bar size" className="block w-full accent-[#e0c06e]"
            min={COSTUME_BAR_MIN_SIZE} max={COSTUME_BAR_MAX_SIZE} value={barDraft.size} disabled={busy}
            onChange={event => setBarDraft({...barDraft,size:Number(event.currentTarget.value)})}/></label>
          <button type="button" aria-label="Increase costume bar size" className={buttonClass + " w-12"} disabled={busy || barDraft.size >= COSTUME_BAR_MAX_SIZE}
            onClick={() => setBarDraft({...barDraft,size:Math.min(COSTUME_BAR_MAX_SIZE,barDraft.size+5)})}>+</button>
        </div>
        {error && <p role="alert">{error}</p>}
        <button type="button" className={buttonClass + " w-full"} disabled={busy}
          onClick={async () => { if (await save({...config,bar:barDraft})) setBarDraft(null); }}>
          {busy ? "Saving…" : "Save Costume Bar"}
        </button>
      </div>
    </WorldBankPanel></ViewportModalPortal>}
    <button type="button" className={buttonClass} onClick={() => setBedOpen(true)}>Upload Bed</button>
    {bedOpen && <CostumeBedEditor config={config} busy={busy} error={error} buttonClass={buttonClass}
      onClose={() => setBedOpen(false)} onSave={async (next,upload) => {
        if (await save(next,query.data,query.data?.buttons,upload)) setBedOpen(false);
      }}/>}
    <button type="button" className={buttonClass} onClick={() => { setNpcId(config.ownerNpcId ?? ""); setChoosing(true); }}>
      {config.ownerNpcId ? "Edit Shop Owner" : "+ Add Shop Owner"}
    </button>
    {config.ownerNpcId && <button type="button" className={buttonClass} onClick={onMoveOwner}>Move Shop Owner</button>}
    {choosing && <ViewportModalPortal><WorldBankPanel title="Choose your shop owner" busy={busy} onClose={() => setChoosing(false)}>
      <div className="space-y-3 pt-3 text-sm">
        <p>Choose an NPC from Admin → NPCs. Drag and resize their artwork after saving.</p>
        {catalog.isError ? <button type="button" className={buttonClass} onClick={() => void catalog.refetch()}>Retry loading NPCs</button>
          : <select aria-label="Shop owner NPC" value={npcId} disabled={catalog.isFetching || busy}
            onChange={e => setNpcId(e.target.value)} className="w-full rounded-lg border border-amber-300/50 bg-[#173b2a] p-2 text-amber-100">
            <option value="">No shop owner assigned</option>
            {!!npcId && !npc && <option value={npcId}>Unavailable NPC — choose another</option>}
            {npcs.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>}
        {npc && <img src={npc.imageUrl ?? ""} alt={npc.name} className="mx-auto h-24 object-contain"/>}
        {error && <p role="alert">{error}</p>}
        <button type="button" className={buttonClass + " w-full"} disabled={busy || catalog.isFetching || (!!npcId && !npc)}
          onClick={async () => { if (await save({...config, ownerNpcId: npcId || null})) { setChoosing(false); if (npcId) onMoveOwner(); } }}>
          {busy ? "Saving…" : "Save Shop Owner"}
        </button>
      </div>
    </WorldBankPanel></ViewportModalPortal>}
  </>;
}


function CostumeBedEditor({ config, busy, error, buttonClass, onClose, onSave }: {
  config:CostumeShopConfig; busy:boolean; error:string; buttonClass:string; onClose:()=>void;
  onSave:(next:CostumeShopConfig,upload?:{bedImageData:string;bedPosition:BankerPosition})=>Promise<void>;
}) {
  const [imageData,setImageData] = useState<string|null>(null);
  const [position,setPosition] = useState<BankerPosition>(()=>config.bed?.position ?? DEFAULT_COSTUME_BED_POSITION);
  const [reading,setReading] = useState(false);
  const [readError,setReadError] = useState("");
  const preview = imageData ?? config.bed?.imageUrl;
  const choose = async (file:File|undefined) => {
    if (!file) return;
    setReading(true); setReadError("");
    try { setImageData(await readWorldArtwork(file)); }
    catch (err) { setReadError(err instanceof Error ? err.message : "Could not read artwork."); }
    finally { setReading(false); }
  };
  const resize = (size:number) => setPosition(p=>({...p,size:Math.max(BANKER_MIN_SIZE,Math.min(BANKER_MAX_SIZE,size))}));
  return <ViewportModalPortal><WorldBankPanel title="Mini Pet Bed" busy={busy || reading} onClose={onClose}>
    <div className="space-y-3 pt-3 text-sm">
      <p>Upload the bed artwork players will tap to equip a Mini Pet. Hide the room tools to drag it into place.</p>
      {preview && <img src={preview} alt="Mini Pet bed preview" draggable={false} className="mx-auto h-32 max-w-full object-contain drop-shadow-lg"/>}
      <label className="block cursor-pointer rounded-lg border border-dashed border-[#b99a4c]/60 bg-[#173b2a] p-3 text-center">
        {reading ? "Preparing artwork…" : preview ? "Replace bed artwork" : "Choose bed artwork"}
        <input aria-label="Upload bed artwork" type="file" accept={WORLD_ARTWORK_ACCEPT} disabled={reading || busy} className="sr-only"
          onChange={event=>void choose(event.currentTarget.files?.[0])}/>
      </label>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Decrease bed size" className={buttonClass+" w-12"} disabled={busy || reading || position.size<=BANKER_MIN_SIZE}
          onClick={()=>resize(position.size-10)}>−</button>
        <label className="flex-1 text-center">Size · {position.size}<input type="range" min={BANKER_MIN_SIZE} max={BANKER_MAX_SIZE} step={10}
          aria-label="Mini Pet bed size" value={position.size} disabled={busy || reading} className="block w-full accent-[#e0c06e]"
          onChange={event=>resize(Number(event.currentTarget.value))}/></label>
        <button type="button" aria-label="Increase bed size" className={buttonClass+" w-12"} disabled={busy || reading || position.size>=BANKER_MAX_SIZE}
          onClick={()=>resize(position.size+10)}>+</button>
      </div>
      {(readError || error) && <p role="alert">{readError || error}</p>}
      <button type="button" className={buttonClass+" w-full"} disabled={!preview || busy || reading} onClick={()=>void onSave(
        config.bed ? {...config,bed:{...config.bed,position}} : config,
        imageData ? {bedImageData:imageData,bedPosition:position} : undefined)}>
        {busy ? "Saving…" : "Save Bed"}
      </button>
      {config.bed && <button type="button" className={buttonClass+" w-full"} disabled={busy || reading} onClick={()=>{
        const {bed,...withoutBed}=config;
        void onSave(withoutBed);
      }}>Remove Bed from Room</button>}
    </div>
  </WorldBankPanel></ViewportModalPortal>;
}
