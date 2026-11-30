export type WorldDrop = {
  kind: "coin" | "essence" | "potion" | "egg" | "miniPet" | "adornment" | "clothing" | "item";
  assetId: string;
  name: string;
  imageUrl: string;
  quantity: number;
};
export type WorldPickup = { id: string; drops: WorldDrop[] };
export type WorldBagItem = WorldDrop & { key: string };

export function worldBagItems(pickups: WorldPickup[]): WorldBagItem[] {
  const entries = new Map<string, WorldBagItem>();
  for (const pickup of pickups) for (const [index, drop] of pickup.drops.entries()) {
    if (["coin", "essence", "potion"].includes(drop.kind)) {
      const key = JSON.stringify([drop.kind, drop.assetId]);
      const row = entries.get(key);
      if (row) row.quantity += drop.quantity;
      else entries.set(key, { ...drop, key });
    } else {
      for (let i = 0; i < drop.quantity; i++) {
        const key = JSON.stringify([pickup.id, index, i]);
        entries.set(key, { ...drop, quantity: 1, key });
      }
    }
  }
  return [...entries.values()];
}
