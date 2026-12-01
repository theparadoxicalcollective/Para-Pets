import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { ClearingInventoryItem, ClearingLoadoutResponse, ClearingEquipmentSlot } from "@shared/clearingEquipment";
import { PLAYER_AVATAR_QUERY_KEY } from "@/lib/playerAvatarWardrobe";

const inventoryPath = "/api/clearing/inventory", loadoutPath = "/api/clearing/loadout";
export const clearingLoadoutQueryKey = (userId?: string) => [loadoutPath, userId ?? ""] as const;
export function useClearingEquipment(userId?: string, enabled = true) {
  const queryClient = useQueryClient();
  const inventoryKey = [inventoryPath, userId ?? ""] as const, loadoutKey = clearingLoadoutQueryKey(userId);
  const read = async <T,>(path: string, signal: AbortSignal): Promise<T> => {
    const response = await fetch(path, { credentials: "include", cache: "no-store", signal });
    if (!response.ok) throw new Error("Unable to load armor");
    return response.json();
  };
  const inventory = useQuery<ClearingInventoryItem[]>({ queryKey: inventoryKey, queryFn: ({signal}) => read(inventoryPath,signal), enabled: enabled && !!userId });
  const loadout = useQuery<ClearingLoadoutResponse>({ queryKey: loadoutKey, queryFn: ({signal}) => read(loadoutPath,signal), enabled: enabled && !!userId });
  const refresh = async () => Promise.all([
    queryClient.invalidateQueries({queryKey: inventoryKey}),
    queryClient.invalidateQueries({queryKey: loadoutKey}),
    queryClient.invalidateQueries({queryKey: PLAYER_AVATAR_QUERY_KEY}),
  ]);
  const update = async (data: ClearingLoadoutResponse) => {
    queryClient.setQueryData(loadoutKey,data);
    await Promise.all([queryClient.invalidateQueries({queryKey: inventoryKey}),
      queryClient.invalidateQueries({queryKey: PLAYER_AVATAR_QUERY_KEY})]);
  };
  const equip = useMutation({ mutationFn: async (inventoryId: string) => (await apiRequest("POST",loadoutPath+"/equip",{inventoryId})).json() as Promise<ClearingLoadoutResponse>, onSuccess: update });
  const unequip = useMutation({ mutationFn: async (slot: ClearingEquipmentSlot) => (await apiRequest("POST",loadoutPath+"/unequip",{slot})).json() as Promise<ClearingLoadoutResponse>, onSuccess: update });
  const sell = useMutation({ mutationFn: async (inventoryIds: string[]) => (await apiRequest("POST",inventoryPath+"/sell",{inventoryIds})).json(), onSuccess: async () => { await refresh(); await queryClient.invalidateQueries({queryKey:["/api/auth/me"]}); } });
  return { inventory, loadout, equip, unequip, sell, refresh };
}
