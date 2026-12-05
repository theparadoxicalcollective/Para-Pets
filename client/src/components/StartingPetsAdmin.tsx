import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { ItemPickerModal, type ShopItemFull } from "./ItemDatabaseSection";
import { isWelcomeStarter } from "@shared/welcomeQuest";

export default function StartingPetsAdmin(){
  const cache=useQueryClient();
  const config=useQuery<{ids:string[];hatcheryId:string|null}>({queryKey:["/api/admin/starting-pets"]});
  const catalog=useQuery<ShopItemFull[]>({queryKey:["/api/admin/shop-items-all"]});
  const bundle=useQuery<{items:{name:string;qty:number}[]}>({queryKey:["/api/admin/welcome-bundle"]});
  const [ids,setIds]=useState<string[]>(["","",""]);
  const [picker,setPicker]=useState<number|null>(null);
  useEffect(()=>{if(config.data)setIds(Array.from({length:3},(_,i)=>config.data!.ids[i]??""));},[config.data]);
  const pets=(catalog.data??[]).filter(isWelcomeStarter);
  const selected=ids.map(id=>pets.find(p=>p.id===id));
  const minutes=(bundle.data?.items??[]).reduce((sum,item)=>{
    const potion=catalog.data?.find(p=>p.name.toLowerCase()===item.name.toLowerCase()&&p.type==="special"&&p.specialType==="hatch_time");
    return sum+(potion?.specialAmount??0)*item.qty;
  },0);
  const required=Math.max(0,...selected.map(p=>(p?.hatchTime??0)*60));
  const mutation=useMutation({
    mutationFn:async()=> (await apiRequest("PUT","/api/admin/starting-pets",{ids})).json(),
    onSuccess:()=>{void cache.invalidateQueries({queryKey:["/api/admin/starting-pets"]});},
  });
  if(config.isPending||catalog.isPending)return <p>Loading starting pets…</p>;
  if(config.isError||catalog.isError)return <button onClick={()=>{void config.refetch();void catalog.refetch();}}>Could not load starting pets. Retry</button>;
  return <section className="space-y-3 rounded-xl border border-[#b99a4c]/50 bg-[#10291d]/90 p-3 text-[#ffe6a7]" data-testid="starting-pets-admin">
    <h3 className="font-fantasy font-bold">Starting Pets</h3>
    <p className="text-xs">Choose three different eggs for the Welcome Quest. Saving activates the quest for verified players who have not completed it. Players who have already chosen a starter keep it.</p>
    <div className="grid grid-cols-3 gap-2">
      {selected.map((pet,i)=><button type="button" key={i} data-testid={"starting-pet-slot-"+(i+1)}
        onClick={()=>setPicker(i)} className="flex min-w-0 flex-col items-center gap-2 rounded-lg border border-[#b99a4c]/70 p-2 text-center text-xs">
        <b>Slot {i+1}</b>{pet?<><img src={pet.eggImageUrl||pet.imageUrl||""} className="h-20 w-full object-contain" alt="Egg"/>
          <img src={pet.hatchedImageUrl||pet.imageUrl||""} className="h-12 w-full object-contain" alt="Hatched pet"/>
          <span>{pet.name}</span><span>{pet.hatchTime}h · {"★".repeat(Math.max(0,Math.min(5,pet.rarity??0)))}</span></>:<><span className="text-3xl">+</span><span>Choose pet</span></>}
      </button>)}
    </div>
    {!config.data?.hatcheryId&&<p role="alert">First configure an available Elysian Hatchery with a hatching spot.</p>}
    {required>0&&bundle.isSuccess&&<p role={minutes<required?"alert":"status"} className="text-xs">
      Welcome Bundle hatch potion coverage: {minutes} minutes. Longest starter: {required} minutes.
      {minutes<required?" Add more hatching potions in Welcome Bundle so every starter can hatch immediately.": " Enough for all three starters."}
    </p>}
    {mutation.isError&&<p role="alert">{mutation.error instanceof Error?mutation.error.message:"Could not save."}</p>}
    {mutation.isSuccess&&<p role="status">Starting pets saved.</p>}
    <button type="button" data-testid="save-starting-pets" disabled={mutation.isPending||!config.data?.hatcheryId||selected.some(p=>!p)||new Set(ids).size!==3||!bundle.isSuccess||minutes<required}
      onClick={()=>mutation.mutate()} className="w-full rounded-lg border border-[#b99a4c] bg-[#244c34] p-2 font-semibold disabled:opacity-50">
      {mutation.isPending?"Saving…":"Save Starting Pets"}</button>
    {picker!==null&&<ItemPickerModal title={"Choose starter pet "+(picker+1)} items={pets.filter(p=>!ids.some((id,i)=>i!==picker&&id===p.id))}
      onSelect={p=>{setIds(old=>old.map((id,i)=>i===picker?p.id:id));setPicker(null);mutation.reset();}} onClose={()=>setPicker(null)}/>}
  </section>;
}
