import { attractionSceneDenial } from "./attractionSceneAccess";
import { and, eq, max, gt } from "drizzle-orm";
import { gameSettings, npcPhases, shopItems, users, worldBankAccounts, worldBanks, worldBankTransfers, worldBankLockBoxes, worldSceneAssets, worldScenePlacements } from "@shared/schema";
import { isNpcPhase } from "@shared/npcPhases";
import { isRetiredWorldNpc } from "@shared/worlds/worldNpcNames";
import { canPreviewLockedWorld, effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import { isWorldSceneId } from "@shared/worlds/worldAttractions";
import { EMPTY_ROOM_BUTTONS, parseRoomButtons, roomButtonKey, type RoomButtonScene } from "@shared/worlds/worldRoomButtons";
import { BANK_DEFAULTS, DEFAULT_BANKER_PLACEMENT, bankerPlacementKey, parseBankerPosition, bankButtonAction, bankOpeningFee, bankTransfer, installBankButtons, type BankBalances, type BankConfig, type Banker, type BankerPlacement, type BankerPosition, type BankSettings, type BankState, type BankTransferKind } from "@shared/worlds/worldBanks";
import { lockBoxLayoutKey, validLockBoxNumber } from "@shared/worlds/worldBankLockBoxes";
import { randomUUID } from "node:crypto";
import type { db as database } from "./db";

export type Store = typeof database;
export type Tx = Parameters<Parameters<Store["transaction"]>[0]>[0];
export type Bank = typeof worldBanks.$inferSelect;
export type Viewer = { id: string; isAdmin?: boolean; isModerator?: boolean };
export class BankError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const bankBuildingFilter = (worldId: string, buildingId: string) => and(
  eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, buildingId), eq(worldScenePlacements.kind, "building"),
);

export async function bankConfig(db: Store | Tx, worldId: string, buildingId: string) {
  const [bank] = await db.select().from(worldBanks).where(and(eq(worldBanks.worldId, worldId), eq(worldBanks.buildingId, buildingId)));
  return bank ?? null;
}
export async function loadBankerPlacement(db: Store | Tx, worldId: string, buildingId: string): Promise<BankerPlacement> {
  const [row] = await db.select({ value: gameSettings.value }).from(gameSettings)
    .where(eq(gameSettings.key, bankerPlacementKey(worldId, buildingId)));
  if (!row) return { ...DEFAULT_BANKER_PLACEMENT };
  const saved = JSON.parse(row.value);
  const position = parseBankerPosition(saved);
  if (!position || !Number.isSafeInteger(saved.revision) || saved.revision < 0)
    throw new BankError(409, "The banker's placement needs to be repaired.");
  return { ...position, revision: saved.revision };
}
export async function getAdminBankConfig(db: Store, worldId: string, buildingId: string): Promise<BankConfig | null> {
  const bank = await bankConfig(db, worldId, buildingId);
  if (!bank) return null;
  return { ...bank, bankerPlacement: await loadBankerPlacement(db, worldId, buildingId) };
}
export async function saveBankerPlacement(db: Store, worldId: string, buildingId: string, npcId: string,
  bankRevision: number, revision: number, position: BankerPosition): Promise<BankerPlacement> {
  return db.transaction(async tx => {
    const [building] = await tx.select({ id: worldScenePlacements.id }).from(worldScenePlacements)
      .where(bankBuildingFilter(worldId, buildingId)).for("update");
    if (!building) throw new BankError(404, "Building not found.");
    const bank = await bankConfig(tx, worldId, buildingId);
    if (!bank || !bank.bankerNpcId || bank.bankerNpcId !== npcId || bank.revision !== bankRevision)
      throw new BankError(409, "The banker or bank settings have changed. Reopen the placement editor.");
    if (!await catalogBanker(tx, npcId)) throw new BankError(409, "This banker is no longer available.");
    const current = await loadBankerPlacement(tx, worldId, buildingId);
    if (current.revision !== revision) throw new BankError(409, "The banker moved in another editor. Reopen the placement editor.");
    const placement = { ...position, revision: revision + 1 };
    const key = bankerPlacementKey(worldId, buildingId), value = JSON.stringify(placement);
    await tx.insert(gameSettings).values({ key, value }).onConflictDoUpdate({ target: gameSettings.key, set: { value } });
    return placement;
  });
}
export async function hasBankMembers(db: Store | Tx, buildingId: string): Promise<boolean> {
  const [member] = await db.select({ userId: worldBankAccounts.userId }).from(worldBankAccounts).where(eq(worldBankAccounts.buildingId, buildingId)).limit(1);
  return !!member;
}
export async function loadButtons(db: Store | Tx, worldId: string, buildingId: string): Promise<RoomButtonScene> {
  const [row] = await db.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, roomButtonKey(worldId, buildingId)));
  if (!row) return EMPTY_ROOM_BUTTONS;
  const saved = JSON.parse(row.value);
  const buttons = parseRoomButtons(saved.buttons);
  if (!buttons || !Number.isSafeInteger(saved.revision) || saved.revision < 0) throw new BankError(409, "Room buttons need to be repaired before configuring this bank.");
  return { revision: saved.revision, buttons, costumeShop: saved.costumeShop, roomPurpose: saved.roomPurpose, hatcheryNpc: saved.hatcheryNpc };
}
export async function saveButtons(tx: Tx, worldId: string, buildingId: string, scene: RoomButtonScene) {
  const key = roomButtonKey(worldId, buildingId), value = JSON.stringify(scene);
  await tx.insert(gameSettings).values({ key, value }).onConflictDoUpdate({ target: gameSettings.key, set: { value } });
}
export async function catalogBanker(db: Pick<Store, "select">, npcId: string): Promise<Banker | null> {
  const [npc] = await db.select({ id: shopItems.id, name: shopItems.name, imageUrl: shopItems.imageUrl })
    .from(shopItems).where(and(eq(shopItems.id, npcId), eq(shopItems.type, "npc"), eq(shopItems.worldId, "__npc_catalog__")));
  if (!npc?.imageUrl || isRetiredWorldNpc(npc.name)) return null;
  const phases: Banker["phases"] = {};
  for (const row of await db.select({ phase: npcPhases.phase, imageUrl: npcPhases.imageUrl }).from(npcPhases).where(eq(npcPhases.npcId, npc.id))) {
    if (isNpcPhase(row.phase) && row.imageUrl) phases[row.phase] = row.imageUrl;
  }
  return { ...npc, imageUrl: npc.imageUrl, phases };
}
export async function saveBankConfig(db: Store, worldId: string, buildingId: string, enabled: boolean, revision: number, settings?: BankSettings) {
  return db.transaction(tx => saveBankConfigInTransaction(tx, worldId, buildingId, enabled, revision, settings));
}
export async function saveBankConfigInTransaction(tx: Tx, worldId: string, buildingId: string, enabled: boolean, revision: number, settings?: BankSettings) {
    // Every bank write and room-button edit locks the same building first.
    const [building] = await tx.select({ id: worldScenePlacements.id, isShop: worldScenePlacements.isShop, legacyLocationId: worldScenePlacements.legacyLocationId, assetId: worldScenePlacements.assetId }).from(worldScenePlacements).where(bankBuildingFilter(worldId, buildingId)).for("update");
    if (!building) throw new BankError(404, "Building not found.");
    const existing = await bankConfig(tx, worldId, buildingId);
    if ((existing?.revision ?? 0) !== revision) throw new BankError(409, "Bank settings changed. Reload and try again.");
    if (!enabled) {
      if (!existing) return null;
      if (await hasBankMembers(tx, buildingId)) throw new BankError(409, "This bank has members and cannot be turned off.");
      const scene = await loadButtons(tx, worldId, buildingId);
      // Keep the authored positions for a future bank but remove live action IDs.
      await saveButtons(tx, worldId, buildingId, { revision: scene.revision + 1,
        buttons: scene.buttons.map(b => bankButtonAction(b.id) ? { ...b, id: randomUUID() } : b) });
      await tx.delete(gameSettings).where(eq(gameSettings.key, lockBoxLayoutKey(worldId, buildingId)));
      await tx.delete(gameSettings).where(eq(gameSettings.key, bankerPlacementKey(worldId, buildingId)));
      await tx.delete(worldBanks).where(eq(worldBanks.buildingId, buildingId));
      return null;
    }
    if (building.isShop || building.legacyLocationId) throw new BankError(409, "Turn off Shop and remove any old-world page link before enabling a bank.");
    if (settings?.bankerNpcId && settings.bankerNpcId !== existing?.bankerNpcId && !await catalogBanker(tx, settings.bankerNpcId))
      throw new BankError(400, "Choose an existing NPC with artwork.");
    if (existing) {
      if (!settings) return existing;
      if (settings.lockBoxCount < existing.lockBoxCount) {
        const [owned] = await tx.select({ number: worldBankLockBoxes.number }).from(worldBankLockBoxes)
          .where(and(eq(worldBankLockBoxes.buildingId, buildingId), gt(worldBankLockBoxes.number, settings.lockBoxCount))).limit(1);
        if (owned) throw new BankError(409, "A member owns a lock box above that number. Increase the count to keep their box accessible.");
      }
      if (settings.lockBoxCount !== existing.lockBoxCount) {
        const key = lockBoxLayoutKey(worldId, buildingId);
        const [saved] = await tx.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, key));
        if (saved) {
          const revision = JSON.parse(saved.value).revision + 1;
          await tx.update(gameSettings).set({ value: JSON.stringify({ revision, tiles: [] }) }).where(eq(gameSettings.key, key));
        }
      }
      const [bank] = await tx.update(worldBanks).set({ ...settings, revision: revision + 1 }).where(eq(worldBanks.buildingId, buildingId)).returning();
      return bank;
    }
    // Coordinate enabling a bank with admin removal of its shared interior.
    // Once enabled the interior may be replaced, but not cleared.
    if (building.assetId) await tx.select({ id: worldSceneAssets.id }).from(worldSceneAssets)
      .where(and(eq(worldSceneAssets.worldId, worldId), eq(worldSceneAssets.id, building.assetId))).for("update");
    const scene = await loadButtons(tx, worldId, buildingId);
    if (scene.roomPurpose) throw new BankError(409, "Turn off the other building type before enabling a bank.");
    if (scene.costumeShop) throw new BankError(409, "Turn off Costume Shop before enabling a bank.");
    const buttons = installBankButtons(scene.buttons);
    if (!buttons) throw new BankError(409, "Remove unused room buttons to make space for the three bank buttons.");
    await saveButtons(tx, worldId, buildingId, { revision: scene.revision + 1, buttons });
    const [bank] = await tx.insert(worldBanks).values({ buildingId, worldId, ...(settings ?? BANK_DEFAULTS) }).returning();
    return bank;
}

export async function resolveBank(tx: Tx, worldId: string, buildingId: string, viewer: Viewer, lock: boolean) {
  if (!isWorldSceneId(worldId)) throw new BankError(404, "Unknown world.");
  const denial = await attractionSceneDenial(tx, worldId, viewer);
  if (denial) throw new BankError(denial.status, denial.message);
  if (!canPreviewLockedWorld(viewer)) {
    const [row] = await tx.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, worldLockKey(worldId)));
    if (effectiveWorldLocked(worldId, row?.value)) throw new BankError(403, "Coming Soon");
  }
  const query = tx.select({ id: worldScenePlacements.id, isShop: worldScenePlacements.isShop, legacyLocationId: worldScenePlacements.legacyLocationId, assetId: worldScenePlacements.assetId }).from(worldScenePlacements).where(bankBuildingFilter(worldId, buildingId));
  const [building] = await (lock ? query.for("update") : query);
  if (!building) throw new BankError(404, "Building not found.");
  const bank = await bankConfig(tx, worldId, buildingId);
  if (!bank) return null;
  const [art] = await tx.select({ name: worldSceneAssets.name, interior: worldSceneAssets.interiorImageUrl })
    .from(worldSceneAssets).where(and(eq(worldSceneAssets.worldId, worldId), eq(worldSceneAssets.id, building.assetId!)));
  if (building.isShop || building.legacyLocationId || !art?.interior)
    throw new BankError(409, "This bank's room is not ready.");
  return { bank, name: art.name };
}
export async function balances(tx: Tx, bank: Bank, userId: string, lockUser: boolean): Promise<BankBalances> {
  // Lock the player row across *all* banks before reading the fee history or
  // changing coins. This serializes simultaneous joins and transfers.
  const query = tx.select({ coins: users.coins }).from(users).where(eq(users.id, userId));
  const [player] = await (lockUser ? query.for("update") : query);
  if (!player) throw new BankError(401, "Sign in to use the bank.");
  const [account] = await tx.select({ balance: worldBankAccounts.balance, openingFee: worldBankAccounts.openingFee }).from(worldBankAccounts)
    .where(and(eq(worldBankAccounts.buildingId, bank.buildingId), eq(worldBankAccounts.userId, userId)));
  const [history] = account ? [null] : await tx.select({ last: max(worldBankAccounts.openingFee) }).from(worldBankAccounts).where(eq(worldBankAccounts.userId, userId));
  return { coins: player.coins, account: account ?? null, openingFee: account ? null : bankOpeningFee(bank.accountOpeningPrice, history?.last ?? null) };
}
export async function getBankState(db: Store, worldId: string, buildingId: string, viewer: Viewer): Promise<BankState | null> {
  return db.transaction(async tx => {
    const resolved = await resolveBank(tx, worldId, buildingId, viewer, false);
    if (!resolved) return null;
    const { bank, name } = resolved;
    const [state, scene, banker, bankerPlacement] = await Promise.all([
      balances(tx, bank, viewer.id, true), loadButtons(tx, worldId, buildingId),
      bank.bankerNpcId ? catalogBanker(tx, bank.bankerNpcId) : null,
      bank.bankerNpcId ? loadBankerPlacement(tx, worldId, buildingId) : null,
    ]);
    return { ...state, name, buttons: scene.buttons.filter(b => !!bankButtonAction(b.id)), banker, bankerPlacement: banker ? bankerPlacement : null };
  });
}
export async function joinBank(db: Store, worldId: string, buildingId: string, viewer: Viewer, quotedFee: number, freeBoxNumber: number): Promise<BankBalances> {
  return db.transaction(async tx => {
    const resolved = await resolveBank(tx, worldId, buildingId, viewer, true);
    if (!resolved) throw new BankError(404, "Bank not found.");
    const state = await balances(tx, resolved.bank, viewer.id, true);
    if (state.account) return state; // lost response / repeated tap cannot charge twice
    if (!validLockBoxNumber(freeBoxNumber) || freeBoxNumber > resolved.bank.lockBoxCount)
      throw new BankError(409, "That lock box is no longer available. Choose another box.");
    const fee = state.openingFee;
    if (fee === null || fee !== quotedFee) throw new BankError(409, "Your membership fee has changed. Review the new price.");
    if (state.coins < fee) throw new BankError(400, "You don't have enough coins to join this bank.");
    const coins = state.coins - fee;
    await tx.update(users).set({ coins }).where(eq(users.id, viewer.id));
    await tx.insert(worldBankAccounts).values({ buildingId, userId: viewer.id, openingFee: fee, balance: 0 });
    // Both the membership and chosen box commit (or roll back) with the
    // wallet debit. The building/player locks and account guard above
    // prevent repeat joins from creating additional free boxes.
    await tx.insert(worldBankLockBoxes).values({ buildingId, userId: viewer.id, number: freeBoxNumber, pricePaid: 0 });
    return { coins, account: { balance: 0, openingFee: fee }, openingFee: null };
  });
}
export async function transferBankCoins(db: Store, worldId: string, buildingId: string, viewer: Viewer,
  kind: BankTransferKind, amount: number, actionId: string): Promise<BankBalances> {
  return db.transaction(async tx => {
    const resolved = await resolveBank(tx, worldId, buildingId, viewer, true);
    if (!resolved) throw new BankError(404, "Bank not found.");
    const state = await balances(tx, resolved.bank, viewer.id, true);
    if (!state.account) throw new BankError(403, "Open an account with this bank first.");
    const [receipt] = await tx.select().from(worldBankTransfers).where(and(eq(worldBankTransfers.userId, viewer.id), eq(worldBankTransfers.actionId, actionId)));
    if (receipt) {
      if (receipt.buildingId !== buildingId || receipt.kind !== kind || receipt.amount !== amount)
        throw new BankError(409, "This transfer reference has already been used.");
      return state; // same request: return current balances, not an obsolete receipt
    }
    const next = bankTransfer(kind, amount, state.coins, state.account.balance);
    if (!next) throw new BankError(400, "That amount exceeds the available balance or account limit.");
    await tx.update(users).set({ coins: next.coins }).where(eq(users.id, viewer.id));
    await tx.update(worldBankAccounts).set({ balance: next.balance }).where(and(eq(worldBankAccounts.buildingId, buildingId), eq(worldBankAccounts.userId, viewer.id)));
    await tx.insert(worldBankTransfers).values({ userId: viewer.id, buildingId, kind, amount, actionId, resultingCoins: next.coins, resultingBalance: next.balance });
    return { coins: next.coins, account: { ...state.account, balance: next.balance }, openingFee: null };
  });
}
