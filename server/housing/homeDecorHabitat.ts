import { and, asc, count, eq, inArray } from "drizzle-orm";
import { gameSettings, homeDecorItems, placedHomeDecor, playerFishInventory, shopItems, users } from "@shared/schema";
import { decorSwimKey, readDecorSwimAreas, type DecorSwimScene } from "@shared/decorSwimAreas";
import { homeDecorHabitatKey, homeTankSlot, homeTankTransferState, readHomeDecorHabitat, type HomeDecorHabitat } from "@shared/homeDecorHabitat";
import { decorFishCatalog } from "../routes/worldSwimAreas.routes";
import type { db } from "../db";

type Reader = Pick<typeof db, "select">;
type SettingsWriter = Reader & Pick<typeof db, "insert">;

export class HomeTankError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function saveHomeDecorHabitat(tx: SettingsWriter, decorId: string, patch?: Partial<HomeDecorHabitat>) {
  const key = homeDecorHabitatKey(decorId);
  const [row] = await tx.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, key));
  const habitat = { ...readHomeDecorHabitat(row?.value), ...patch };
  if (patch) {
    const value = JSON.stringify(habitat);
    await tx.insert(gameSettings).values({ key, value }).onConflictDoUpdate({ target: gameSettings.key, set: { value } });
  }
  return habitat;
}

export async function withHomeDecorHabitat<T>(db: Reader, rows: T[], decorId: (row: T) => string | null) {
  const keys = [...new Set(rows.flatMap(row => {
    const id = decorId(row);
    return id ? [homeDecorHabitatKey(id)] : [];
  }))];
  const settings = keys.length ? await db.select().from(gameSettings).where(inArray(gameSettings.key, keys)) : [];
  const values = new Map(settings.map(row => [row.key, row.value]));
  return rows.map(row => {
    const id = decorId(row);
    return id ? { ...row, homeHabitat: readHomeDecorHabitat(values.get(homeDecorHabitatKey(id))) } : row;
  }) as Array<T & { homeHabitat?: HomeDecorHabitat }>;
}

export async function returnHomeTankFish(tx: Pick<typeof db, "update">, placementIds: readonly string[], userId?: string) {
  if (!placementIds.length) return;
  await tx.update(playerFishInventory).set({ inAquarium: false, aquariumSlot: "main" }).where(and(
    inArray(playerFishInventory.aquariumSlot, placementIds.map(homeTankSlot)),
    userId ? eq(playerFishInventory.userId, userId) : undefined,
  ));
}

export async function moveHomeTankFish(db: typeof import("../db").db, userId: string, placementId: string, fishId: string, action: "add" | "remove") {
  return db.transaction(async tx => {
    // Match Home changes and other fish transfers. The owner's lock also
    // serializes concurrent adds before either can check tank capacity.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const [placement] = await tx.select().from(placedHomeDecor)
      .where(and(eq(placedHomeDecor.id, placementId), eq(placedHomeDecor.userId, userId))).for("update");
    if (!placement) throw new HomeTankError(404, "Tank not found.");
    const [decor] = await tx.select({ id: homeDecorItems.id }).from(homeDecorItems)
      .where(eq(homeDecorItems.id, placement.decorItemId)).for("share");
    if (!decor) throw new HomeTankError(404, "Tank not found.");

    const [fish] = await tx.select({ slot: playerFishInventory.aquariumSlot, inAquarium: playerFishInventory.inAquarium })
      .from(playerFishInventory).innerJoin(shopItems, eq(shopItems.id, playerFishInventory.shopItemId))
      .where(and(eq(playerFishInventory.id, fishId), eq(playerFishInventory.userId, userId),
        eq(shopItems.type, "fishing"), eq(shopItems.fishingType, "fish"))).for("update", { of: playerFishInventory });
    if (!fish) throw new HomeTankError(404, "Fish not found.");
    const slot = homeTankSlot(placementId);
    const state = homeTankTransferState(fish.slot, fish.inAquarium, slot, action);
    if (state === "unchanged") return { ok: true };
    if (state === "unavailable") throw new HomeTankError(409, "This fish is in another tank.");

    if (action === "add") {
      const [layout] = await tx.select({ value: gameSettings.value }).from(gameSettings)
        .where(eq(gameSettings.key, decorSwimKey("home", decor.id)));
      if (!readDecorSwimAreas(layout?.value).length) throw new HomeTankError(409, "This decoration needs a swim area.");
      const habitat = await saveHomeDecorHabitat(tx, decor.id);
      const [fishCount] = await tx.select({ total: count() }).from(playerFishInventory).where(and(
        eq(playerFishInventory.userId, userId), eq(playerFishInventory.aquariumSlot, slot),
        eq(playerFishInventory.inAquarium, true),
      ));
      if (fishCount.total >= habitat.fishCapacity) throw new HomeTankError(409, "This tank is full.");
    }
    await tx.update(playerFishInventory).set({ inAquarium: action === "add", aquariumSlot: action === "add" ? slot : "main" })
      .where(and(eq(playerFishInventory.id, fishId), eq(playerFishInventory.userId, userId)));
    return { ok: true };
  });
}

/** Only species and display placements are sent with the scene, including to visitors. */
export async function withHomeTankFish<T extends { id: string; item: { decorSwim?: DecorSwimScene } }>(db: Reader, userId: string, rows: T[]) {
  const slots = rows.filter(row => row.item.decorSwim?.swimAreas.length).map(row => homeTankSlot(row.id));
  if (!slots.length) return rows;
  const fish = await db.select({ slot: playerFishInventory.aquariumSlot, fishId: playerFishInventory.shopItemId })
    .from(playerFishInventory).where(and(eq(playerFishInventory.userId, userId), inArray(playerFishInventory.aquariumSlot, slots),
      eq(playerFishInventory.inAquarium, true))).orderBy(asc(playerFishInventory.id));
  const bySlot = new Map<string, string[]>();
  for (const row of fish) {
    const tank = bySlot.get(row.slot);
    if (tank) tank.push(row.fishId); else bySlot.set(row.slot, [row.fishId]);
  }
  const catalog = await decorFishCatalog(db, [...new Set(fish.map(row => row.fishId))]);
  const byId = new Map(catalog.map(entry => [entry.id, entry]));
  return rows.map(row => {
    const scene = row.item.decorSwim;
    const tank = bySlot.get(homeTankSlot(row.id));
    if (!scene?.swimAreas.length || !tank?.length) return row;
    const swimFish = new Map(scene.swimFish.map(fish => [fish.id, fish]));
    const swimAreas = scene.swimAreas.map(area => ({ ...area, fish: [...area.fish] }));
    tank.forEach((fishId, index) => {
      const entry = byId.get(fishId);
      if (!entry) return;
      swimFish.set(fishId, entry);
      swimAreas[index % swimAreas.length].fish.push({
        id: row.id + "-fish-" + index, fishId, x: .24 + (index % 4) * .17, y: .28 + (index % 3) * .18,
      });
    });
    return { ...row, item: { ...row.item, decorSwim: { swimAreas, swimFish: [...swimFish.values()] } } };
  });
}
