import { DEFAULT_ENEMY_FACING, type EnemyFacing } from "@shared/enemyArtwork";
import AdminLiveItemPicker from "./AdminLiveItemPicker";
import { ENEMY_DROP_LIMIT, enemyDropListSchema, type EnemyCatalogDrop } from "@shared/enemyDropCatalog";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { readFileAsDataUrl } from "@/lib/utils";
import { Layers, Pencil, Plus, Trash2, Upload } from "lucide-react";
import EnemyPartsEditor from "./EnemyPartsEditor";
import EnemyAttackVisual from "./EnemyAttackVisual";
import { DEFAULT_ENEMY_COMBAT_STYLE, ENEMY_ATTACK_EFFECTS, enemyStatSchema, type EnemyCombatStyle } from "@shared/enemyCombatStyle";

type Enemy={id:string;name:string;imageUrl:string|null;originalImageUrl?:string|null;atk?:number;health?:number;combatStyle?:EnemyCombatStyle;drops?:EnemyCatalogDrop[];naturalFacing?:EnemyFacing};
export default function EnemyDatabasePanel(){
  const q=useQuery<Enemy[]>({queryKey:["/api/admin/enemies"]}),qc=useQueryClient();
  const [name,setName]=useState(""),[imageData,setImageData]=useState<string|null>(null),[preview,setPreview]=useState<string|null>(null),
    [editing,setEditing]=useState<Enemy|null>(null),[open,setOpen]=useState(false),[partsEnemy,setPartsEnemy]=useState<Enemy|null>(null);
  const [naturalFacing,setNaturalFacing]=useState<EnemyFacing>(DEFAULT_ENEMY_FACING);
  const [atk,setAtk]=useState("10"),[health,setHealth]=useState("100");
  const [combatStyle,setCombatStyle]=useState<EnemyCombatStyle>(DEFAULT_ENEMY_COMBAT_STYLE);
  const [effectPreview,setEffectPreview]=useState(0);
  const [drops,setDrops]=useState<EnemyCatalogDrop[]>([]);
  const [dropNames,setDropNames]=useState<Record<string,string>>({});
  const [addDrops,setAddDrops]=useState(false);
  const savedNames = useQuery<Array<{ id:string; source:string; name:string }>>({
    queryKey:["/api/admin/enemies",editing?.id,"drop-items"],
    enabled:open&&!!editing&&!!editing.drops?.length,
    queryFn:async()=> (await apiRequest("GET",`/api/admin/enemies/${editing!.id}/drop-items`)).json(),
  });
  const hasValidStats=enemyStatSchema.safeParse(Number(atk)).success&&enemyStatSchema.safeParse(Number(health)).success;
  const refreshEnemies=()=>Promise.all([
    qc.invalidateQueries({queryKey:["/api/admin/enemies"]}),
    qc.invalidateQueries({queryKey:["/api/admin/clearing/worlds"]}),
    qc.invalidateQueries({predicate:({queryKey})=>queryKey[0]==="/api/admin/world-editor"||queryKey[0]==="/api/worlds"&&queryKey[2]==="player-scene"}),
    qc.invalidateQueries({queryKey:["/api/world/pet_world/kc-enemies"]}),
  ]);
  const save=useMutation({
    mutationFn:async()=> (await apiRequest(editing?"PATCH":"POST",editing?`/api/admin/enemies/${editing.id}`:"/api/admin/enemies",{name:name.trim(),imageData:imageData??undefined,atk:Number(atk),health:Number(health),combatStyle,drops,naturalFacing})).json() as Promise<Enemy>,
    onSuccess:async enemy=>{await refreshEnemies();setOpen(false);if(!editing&&!enemy.imageUrl)setPartsEnemy(enemy);setEditing(null);setName("");setImageData(null);setPreview(null);},
  });
  const remove=useMutation({mutationFn:(id:string)=>apiRequest("DELETE",`/api/admin/enemies/${id}`),onSuccess:refreshEnemies});
  const pick=()=>{const i=document.createElement("input");i.type="file";i.accept="image/*";i.onchange=async()=>{const f=i.files?.[0];if(f){const d=await readFileAsDataUrl(f);setImageData(d);setPreview(d);}};i.click();};
  const edit=(e:Enemy)=>{setEditing(e);setNaturalFacing(e.naturalFacing??DEFAULT_ENEMY_FACING);setDrops(e.drops??[]);setDropNames({});setAddDrops(false);setName(e.name);setAtk(String(e.atk??10));setHealth(String(e.health??100));setCombatStyle(e.combatStyle??DEFAULT_ENEMY_COMBAT_STYLE);setEffectPreview(v=>v+1);setPreview(e.originalImageUrl===undefined?e.imageUrl:e.originalImageUrl);setImageData(null);setOpen(true);};
  return <section data-testid="enemy-database-panel" className="space-y-4">
    <div className="flex items-center justify-between"><div><h3 className="font-fantasy text-lg text-red-300">Enemy artwork</h3><p className="text-xs text-stone-400">Reusable artwork, attack effects, stats and animation parts. Clearing assignments and boss status remain in Clearing.</p></div>
      <button onClick={()=>{setEditing(null);setNaturalFacing(DEFAULT_ENEMY_FACING);setDrops([]);setDropNames({});setAddDrops(false);setName("");setAtk("10");setHealth("100");setCombatStyle(DEFAULT_ENEMY_COMBAT_STYLE);setEffectPreview(v=>v+1);setPreview(null);setImageData(null);setOpen(true);}} className="rounded-lg bg-red-900 px-3 py-2 text-red-100"><Plus className="inline h-4 w-4"/> Add</button></div>
    {remove.isError&&<p role="alert" className="text-sm text-red-300">Could not delete enemy: {remove.error instanceof Error?remove.error.message:"Please try again."}</p>}
    {save.isError&&<p role="alert" className="text-sm text-red-300">Could not save enemy: {save.error instanceof Error?save.error.message:"Please try again."}</p>}
    {open&&<div className="rounded-xl border border-red-800 bg-black/30 p-4 space-y-3">
      <input data-testid="input-enemy-name" value={name} onChange={e=>setName(e.target.value)} placeholder="Enemy name" className="w-full rounded bg-black/40 p-2 text-white"/>
      <button data-testid="button-pick-enemy-image" onClick={pick} className="flex min-h-24 w-full items-center justify-center rounded border border-dashed border-red-700">{preview?<img src={preview} alt="Enemy preview" className="h-24 object-contain"/>:<><Upload className="mr-2"/> Upload enemy image (optional)</>}</button>
      <label className="block rounded-lg border border-amber-700/40 bg-emerald-950/40 p-3 text-xs text-amber-100">Artwork faces
        <select data-testid="select-enemy-natural-facing" value={naturalFacing} onChange={e=>setNaturalFacing(e.target.value as EnemyFacing)} className="mt-1 w-full rounded bg-black/40 p-2 text-white">
          <option value="right">Right facing →</option><option value="left">← Left facing</option>
        </select>
        <span className="mt-1 block text-amber-100/70">Choose the direction the original artwork faces. Walking automatically turns it toward travel.</span>
      </label>
      <div className="rounded-lg border border-amber-700/40 bg-emerald-950/40 p-3 space-y-3">
        <h4 className="font-semibold text-sm text-amber-100">Enemy Combat</h4>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-amber-100">Attack Power<input data-testid="input-enemy-attack-power" type="number" min={1} max={1000000} step={1} value={atk} onChange={e=>setAtk(e.target.value)} className="mt-1 w-full rounded bg-black/40 p-2 text-white"/></label>
          <label className="text-xs text-amber-100">Health<input data-testid="input-enemy-health" type="number" min={1} max={1000000} step={1} value={health} onChange={e=>setHealth(e.target.value)} className="mt-1 w-full rounded bg-black/40 p-2 text-white"/></label>
        </div>
        {!hasValidStats&&<p className="text-xs text-red-300">Enter whole numbers from 1 to 1,000,000.</p>}
        <label className="block text-xs text-amber-100">Attack Effect<select data-testid="select-enemy-attack-effect" value={combatStyle.effect} onChange={e=>setCombatStyle(s=>({...s,effect:e.target.value as EnemyCombatStyle["effect"]}))} className="mt-1 w-full rounded bg-black/40 p-2 text-white">
          {ENEMY_ATTACK_EFFECTS.map(effect=><option key={effect.id} value={effect.id}>{effect.label}</option>)}
        </select></label>
        <p className="text-xs text-stone-300">{ENEMY_ATTACK_EFFECTS.find(effect=>effect.id===combatStyle.effect)?.description}</p>
        <label className="flex items-center gap-3 text-xs text-amber-100">Effect Color<input data-testid="input-enemy-attack-color" type="color" value={combatStyle.color} onChange={e=>setCombatStyle(s=>({...s,color:e.target.value}))} className="h-10 w-14 rounded border border-amber-600/40 bg-black/40"/><span className="font-mono">{combatStyle.color}</span></label>
        <div className="relative mx-auto h-20 max-w-64 rounded-lg border border-amber-700/40 bg-black/60 overflow-hidden">
          <span className="absolute left-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full border border-amber-600/60 bg-emerald-950"/>
          <span className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full border border-amber-600/60 bg-emerald-950"/>
          <EnemyAttackVisual key={combatStyle.effect+combatStyle.color+effectPreview} style={combatStyle} durationMs={900} className="absolute left-[10%] top-1/2 w-[80%] h-16 -translate-y-1/2"/>
          <button type="button" onClick={()=>setEffectPreview(v=>v+1)} className="absolute bottom-1 right-1 rounded bg-emerald-950/90 px-2 py-1 text-xs text-amber-100">Replay</button>
        </div>
        {editing&&!editing.combatStyle&&<p className="text-xs text-amber-100/60">Saving sets explicit attack and health for this enemy. Unsaved legacy enemies keep their existing scaled Clearing stats.</p>}
      </div>
      <section className="rounded-lg border border-amber-700/40 bg-emerald-950/40 p-3 space-y-2" data-testid="enemy-drop-editor">
        <div className="flex items-center justify-between gap-2"><h4 className="font-semibold text-sm text-amber-100">Item Drops ({drops.length})</h4>
          <button type="button" disabled={drops.length>=ENEMY_DROP_LIMIT} onClick={()=>setAddDrops(v=>!v)}
            className="rounded border border-amber-600/60 bg-[#20462e] px-2 py-1.5 text-xs text-amber-100">+ Add Drop Item</button></div>
        <p className="text-xs text-amber-100/70">Chance per defeat. Enemy-specific bonus items are rolled in addition to existing Clearing loot (up to five bonuses per chest).</p>
        {drops.map((drop,i)=>{const key=drop.source+":"+drop.itemId;return <div key={key} className="flex items-center gap-2 rounded bg-black/30 p-2">
          <span className="min-w-0 flex-1 truncate text-xs text-amber-100">{dropNames[key]??savedNames.data?.find(item=>item.source===drop.source&&item.id===drop.itemId)?.name??"Catalog item"}</span>
          <label className="flex items-center gap-1 text-xs"><input aria-label="Drop chance percent" type="number" min={1} max={100} step={1} value={drop.rate||""}
            onChange={e=>setDrops(prev=>prev.map((row,index)=>index===i?{...row,rate:Number(e.target.value)}:row))}
            className="w-14 rounded border border-amber-700/40 bg-black/40 p-1 text-white"/>%</label>
          <button type="button" aria-label="Remove drop" onClick={()=>setDrops(prev=>prev.filter((_,index)=>index!==i))}><Trash2 size={16} className="text-red-300"/></button>
        </div>})}
        {addDrops&&<AdminLiveItemPicker purpose="drop" selected={drops.map(drop=>drop.source+":"+drop.itemId)} disabled={drops.length>=ENEMY_DROP_LIMIT}
          onChoose={item=>{const source=item.source??"shop";setDrops(prev=>[...prev,{itemId:item.id,source,rate:10}]);setDropNames(prev=>({...prev,[source+":"+item.id]:item.name}));}}/>}
      </section>
      <p className="text-xs text-stone-400">Save the enemy first, then add individual animation parts. The uploaded image is retained as a fallback.</p>
      <div className="flex gap-2"><button data-testid="button-submit-enemy" disabled={!name.trim()||!hasValidStats||!enemyDropListSchema.safeParse(drops).success||save.isPending} onClick={()=>save.mutate()} className="rounded bg-red-800 px-4 py-2 text-white">{save.isPending?"Saving…":editing?"Save Changes":"Add Enemy"}</button><button onClick={()=>setOpen(false)} className="rounded border px-4 py-2">Cancel</button></div>
    </div>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{(q.data??[]).map(e=><article key={e.id} className="rounded-xl border border-red-900/50 bg-black/30 p-3">
      <div className="h-28">{e.imageUrl?<img src={e.imageUrl.startsWith("/api/enemy-artwork/")?`${e.imageUrl}?v=${q.dataUpdatedAt}`:e.imageUrl} alt={e.name} className="h-full w-full object-contain"/>:<div className="grid h-full place-items-center text-stone-500">No image</div>}</div>
      <b className="block truncate text-red-100">{e.name}</b>
      {e.combatStyle&&<p className="text-xs text-amber-100/70">ATK {e.atk} · HP {e.health} · {ENEMY_ATTACK_EFFECTS.find(effect=>effect.id===e.combatStyle?.effect)?.label}</p>}
      <button data-testid={`button-enemy-parts-${e.id}`} onClick={()=>setPartsEnemy(e)} className="mt-2 flex min-h-10 w-full items-center justify-center gap-1 rounded-lg border border-amber-600/60 bg-emerald-950 px-2 py-1 text-xs font-semibold text-amber-100"><Layers size={15}/> Add Enemy Parts</button>
      <div className="mt-2 flex gap-2"><button aria-label={`Edit ${e.name}`} onClick={()=>edit(e)}><Pencil className="h-4 w-4"/></button><button aria-label={`Delete ${e.name}`} disabled={remove.isPending} onClick={()=>remove.mutate(e.id)}><Trash2 className="h-4 w-4 text-red-400"/></button></div>
    </article>)}</div>
    {partsEnemy&&<EnemyPartsEditor key={partsEnemy.id} enemy={partsEnemy} onClose={()=>setPartsEnemy(null)} onChanged={refreshEnemies}/>}
  </section>;
}
