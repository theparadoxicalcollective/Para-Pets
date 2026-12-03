import { useState } from "react";
import { Check } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import PetParkPetPortrait from "@/components/PetParkPetPortrait";
import { costumeDisplayPets, costumePetLevel, costumePetName, costumePetRarity, type CostumeDisplayPet } from "@/lib/costumeShopPets";
import WorldBankPanel from "./WorldBankPanel";
import WorldPetPickerGallery, { WorldPetRarityStars } from "./WorldPetPickerGallery";

export type { CostumeDisplayPet } from "@/lib/costumeShopPets";

export default function WorldCostumePetPicker({selected, onSelect, onClose}: {
  selected: CostumeDisplayPet | null; onSelect: (pet: CostumeDisplayPet) => void; onClose: () => void;
}) {
  const inventory = useQuery<CostumeDisplayPet[]>({queryKey: ["/api/inventory"], staleTime: 0});
  const [rarity, setRarity] = useState(0);
  const pets = costumeDisplayPets(inventory.data ?? [],"",rarity);
  const total = costumeDisplayPets(inventory.data ?? []).length;
  return <WorldBankPanel swipeGallery title="Select Pet" onClose={onClose}>
    <div className="space-y-2 pt-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-xs text-[#633b09]" role="status">{pets.length} of {total} pets</p>
        <select aria-label="Filter by rarity" value={rarity} onChange={event => setRarity(Number(event.target.value))}
          className="min-h-9 rounded-lg border border-[#b99a4c]/60 bg-[#10291d] px-2 text-sm text-amber-100">
          <option value={0}>All stars</option>
          {[5,4,3,2,1].map(stars => <option key={stars} value={stars}>{stars} ★</option>)}
        </select>
      </div>
      {inventory.isError ? <button className="underline" onClick={() => void inventory.refetch()}>Could not load pets · Retry</button>
        : inventory.isLoading ? <p role="status">Loading your pets…</p>
        : <>
          {pets.length ? <WorldPetPickerGallery testId="world-costume-pet-list" count={pets.length} filterKey={String(rarity)}>{pets.map(pet => {
            const stars=costumePetRarity(pet), name=costumePetName(pet);
            return <button key={pet.inventoryId} data-testid={"world-costume-pet-"+pet.inventoryId}
              type="button" aria-label={name} aria-pressed={selected?.inventoryId === pet.inventoryId} onClick={() => onSelect(pet)}
              className="world-pet-picker-choice">
              {selected?.inventoryId === pet.inventoryId && <Check size={17} aria-hidden="true" className="absolute right-2 top-1 z-10 text-[#276329] drop-shadow-sm"/>}
              <PetParkPetPortrait className="world-pet-picker-art" petInventoryId={pet.inventoryId} petTemplateId={pet.petTemplateId} hatchedImageUrl={pet.hatchedImageUrl} size={88}/>
              <span className="w-full break-words font-semibold">{name}</span>
              <WorldPetRarityStars stars={stars}/>
              <span className="text-[11px]">Level {costumePetLevel(pet)}</span>
            </button>;
          })}</WorldPetPickerGallery> : <p>{total ? "No pets match your filters." : "No hatched pets available."}</p>}
        </>}
    </div>
  </WorldBankPanel>;
}
