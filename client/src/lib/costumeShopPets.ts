import { compareInventoryByRarityThenName, inventoryStarRarity, type InventorySortable } from "./inventorySort";

export type CostumeDisplayPet = InventorySortable & {
  inventoryId: string;
  petTemplateId?: string | null;
  hatchedImageUrl?: string | null;
  petLevel?: number | null;
  isHatched: boolean;
  isListed?: boolean;
  type?: string;
};

export const costumePetRarity = (pet: CostumeDisplayPet) => Math.max(1, Math.min(5, Math.round(inventoryStarRarity(pet) || 1)));
export const costumePetLevel = (pet: CostumeDisplayPet) => Math.max(1, pet.petLevel ?? 1);
export const costumePetName = (pet: CostumeDisplayPet) => pet.petNickname?.trim() || pet.name;

export function costumeDisplayPets(inventory: readonly CostumeDisplayPet[], search = "", rarity = 0) {
  const term = search.trim().toLowerCase();
  return inventory.filter(pet => pet.isHatched === true && !pet.isListed && (pet.type == null || pet.type === "pet")
    && (!rarity || costumePetRarity(pet) === rarity)
    && (!term || [costumePetName(pet), pet.name, "level " + costumePetLevel(pet)].some(value => value.toLowerCase().includes(term))))
    .sort((a,b) => costumePetRarity(b) - costumePetRarity(a) || costumePetLevel(b) - costumePetLevel(a)
      || compareInventoryByRarityThenName(a,b));
}
