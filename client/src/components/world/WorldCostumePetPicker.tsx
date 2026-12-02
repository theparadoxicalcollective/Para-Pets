import { useQuery } from "@tanstack/react-query";
import PetParkPetPortrait from "@/components/PetParkPetPortrait";
import WorldBankPanel from "./WorldBankPanel";

export type CostumeDisplayPet = {
  inventoryId: string; name: string; petNickname?: string | null;
  petTemplateId?: string | null; hatchedImageUrl?: string | null;
  isHatched: boolean; isListed?: boolean; type?: string;
};

export default function WorldCostumePetPicker({selected, onSelect, onClose}: {
  selected: CostumeDisplayPet | null; onSelect: (pet: CostumeDisplayPet) => void; onClose: () => void;
}) {
  const inventory = useQuery<CostumeDisplayPet[]>({queryKey: ["/api/inventory"], staleTime: 0});
  const pets = (inventory.data ?? []).filter(p => p.isHatched && !p.isListed && (p.type == null || p.type === "pet"));
  return <WorldBankPanel title="Select Pet" onClose={onClose}>
    <div className="space-y-2 pt-3 text-sm">
      {inventory.isError ? <button className="underline" onClick={() => void inventory.refetch()}>Could not load pets · Retry</button>
        : inventory.isLoading ? <p role="status">Loading your pets…</p>
        : pets.length ? <div className="grid grid-cols-2 gap-2">{pets.map(pet => <button key={pet.inventoryId}
          type="button" aria-pressed={selected?.inventoryId === pet.inventoryId} onClick={() => onSelect(pet)}
          className="flex flex-col items-center gap-1 rounded-xl border border-[#b99a4c]/60 bg-[#173b2a] p-2 text-center text-amber-100">
          <PetParkPetPortrait petInventoryId={pet.inventoryId} petTemplateId={pet.petTemplateId} hatchedImageUrl={pet.hatchedImageUrl} size={80}/>
          <span className="w-full truncate">{pet.petNickname || pet.name}</span>
        </button>)}</div> : <p>No hatched pets available.</p>}
    </div>
  </WorldBankPanel>;
}
