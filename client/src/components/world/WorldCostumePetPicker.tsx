import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import PetParkPetPortrait from "@/components/PetParkPetPortrait";
import { costumeDisplayPets, costumePetLevel, costumePetName, costumePetRarity, type CostumeDisplayPet } from "@/lib/costumeShopPets";
import WorldBankPanel from "./WorldBankPanel";
import cardStarImg from "@assets/uploads/CardStar.png";

export type { CostumeDisplayPet } from "@/lib/costumeShopPets";

export default function WorldCostumePetPicker({selected, onSelect, onClose}: {
  selected: CostumeDisplayPet | null; onSelect: (pet: CostumeDisplayPet) => void; onClose: () => void;
}) {
  const inventory = useQuery<CostumeDisplayPet[]>({queryKey: ["/api/inventory"], staleTime: 0});
  const [search, setSearch] = useState("");
  const [rarity, setRarity] = useState(0);
  const pets = costumeDisplayPets(inventory.data ?? [],search,rarity);
  const total = costumeDisplayPets(inventory.data ?? []).length;
  return <WorldBankPanel title="Select Pet" onClose={onClose}>
    <div className="space-y-3 pt-3 text-sm">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <input type="search" aria-label="Search pets" placeholder="Name or level" value={search}
          onChange={event => setSearch(event.target.value)}
          className="min-w-0 rounded-lg border border-[#b99a4c]/60 bg-[#10291d] px-3 py-2 text-base text-amber-100 placeholder:text-amber-100/55"/>
        <select aria-label="Filter by rarity" value={rarity} onChange={event => setRarity(Number(event.target.value))}
          className="rounded-lg border border-[#b99a4c]/60 bg-[#10291d] px-2 text-sm text-amber-100">
          <option value={0}>All stars</option>
          {[5,4,3,2,1].map(stars => <option key={stars} value={stars}>{stars} ★</option>)}
        </select>
      </div>
      {inventory.isError ? <button className="underline" onClick={() => void inventory.refetch()}>Could not load pets · Retry</button>
        : inventory.isLoading ? <p role="status">Loading your pets…</p>
        : <>
          <p className="text-[11px] text-amber-100/65" role="status">{pets.length} of {total} pets · Rarity, level, name</p>
          {pets.length ? <div className="grid grid-cols-2 gap-2" data-testid="world-costume-pet-list">{pets.map(pet => {
            const stars=costumePetRarity(pet), name=costumePetName(pet);
            return <button key={pet.inventoryId} data-testid={"world-costume-pet-"+pet.inventoryId}
              type="button" aria-label={name} aria-pressed={selected?.inventoryId === pet.inventoryId} onClick={() => onSelect(pet)}
              className={"relative flex min-w-0 flex-col items-center gap-1 rounded-xl border p-2 text-center text-amber-100 " + (selected?.inventoryId === pet.inventoryId ? "border-amber-200 bg-[#245138]" : "border-[#b99a4c]/60 bg-[#173b2a]")}>
              <PetParkPetPortrait petInventoryId={pet.inventoryId} petTemplateId={pet.petTemplateId} hatchedImageUrl={pet.hatchedImageUrl} size={88}/>
              <span className="w-full break-words font-semibold">{name}</span>
              <span className="flex items-center justify-center gap-0.5" role="img" aria-label={stars+" of 5 rarity stars"}>
                {Array.from({length:5},(_,i)=><img key={i} src={cardStarImg} alt="" draggable={false}
                  className="h-3.5 w-3.5 object-contain" style={{opacity:i<stars?1:.22}}/>)}
              </span>
              <span className="text-[11px] text-amber-100/75">Level {costumePetLevel(pet)}</span>
            </button>;
          })}</div> : <p>{total ? "No pets match your filters." : "No hatched pets available."}</p>}
        </>}
    </div>
  </WorldBankPanel>;
}
