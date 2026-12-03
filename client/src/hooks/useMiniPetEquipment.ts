import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { EquippedMiniPet } from "@/components/MiniPetRenderer";

export interface MiniPetInventoryItem {
  inventoryId: string; name: string; imageUrl: string | null; rarity: number;
  atkBoost: number; healthBoost: number; defBoost: number;
  animationStyle: "breath" | "float"; isListed: boolean; isEquipped: boolean;
}

/** Adornment shops share the same ownership, equipment and cache
 * lifecycle. Server rules still decide which companion can be equipped. */
export function useMiniPetEquipment(petInventoryId: string) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const inventory = useQuery<MiniPetInventoryItem[]>({
    queryKey: ["/api/mini-pets/inventory"], staleTime: 0,
  });
  const equipped = useQuery<{ equipped: EquippedMiniPet | null }>({
    queryKey: ["/api/pet", petInventoryId, "mini-pet"],
    queryFn: async () => (await apiRequest("GET", `/api/pet/${petInventoryId}/mini-pet`)).json(),
    staleTime: 0,
  });
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["/api/mini-pets/inventory"] }),
      qc.invalidateQueries({ queryKey: ["/api/pet", petInventoryId, "mini-pet"] }),
      qc.invalidateQueries({ queryKey: ["/api/inventory"] }),
      qc.invalidateQueries({ queryKey: ["/api/quests/ginny-mini-pet"] }),
    ]);
  };
  const equip = useMutation({
    mutationFn: async (miniPetInventoryId: string) =>
      (await apiRequest("POST", `/api/pet/${petInventoryId}/mini-pet/equip`, { miniPetInventoryId })).json(),
    onSuccess: refresh,
    onError: (error: Error) => toast({ title: "Could not equip Mini Pet", description: error.message, variant: "destructive" }),
  });
  const unequip = useMutation({
    mutationFn: async () => (await apiRequest("DELETE", `/api/pet/${petInventoryId}/mini-pet`)).json(),
    onSuccess: refresh,
    onError: (error: Error) => toast({ title: "Could not unequip Mini Pet", description: error.message, variant: "destructive" }),
  });
  return { inventory, equipped, equip, unequip, busy: equip.isPending || unequip.isPending };
}
