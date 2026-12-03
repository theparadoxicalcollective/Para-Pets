import { useState } from "react";
import { useMiniPetEquipment } from "@/hooks/useMiniPetEquipment";
import WorldBankPanel from "./WorldBankPanel";
import WorldPetPickerGallery, { WorldPetRarityStars } from "./WorldPetPickerGallery";

export default function WorldCostumeMiniPetPicker({petInventoryId,petName,onClose}:{
  petInventoryId:string; petName:string; onClose:()=>void;
}) {
  const {inventory,equipped,equip,unequip,busy}=useMiniPetEquipment(petInventoryId);
  const [rarity,setRarity]=useState(0);
  const active=equipped.data?.equipped;
  const all=inventory.data??[];
  const pets=all.filter(p=>!rarity || p.rarity===rarity)
    .sort((a,b)=>b.rarity-a.rarity||a.name.localeCompare(b.name));
  const ready=!inventory.isLoading&&!equipped.isLoading&&!inventory.isError&&!equipped.isError;
  return <WorldBankPanel swipeGallery title="Mini Pet Companions" busy={busy} onClose={onClose}>
    <div className="space-y-2 pt-2 text-sm" data-testid="world-costume-mini-pet-picker">
      <p className="text-center font-serif text-[#633b09]">Choose a companion for <strong>{petName}</strong></p>
      {active && <div className="flex items-center gap-2 text-[#633b09]">
        {active.imageUrl && <img src={active.imageUrl} alt="" className="h-12 w-12 object-contain world-pet-picker-art"/>}
        <div className="min-w-0 flex-1"><p className="break-words font-semibold">{active.name}</p><p className="text-xs text-[#276329]">Equipped companion</p></div>
        <button type="button" disabled={busy || !ready} onClick={()=>unequip.mutate()} className="rounded-lg border border-[#b99a4c]/60 bg-[#173b2a] px-2 py-2 text-xs text-amber-100 disabled:opacity-50">Unequip</button>
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-xs text-[#633b09]" role="status">{pets.length} of {all.length} Mini Pets</p>
        <select aria-label="Filter Mini Pets by rarity" value={rarity} onChange={event=>setRarity(Number(event.target.value))}
          className="min-h-9 rounded-lg border border-[#b99a4c]/60 bg-[#10291d] px-2 text-sm text-amber-100">
          <option value={0}>All stars</option>
          {[5,4,3,2,1].map(stars=><option key={stars} value={stars}>{stars} ★</option>)}
        </select>
      </div>
      {inventory.isError||equipped.isError ? <button type="button" className="underline" onClick={()=>{void inventory.refetch();void equipped.refetch();}}>Could not load companions · Retry</button>
      : !ready ? <p role="status">Loading your Mini Pets…</p> : <>
        {pets.length ? <WorldPetPickerGallery testId="world-costume-mini-pet-list" count={pets.length} filterKey={String(rarity)}>
          {pets.map(p=>{
            const isActive=active?.inventoryId===p.inventoryId;
            const unavailable=p.isListed || (p.isEquipped&&!isActive);
            return <button key={p.inventoryId} data-testid={"world-costume-mini-pet-"+p.inventoryId} type="button"
              aria-label={p.name} aria-pressed={isActive} disabled={busy||isActive||unavailable}
              onClick={()=>equip.mutate(p.inventoryId)}
              className={"world-pet-picker-choice"+(unavailable?" opacity-60":"")}>
              {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" draggable={false} className="h-[88px] w-[88px] object-contain world-pet-picker-art"/>}
              <span className="w-full break-words font-semibold">{p.name}</span>
              <WorldPetRarityStars stars={p.rarity}/>
              <span className="text-[10px]">+{p.atkBoost||0} ATK · +{p.healthBoost||0} HP · +{p.defBoost||0} DEF</span>
              <span className="text-xs font-serif">{isActive?"Equipped":p.isListed?"Listed for sale":unavailable?"On another pet":"Tap to equip"}</span>
            </button>;
          })}
        </WorldPetPickerGallery>:<p>{all.length?"No Mini Pets match your filters.":"You do not own any Mini Pets yet."}</p>}
      </>}
      <button type="button" disabled={busy} onClick={onClose} className="w-full rounded-lg border border-[#b99a4c]/60 bg-[#173b2a] px-3 py-2 font-serif text-[#f5d98e] disabled:opacity-50">Return to the shop</button>
    </div>
  </WorldBankPanel>;
}
