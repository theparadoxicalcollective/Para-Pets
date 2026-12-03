import { randomUUID } from "node:crypto";
import { and, eq, sql, count } from "drizzle-orm";
import {
  gameSettings, homeDecorItems, playerFishInventory, shopItems, userHomeDecorInventory, userInventory, users,
  worldBankLockBoxes, worldBankLockBoxSlots, worldBankLockBoxReceipts, worldScenePlacements,
} from "@shared/schema";
import { getGameItemCategory } from "@shared/itemTaxonomy";
import { defaultLockBoxTiles, LOCK_BOX_CAPACITY, lockBoxLayoutKey, parseLockBoxTiles,
  type LockBoxContents, type LockBoxItem, type LockBoxLayout, type LockBoxMutation, type LockBoxState } from "@shared/worlds/worldBankLockBoxes";
import { BankError, bankBuildingFilter, bankConfig, balances, resolveBank, type Store, type Tx, type Bank, type Viewer } from "./worldBanks";

type Database = Store | Tx;
const boxFilter = (buildingId: string, userId: string, number: number) => and(
  eq(worldBankLockBoxes.buildingId, buildingId), eq(worldBankLockBoxes.userId, userId), eq(worldBankLockBoxes.number, number));
const slotFilter = (buildingId: string, userId: string, number: number) => and(
  eq(worldBankLockBoxSlots.buildingId, buildingId), eq(worldBankLockBoxSlots.userId, userId), eq(worldBankLockBoxSlots.number, number));
const custodyOwner = (id: string) => "bank-vault:" + id;
export async function lockBoxLayout(db: Database, bank: Bank): Promise<LockBoxLayout> {
  const [row] = await db.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, lockBoxLayoutKey(bank.worldId, bank.buildingId)));
  if (!row) return { revision: 0, tiles: defaultLockBoxTiles(bank.lockBoxCount) };
  const saved = JSON.parse(row.value);
  const tiles = parseLockBoxTiles(saved.tiles, bank.lockBoxCount);
  return { revision: saved.revision, tiles: tiles ?? defaultLockBoxTiles(bank.lockBoxCount) };
}
export async function getLockBoxLayout(db: Store, worldId: string, buildingId: string) {
  const bank = await bankConfig(db, worldId, buildingId);
  if (!bank) throw new BankError(404, "Bank not found.");
  return lockBoxLayout(db, bank);
}
export async function saveLockBoxLayout(db: Store, worldId: string, buildingId: string, revision: number, tiles: unknown) {
  return db.transaction(async tx => {
    await tx.select({ id: worldScenePlacements.id }).from(worldScenePlacements).where(bankBuildingFilter(worldId, buildingId)).for("update");
    const bank = await bankConfig(tx, worldId, buildingId);
    if (!bank) throw new BankError(404, "Bank not found.");
    const current = await lockBoxLayout(tx, bank);
    if (current.revision !== revision) throw new BankError(409, "The layout changed. Reload and try again.");
    const parsed = parseLockBoxTiles(tiles, bank.lockBoxCount);
    if (!parsed) throw new BankError(400, "Keep every numbered box convex, separate and inside the Lock Boxes button.");
    const result = { revision: revision + 1, tiles: parsed };
    const key = lockBoxLayoutKey(worldId, buildingId), value = JSON.stringify(result);
    await tx.insert(gameSettings).values({ key, value }).onConflictDoUpdate({ target: gameSettings.key, set: { value } });
    return result;
  });
}
export async function lockBoxSummary(db: Database, bank: Bank, userId: string): Promise<LockBoxState> {
  const owned = await db.select({ number: worldBankLockBoxes.number, occupied: count(worldBankLockBoxSlots.id) })
    .from(worldBankLockBoxes).leftJoin(worldBankLockBoxSlots, and(
      eq(worldBankLockBoxSlots.buildingId, worldBankLockBoxes.buildingId), eq(worldBankLockBoxSlots.userId, worldBankLockBoxes.userId),
      eq(worldBankLockBoxSlots.number, worldBankLockBoxes.number)))
    .where(and(eq(worldBankLockBoxes.buildingId, bank.buildingId), eq(worldBankLockBoxes.userId, userId)))
    .groupBy(worldBankLockBoxes.number).orderBy(worldBankLockBoxes.number);
  return { price: bank.lockBoxPrice, count: bank.lockBoxCount, owned };
}
async function member(tx: Tx, worldId: string, buildingId: string, viewer: Viewer, write: boolean) {
  const resolved = await resolveBank(tx, worldId, buildingId, viewer, write);
  if (!resolved) throw new BankError(404, "Bank not found.");
  const state = await balances(tx, resolved.bank, viewer.id, write);
  if (!state.account) throw new BankError(403, "Open an account with this bank first.");
  return { bank: resolved.bank, state };
}
async function requireBox(tx: Tx, buildingId: string, userId: string, number: number) {
  const [box] = await tx.select().from(worldBankLockBoxes).where(boxFilter(buildingId, userId, number));
  if (!box) throw new BankError(403, "Purchase this lock box first.");
}
export async function purchaseLockBox(db: Store, worldId: string, buildingId: string, viewer: Viewer, number: number, quotedPrice: number) {
  return db.transaction(async tx => {
    const { bank, state } = await member(tx, worldId, buildingId, viewer, true);
    if (number < 1 || number > bank.lockBoxCount) throw new BankError(404, "That lock box is not available.");
    const [owned] = await tx.select().from(worldBankLockBoxes).where(boxFilter(buildingId, viewer.id, number));
    if (owned) return { coins: state.coins, boxes: await lockBoxSummary(tx, bank, viewer.id) };
    if (quotedPrice !== bank.lockBoxPrice) throw new BankError(409, "The lock box price changed. Review the new quote.");
    if (state.coins < bank.lockBoxPrice) throw new BankError(400, "You don't have enough coins for this lock box.");
    const coins = state.coins - bank.lockBoxPrice;
    await tx.update(users).set({ coins }).where(eq(users.id, viewer.id));
    await tx.insert(worldBankLockBoxes).values({ buildingId, userId: viewer.id, number, pricePaid: bank.lockBoxPrice });
    return { coins, boxes: await lockBoxSummary(tx, bank, viewer.id) };
  });
}
const catalogFields = { name: shopItems.name, imageUrl: shopItems.imageUrl, type: shopItems.type,
  fishingType: shopItems.fishingType, rarity: shopItems.rarity, starRarity: shopItems.starRarity };
function eligibleCategory(type: string, fishingType: string | null) {
  const category = getGameItemCategory({ type, fishingType });
  return category !== "pets" && category !== "homes" && category !== "fish" && type.trim().toLowerCase() !== "npc";
}
/** All persistent equip references are checked again inside the write transaction.
 * Stack rows with reserved copies are conservatively excluded until unequipped. */
const freeInventory = (id: typeof userInventory.id) => sql`
  NOT EXISTS (SELECT 1 FROM pet_equipped_accessories WHERE accessory_inventory_id = ${id})
  AND NOT EXISTS (SELECT 1 FROM pet_equipped_costumes WHERE costume_inventory_id = ${id})
  AND NOT EXISTS (SELECT 1 FROM pet_equipped_mini_pets WHERE mini_pet_inventory_id = ${id})
  AND NOT EXISTS (SELECT 1 FROM player_avatar_equipment WHERE inventory_id = ${id})
  AND NOT EXISTS (SELECT 1 FROM user_clearing_loadouts WHERE ${id} IN (helmet_inventory_id, weapon_inventory_id, armor_inventory_id, charm_inventory_id, boots_inventory_id))
  AND NOT EXISTS (SELECT 1 FROM player_fishing_equipment WHERE ${id} IN (pole_inventory_id, bait_inventory_id))
  AND NOT EXISTS (SELECT 1 FROM fishing_attempts WHERE status = 'pending' AND expires_at > now() AND ${id} IN (pole_inventory_id, bait_inventory_id))
  AND NOT EXISTS (SELECT 1 FROM pet_house_positions WHERE inventory_id = ${id})
  AND NOT EXISTS (SELECT 1 FROM user_ginny_mini_pet_quests WHERE mini_pet_inventory_id = ${id} AND reward_claimed_at IS NULL)
`;
async function candidates(tx: Tx, userId: string): Promise<LockBoxItem[]> {
  const [inventory, fish, decor] = await Promise.all([
    tx.select({ ...catalogFields, id: userInventory.id, quantity: userInventory.quantity }).from(userInventory)
      .innerJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
      .where(and(eq(userInventory.userId, userId), eq(userInventory.isListed, false), sql`${userInventory.quantity} > 0`, freeInventory(userInventory.id))),
    tx.select({ ...catalogFields, id: playerFishInventory.id }).from(playerFishInventory).innerJoin(shopItems, eq(playerFishInventory.shopItemId, shopItems.id))
      .where(and(eq(playerFishInventory.userId, userId), eq(playerFishInventory.inAquarium, false))),
    tx.select({ id: userHomeDecorInventory.id, quantity: userHomeDecorInventory.quantity, name: homeDecorItems.name, imageUrl: homeDecorItems.imageUrl })
      .from(userHomeDecorInventory).innerJoin(homeDecorItems, eq(userHomeDecorInventory.decorItemId, homeDecorItems.id))
      .where(and(eq(userHomeDecorInventory.userId, userId), sql`${userHomeDecorInventory.quantity} > 0`)),
  ]);
  return [
    ...inventory.filter(i => eligibleCategory(i.type, i.fishingType)).map(i => ({ ...i, source: "inventory" as const, category: getGameItemCategory(i) })),
    ...fish.map(i => ({ ...i, quantity: 1, source: "fish" as const, category: "fish" as const })),
    ...decor.map(i => ({ ...i, source: "decor" as const, category: "decor" as const })),
  ];
}
export async function getLockBoxCandidates(db: Store, worldId: string, buildingId: string, viewer: Viewer, number: number) {
  return db.transaction(async tx => {
    await member(tx, worldId, buildingId, viewer, false);
    await requireBox(tx, buildingId, viewer.id, number);
    return candidates(tx, viewer.id);
  });
}
async function contents(tx: Tx, buildingId: string, userId: string, number: number): Promise<LockBoxContents> {
  const slots = await tx.select({ slot: worldBankLockBoxSlots.slot, id: worldBankLockBoxSlots.id,
    inventoryId: worldBankLockBoxSlots.inventoryId, fishId: worldBankLockBoxSlots.fishId, decorId: worldBankLockBoxSlots.decorId,
    ...catalogFields, decorName: homeDecorItems.name, decorImage: homeDecorItems.imageUrl })
    .from(worldBankLockBoxSlots)
    .leftJoin(shopItems, eq(worldBankLockBoxSlots.shopItemId, shopItems.id))
    .leftJoin(homeDecorItems, eq(worldBankLockBoxSlots.decorItemId, homeDecorItems.id))
    .where(slotFilter(buildingId, userId, number)).orderBy(worldBankLockBoxSlots.slot);
  return { number, slots: slots.map(s => ({ slot: s.slot, id: s.id, quantity: 1,
    source: s.fishId ? "fish" : s.decorId ? "decor" : "inventory",
    name: s.name ?? s.decorName ?? "Stored item", imageUrl: s.imageUrl ?? s.decorImage,
    category: s.fishId ? "fish" : s.decorId ? "decor" : getGameItemCategory(s),
    rarity: s.rarity, starRarity: s.starRarity })) };
}
export async function getLockBoxContents(db: Store, worldId: string, buildingId: string, viewer: Viewer, number: number) {
  return db.transaction(async tx => {
    await member(tx, worldId, buildingId, viewer, false);
    await requireBox(tx, buildingId, viewer.id, number);
    return contents(tx, buildingId, viewer.id, number);
  });
}
export async function secureItem(tx: Tx, userId: string, id: string, source: LockBoxMutation["source"], owner: string) {
  const unavailable = () => new BankError(409, "That item is no longer available. Unequip or return it to your bag first.");
  if (source === "inventory") {
    const [row] = await tx.select().from(userInventory).where(and(eq(userInventory.id, id), eq(userInventory.userId, userId))).for("update");
    if (!row || row.isListed || row.quantity < 1) throw unavailable();
    const [item] = await tx.select(catalogFields).from(shopItems).where(eq(shopItems.id, row.shopItemId)).for("share");
    const [free] = await tx.select({ id: userInventory.id }).from(userInventory).where(and(eq(userInventory.id, id), freeInventory(userInventory.id)));
    if (!item || !free || !eligibleCategory(item.type, item.fishingType)) throw unavailable();
    let storedId = id;
    if (row.quantity > 1) {
      storedId = randomUUID();
      await tx.update(userInventory).set({ quantity: sql`${userInventory.quantity} - 1` }).where(eq(userInventory.id, id));
      await tx.insert(userInventory).values({ ...row, id: storedId, userId: owner, quantity: 1 });
    } else await tx.update(userInventory).set({ userId: owner }).where(eq(userInventory.id, id));
    return { inventoryId: storedId, shopItemId: row.shopItemId };
  }
  if (source === "fish") {
    const [row] = await tx.select().from(playerFishInventory).where(and(eq(playerFishInventory.id, id), eq(playerFishInventory.userId, userId))).for("update");
    if (!row || row.inAquarium) throw unavailable();
    await tx.update(playerFishInventory).set({ userId: owner }).where(eq(playerFishInventory.id, id));
    return { fishId: id, shopItemId: row.shopItemId };
  }
  if (source === "decor") {
    const [row] = await tx.select().from(userHomeDecorInventory).where(and(eq(userHomeDecorInventory.id, id), eq(userHomeDecorInventory.userId, userId))).for("update");
    if (!row || row.quantity < 1) throw unavailable();
    let storedId = id;
    if (row.quantity > 1) {
      storedId = randomUUID();
      await tx.update(userHomeDecorInventory).set({ quantity: sql`${userHomeDecorInventory.quantity} - 1` }).where(eq(userHomeDecorInventory.id, id));
      await tx.insert(userHomeDecorInventory).values({ ...row, id: storedId, userId: owner, quantity: 1 });
    } else await tx.update(userHomeDecorInventory).set({ userId: owner }).where(eq(userHomeDecorInventory.id, id));
    return { decorId: storedId, decorItemId: row.decorItemId };
  }
  throw new BankError(400, "Unknown inventory source.");
}
async function releaseItem(tx: Tx, userId: string, slot: typeof worldBankLockBoxSlots.$inferSelect) {
  // Release the link first, within this transaction, so the custody guard
  // allows the physical row to return to its owner. Any failure rolls back both.
  await tx.delete(worldBankLockBoxSlots).where(eq(worldBankLockBoxSlots.id, slot.id));
  const owner = custodyOwner(slot.id);
  let restored: unknown[] = [];
  if (slot.inventoryId) restored = await tx.update(userInventory).set({ userId }).where(and(eq(userInventory.id, slot.inventoryId), eq(userInventory.userId, owner))).returning({ id: userInventory.id });
  else if (slot.fishId) restored = await tx.update(playerFishInventory).set({ userId }).where(and(eq(playerFishInventory.id, slot.fishId), eq(playerFishInventory.userId, owner))).returning({ id: playerFishInventory.id });
  else if (slot.decorId && slot.decorItemId) {
    const [existing] = await tx.select({ id: userHomeDecorInventory.id }).from(userHomeDecorInventory)
      .where(and(eq(userHomeDecorInventory.userId, userId), eq(userHomeDecorInventory.decorItemId, slot.decorItemId))).for("update");
    if (existing) {
      restored = await tx.delete(userHomeDecorInventory).where(and(eq(userHomeDecorInventory.id, slot.decorId), eq(userHomeDecorInventory.userId, owner))).returning({ id: userHomeDecorInventory.id });
      if (restored.length) await tx.update(userHomeDecorInventory).set({ quantity: sql`${userHomeDecorInventory.quantity} + 1` }).where(eq(userHomeDecorInventory.id, existing.id));
    } else restored = await tx.update(userHomeDecorInventory).set({ userId }).where(and(eq(userHomeDecorInventory.id, slot.decorId), eq(userHomeDecorInventory.userId, owner))).returning({ id: userHomeDecorInventory.id });
  }
  if (restored.length !== 1) throw new BankError(409, "This item could not be retrieved. It remains in your lock box.");
}
export async function moveLockBoxItem(db: Store, worldId: string, buildingId: string, viewer: Viewer, number: number, input: LockBoxMutation) {
  return db.transaction(async tx => {
    const { bank } = await member(tx, worldId, buildingId, viewer, true);
    await requireBox(tx, buildingId, viewer.id, number);
    const [receipt] = await tx.select().from(worldBankLockBoxReceipts).where(and(eq(worldBankLockBoxReceipts.userId, viewer.id), eq(worldBankLockBoxReceipts.actionId, input.actionId)));
    if (receipt) {
      if (receipt.buildingId !== buildingId || receipt.number !== number || receipt.kind !== input.kind ||
        receipt.itemId !== input.itemId || receipt.source !== (input.source ?? null)) throw new BankError(409, "This request reference has already been used.");
    } else {
      const slots = await tx.select().from(worldBankLockBoxSlots).where(slotFilter(buildingId, viewer.id, number));
      if (input.kind === "deposit") {
        const slot = Array.from({ length: LOCK_BOX_CAPACITY }, (_, i) => i + 1).find(i => !slots.some(s => s.slot === i));
        if (!slot) throw new BankError(409, "This lock box is full.");
        const id = randomUUID();
        const asset = await secureItem(tx, viewer.id, input.itemId, input.source, custodyOwner(id));
        await tx.insert(worldBankLockBoxSlots).values({ id, buildingId, userId: viewer.id, number, slot, ...asset });
      } else {
        const slot = slots.find(s => s.id === input.itemId);
        if (!slot) throw new BankError(409, "That item is no longer in this lock box.");
        await releaseItem(tx, viewer.id, slot);
      }
      await tx.insert(worldBankLockBoxReceipts).values({ userId: viewer.id, actionId: input.actionId, buildingId, number, kind: input.kind, itemId: input.itemId, source: input.source });
    }
    return { contents: await contents(tx, buildingId, viewer.id, number), boxes: await lockBoxSummary(tx, bank, viewer.id) };
  });
}
export async function getPlayerLockBoxState(db: Store, worldId: string, buildingId: string, viewer: Viewer) {
  return db.transaction(async tx => {
    const resolved = await resolveBank(tx, worldId, buildingId, viewer, false);
    if (!resolved) throw new BankError(404, "Bank not found.");
    const [layout, boxes] = await Promise.all([lockBoxLayout(tx, resolved.bank), lockBoxSummary(tx, resolved.bank, viewer.id)]);
    return { layout, boxes };
  });
}
