import { homeTerrainSettingKey } from "@shared/homeBundleTerrain";
import { HOME_TANK_SLOT_PREFIX, homeDecorHabitatKey, type HomeDecorHabitat } from "@shared/homeDecorHabitat";
import { returnHomeTankFish, saveHomeDecorHabitat, withHomeDecorHabitat, withHomeTankFish } from "./housing/homeDecorHabitat";
import { homeDecorSurfaceKey, readHomeDecorSurface } from "@shared/homeDecorCatalog";
import type { WorldDecorSurface } from "@shared/decorSurface";
import { ENEMY_FACING_PREFIX, enemyFacingKey, readEnemyFacing, type EnemyFacing } from "@shared/enemyArtwork";
import { ENEMY_DROP_PREFIX, enemyDropKey, readEnemyCatalogDrops, type EnemyCatalogDrop } from "@shared/enemyDropCatalog";
import { readLiveCatalogItems } from "./sceneShopCatalog";
import { ENEMY_COMBAT_STYLE_PREFIX, enemyCombatStyleKey, readEnemyCombatStyle, type EnemyCombatStyle } from "@shared/enemyCombatStyle";
import { prepareDecorSwimAreas, saveDecorSwimAreas, withDecorSwimScenes } from "./decorSwimAreas";
import type { DecorSwimScene } from "@shared/decorSwimAreas";
import { reconcileLegacyFishInventory } from "./legacyFishInventory";
import { withPetStillImage } from "../shared/petStillImage";
import { petHatchedImageSql } from "./petStillImage";
import { AccountConflictError } from "./accounts/errors";
import {
  type User, type InsertUser, users,
  type ShopItem, type InsertShopItem, shopItems,
  type UserInventoryItem, userInventory,
  userClearingLoadouts,
  type RewardBundle, rewardBundles,
  type RewardBundleItem, rewardBundleItems,
  type UserReward, userRewards,
  type CoinPurchase, coinPurchases,
  type WorldLocation, worldLocations,
  type World, worlds,
  gameSettings,
  type LocationObject, locationObjects,
  type PetTemplate, petTemplates,
  type PetTemplatePart, petTemplateParts,
  type SupportMessage, type InsertSupportMessage, supportMessages,
  type AdminMessage, adminMessages,
  type LocationEnemy, locationEnemies,
  type EnemyDrop, enemyDrops,
  type Badge, type UserBadge, badges, userBadges, badgeRewardClaims,
  type Emblem, emblems,
  type KeepersCentralEnemy, keepersCentralEnemies,
  type KcDoor, kcDoors,
  type KcDoorDecorPlacement, kcDoorDecorPlacements,
  type PlayerMarketListing, playerMarketListings,
  petEquippedAccessories,
  type FishTemplatePart, fishTemplateParts,
  type PondFish, pondFish,
  type PlayerFishInventory, playerFishInventory,
  playerFishCatchLog,
  type PlayerFishingEquipment, playerFishingEquipment,
  type WorldDecorItem, worldDecorItems,
  type WorldDecorPlacement, worldDecorPlacements,
  pvpBattles,
  pvpBattleGroups,
  pvpBattleTokens,
  type Friendship, friendships,
  type Notification, notifications,
  worldPetPositions,
  petHousePositions,
  petHouseVisitRewards,
  type Enemy, type EnemyPart, enemies, enemyParts,
  type InsertEnemy,
  type WorldBuilding, worldBuildings,
  type HouseBundle, houseBundles,
  type HouseBundleBuilding, houseBundleBuildings,
  type HomeDecorItem, homeDecorItems, worldSceneAssets, worldScenePlacements,
  type UserHouseBundle, userHouseBundles,
  type LocationHouseBundle, locationHouseBundles,
  type LocationHomeDecor, locationHomeDecor,
  type UserHomeDecorInventory, userHomeDecorInventory,
  type PlacedHomeDecor, placedHomeDecor,
  type Gift, gifts,
  deletedAccounts,
  type WorldChatMessage, worldChatMessages,
  type ChatFilterWord, chatFilterWords,
  type VeridianWatcherQuote, veridianWatcherQuotes,
  type Founder, founders,
} from "@shared/schema";

import { db } from "./db";
import { PetTeamSelectionError, parsePetTeamSelection, resolvePetTeam } from "./petTeam";
import type { HomeCatalogEffect, HomeOutdoorLightingMode, HomeSceneItemType } from "@shared/housing";
import { completeCaveTier } from "./caveProgress";
import { tryConsumeOneFromInventory as consumeOneFromInventory } from "./inventoryConsumption";
import { grantHouseBundleIncludedItemsInTransaction } from "./housing/bundleContents";
import { eq, and, ne, gte, asc, desc, ilike, or, sql, inArray, isNull, gt, getTableColumns } from "drizzle-orm";
import { effectiveEnemyArtworkSql } from "./enemyArtwork";

// One projection powers reads, saves, and PvP matchmaking. It intentionally
// excludes pet appearance/content fields and does not trigger inventory decay.
const PET_TEAM_RECORD_COLUMNS = {
  id: userInventory.id,
  userId: userInventory.userId,
  type: shopItems.type,
  isHatched: userInventory.isHatched,
  isListed: userInventory.isListed,
  petAtk: userInventory.petAtk,
  petDef: userInventory.petDef,
  petLevel: userInventory.petLevel,
};

export interface HomeSceneCatalogItem {
  decorSurface?: WorldDecorSurface;
  decorSwim?: DecorSwimScene;
  homeHabitat?: HomeDecorHabitat;
  id: string;
  name: string;
  imageUrl: string | null;
  price: number;
  type: HomeSceneItemType;
  homeSceneSize: number;
  homeEffect: HomeCatalogEffect | null;
  homeTapImageUrl: string | null;
  homeEffectX: number;
  homeEffectY: number;
  homeEffectSize: number;
}

export type HomeSceneInventoryEntry = UserHomeDecorInventory & { item: HomeSceneCatalogItem };
export type PlacedHomeSceneEntry = PlacedHomeDecor & { item: HomeSceneCatalogItem };

export interface PlayerHomeLightingState {
  outdoorMode: HomeOutdoorLightingMode;
  offInteriorEffectIds: Record<string, string[]>;
}

export type ActiveHouseBundleWithLighting = HouseBundle & {
  buildings: HouseBundleBuilding[];
  playerLighting: PlayerHomeLightingState;
};

function normalizeOffInteriorEffectIds(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string[]> = {};
  for (const [buildingId, ids] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(ids)) continue;
    const clean = Array.from(new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0)));
    if (clean.length > 0) result[buildingId] = clean;
  }
  return result;
}

export interface EquippedAccessoryDetail {
  id: string;
  slot: number;
  accessoryInventoryId: string;
  name: string;
  imageUrl: string | null;
  atkBoost: number | null;
  defBoost: number | null;
  healthBoost: number | null;
  starRarity: number | null;
}

const LEADERBOARD_EXCLUDED_USERNAMES = new Set(["paradox"]);

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByUsernameCaseInsensitive(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUsername(id: string, username: string): Promise<User>;
  setWatcherShoutoutsEnabled(userId: string, enabled: boolean): Promise<void>;
  updateProfileImage(id: string, profileImage: string | null): Promise<User>;
  updateActivePet(id: string, activePetId: string | null): Promise<User>;
  getAllUsers(): Promise<User[]>;
  banUser(id: string, days?: number): Promise<User>;
  unbanUser(id: string): Promise<User>;
  setModerator(id: string, isModerator: boolean): Promise<User>;
  getTeamMembers(): Promise<{ id: string; username: string; profileImage: string | null; isAdmin: boolean; isModerator: boolean }[]>;
  addCoins(id: string, amount: number): Promise<User>;
  atomicDeductCoins(id: string, amount: number): Promise<User | null>;
  setWelcomeV2Sent(id: string): Promise<void>;
  setLastWatcherGreetedAt(id: string, when: Date): Promise<void>;
  setLastPettingRewardAt(id: string, when: Date): Promise<void>;
  setPettingRewardsToday(id: string, count: number): Promise<void>;
  getMoltenBlocksLeaderboard(viewerId?: string): Promise<{ rank: number; userId: string; username: string; score: number; isViewer: boolean; profileImage: string | null }[]>;
  getMoltenBlocksViewerRank(userId: string): Promise<{ rank: number; score: number }>;
  submitMoltenBlocksScore(userId: string, score: number): Promise<number>;
  getMoltenBlocksDropItems(activeOnly?: boolean): Promise<{ id: string; shopItemId: string; rarity: string; active: boolean; itemName: string; imageUrl: string | null }[]>;
  addMoltenBlocksDropItem(shopItemId: string, rarity: string): Promise<void>;
  removeMoltenBlocksDropItem(id: string): Promise<void>;
  toggleMoltenBlocksDropItem(id: string, active: boolean): Promise<void>;
  // Per-pet petting reward state. Looks up by inventoryId and verifies the
  // pet belongs to userId (returns null if not). Update sets both timestamp
  // and daily counter atomically.
  getPetPettingState(userId: string, inventoryId: string): Promise<{ lastPettingRewardAt: Date | null; pettingRewardsToday: number } | null>;
  setPetPettingState(userId: string, inventoryId: string, when: Date, count: number): Promise<void>;
  updatePassword(id: string, hashedPassword: string): Promise<User>;
  deleteAccount(id: string): Promise<void>;
  setPasswordResetToken(id: string, token: string, expires: Date): Promise<void>;
  getUserByResetToken(token: string): Promise<User | undefined>;
  clearPasswordResetToken(id: string): Promise<void>;
  resetPasswordWithToken(id: string, token: string, password: string): Promise<boolean>;
  setEmailVerificationToken(id: string, token: string, expires: Date): Promise<void>;
  prepareEmailVerification(id: string, email: string, token: string, expires: Date): Promise<User | undefined>;
  correctUnverifiedEmail(id: string, email: string, passwordHash: string): Promise<User | undefined>;
  getUserByEmailVerificationToken(token: string): Promise<User | undefined>;
  verifyEmail(id: string, token: string): Promise<boolean>;
  getShopItemsByWorld(worldId: string): Promise<ShopItem[]>;
  getAllShopItems(): Promise<ShopItem[]>;
  getShopItem(id: string): Promise<ShopItem | undefined>;
  createShopItem(item: InsertShopItem): Promise<ShopItem>;
  updateShopItem(id: string, item: Partial<InsertShopItem>): Promise<ShopItem>;
  deleteShopItem(id: string): Promise<void>;
  getUserInventory(userId: string): Promise<UserInventoryItem[]>;
  addToInventory(userId: string, shopItemId: string, extraFields?: Partial<UserInventoryItem>, stackQty?: number): Promise<UserInventoryItem>;
  addStackingItem(userId: string, shopItemId: string, qty: number, limit: number): Promise<UserInventoryItem[]>;
  decrementBaitQuantity(inventoryId: string): Promise<{ depleted: boolean; item: UserInventoryItem | undefined }>;
  decrementInventoryQuantity(inventoryId: string): Promise<{ depleted: boolean; item: UserInventoryItem | undefined }>;
  tryConsumeOneFromInventory(inventoryId: string, userId: string): Promise<{ consumed: boolean }>;
  getInventoryItem(userId: string, shopItemId: string): Promise<UserInventoryItem | undefined>;
  countInventoryPetCopies(userId: string, shopItemId: string): Promise<number>;
  getInventoryItemById(id: string): Promise<UserInventoryItem | undefined>;
  removeFromInventory(id: string): Promise<void>;
  updateInventoryItem(id: string, updates: Partial<UserInventoryItem>): Promise<UserInventoryItem>;
  decrementPoleUses(inventoryId: string, userId: string): Promise<UserInventoryItem | undefined>;
  createRewardBundle(name: string, coinAmount: number, message?: string | null): Promise<RewardBundle>;
  addRewardBundleItem(bundleId: string, shopItemId: string): Promise<RewardBundleItem>;
  getRewardBundleItems(bundleId: string): Promise<RewardBundleItem[]>;
  createUserReward(userId: string, bundleId: string): Promise<UserReward>;
  getUserReward(id: string): Promise<UserReward | undefined>;
  getUnclaimedRewards(userId: string): Promise<UserReward[]>;
  claimReward(rewardId: string): Promise<UserReward | undefined>;
  getRewardBundle(id: string): Promise<RewardBundle | undefined>;
  getAllRewardBundles(): Promise<RewardBundle[]>;
  createCoinPurchase(userId: string, amountUsd: number, coinsReceived: number, stripeSessionId: string): Promise<CoinPurchase>;
  getLifetimePurchaseUsd(userId: string): Promise<number>;
  getCoinPurchaseBySessionId(stripeSessionId: string): Promise<CoinPurchase | undefined>;
  getDailyPurchaseTotal(userId: string): Promise<number>;
  getWorldLocations(worldId: string): Promise<WorldLocation[]>;
  getWorldLocation(id: string): Promise<WorldLocation | undefined>;
  createWorldLocation(data: Partial<WorldLocation> & { worldId: string; name: string; type: string }): Promise<WorldLocation>;
  updateWorldLocation(id: string, data: Partial<WorldLocation>): Promise<WorldLocation>;
  flipWorldLocation(id: string): Promise<WorldLocation>;
  deleteWorldLocation(id: string): Promise<void>;
  getAllWorlds(): Promise<World[]>;
  getWorld(id: string): Promise<World | undefined>;
  createWorld(data: { id: string; name: string; iconUrl?: string | null; bgUrl?: string | null; posX: number; posY: number; glowColor: string; isDefault?: boolean }): Promise<World>;
  updateWorldPosition(id: string, posX: number, posY: number): Promise<World>;
  updateWorld(id: string, data: Partial<World>): Promise<World>;
  deleteWorld(id: string): Promise<void>;
  getGameSetting(key: string): Promise<string | null>;
  setGameSetting(key: string, value: string): Promise<void>;
  getLocationObjects(locationId: string): Promise<LocationObject[]>;
  createLocationObject(data: { locationId: string; imageUrl: string; posX?: number; posY?: number; width?: number }): Promise<LocationObject>;
  deleteLocationObject(id: string): Promise<void>;
  getLocationItems(locationId: string): Promise<ShopItem[]>;
  assignItemToLocation(itemId: string, locationId: string): Promise<ShopItem>;
  unassignItemFromLocation(itemId: string): Promise<ShopItem>;
  updateShopItemPosition(itemId: string, posX: number, posY: number, width: number): Promise<ShopItem>;
  getDailyItemPurchaseCount(userId: string): Promise<number>;
  updateLocationObject(id: string, data: Partial<{ posX: number; posY: number; width: number }>): Promise<LocationObject>;
  getAllPetTemplates(): Promise<PetTemplate[]>;
  getPetTemplate(id: string): Promise<PetTemplate | undefined>;
  createPetTemplate(name: string): Promise<PetTemplate>;
  updatePetTemplate(id: string, data: Partial<PetTemplate>): Promise<PetTemplate>;
  deletePetTemplate(id: string): Promise<void>;
  getPetTemplateParts(templateId: string, form?: "base" | "evolution"): Promise<PetTemplatePart[]>;
  createPetTemplatePart(data: { templateId: string; form?: "base" | "evolution"; partType: string; view: string; imageUrl: string; posX?: number; posY?: number; width?: number; height?: number; zIndex?: number; pivotX?: number; pivotY?: number; rotation?: number }): Promise<PetTemplatePart>;
  updatePetTemplatePart(id: string, data: Partial<PetTemplatePart>): Promise<PetTemplatePart>;
  deletePetTemplatePart(id: string): Promise<void>;
  deletePetTemplatePartsByTemplate(templateId: string): Promise<void>;
  getAdminUsers(): Promise<User[]>;
  createSupportMessage(data: InsertSupportMessage): Promise<SupportMessage>;
  getAllSupportMessages(): Promise<SupportMessage[]>;
  markSupportMessageRead(id: string): Promise<void>;
  deleteSupportMessage(id: string): Promise<void>;
  createAdminMessage(username: string, subject: string, message: string): Promise<AdminMessage>;
  getAdminMessagesByUsername(username: string): Promise<AdminMessage[]>;
  deleteAdminMessage(id: string): Promise<void>;
  deleteAdminMessageForUsername(id: string, username: string): Promise<boolean>;
  getLocationEnemies(locationId: string): Promise<LocationEnemy[]>;
  getLocationEnemiesByTier(locationId: string, tier: number): Promise<any[]>;
  getLocationEnemy(id: string): Promise<LocationEnemy | undefined>;
  createLocationEnemy(data: { locationId: string; name: string; imageUrl?: string | null; isBoss?: boolean; coinReward?: number; bossSpecialAttack?: string | null }): Promise<LocationEnemy>;
  createCaveEnemy(data: { locationId: string; name: string; imageUrl?: string | null; isBoss?: boolean; isMiniBoss?: boolean; caveTier?: number | null; coinReward?: number; bossSpecialAttack?: string | null }): Promise<any>;
  getPetCaveProgress(petInventoryId: string): Promise<{ currentTier: number; completedTiers: number[] } | null>;
  upsertPetCaveProgress(petInventoryId: string, currentTier: number, completedTiers: number[]): Promise<void>;
  completePetCaveTier(petInventoryId: string, tier: number): Promise<{ currentTier: number; completedTiers: number[]; newlyCompleted: boolean }>;
  updateLocationEnemy(id: string, data: Partial<{ name: string; imageUrl: string | null; isBoss: boolean; coinReward: number; bossSpecialAttack: string | null }>): Promise<LocationEnemy>;
  deleteLocationEnemy(id: string): Promise<void>;
  getEnemyDrops(enemyId: string): Promise<EnemyDrop[]>;
  createEnemyDrop(data: { enemyId: string; shopItemId: string; dropRate: number }): Promise<EnemyDrop>;
  deleteEnemyDrop(id: string): Promise<void>;
  getAllBadges(): Promise<Badge[]>;
  getBadgeByName(name: string): Promise<Badge | undefined>;
  createBadge(name: string, imageUrl: string, dailyRewardCoins?: number | null, badgePoints?: number, claimType?: string): Promise<Badge>;
  deleteBadge(id: string): Promise<void>;
  updateBadgeDailyReward(id: string, dailyRewardCoins: number | null): Promise<void>;
  updateBadge(id: string, data: { dailyRewardCoins?: number | null; badgePoints?: number; name?: string; imageUrl?: string; claimType?: string; rarity?: string; obtainDescription?: string | null }): Promise<void>;
  getUserBadges(userId: string): Promise<(UserBadge & { name: string; imageUrl: string; dailyRewardCoins: number | null; claimType: string; badgePoints: number; lastClaimedAt: Date | null })[]>;
  getBadgeRecipients(badgeId: string): Promise<{ userId: string; username: string; profileImage: string | null; awardedAt: Date }[]>;
  awardBadge(userId: string, badgeId: string): Promise<UserBadge>;
  revokeBadge(userId: string, badgeId: string): Promise<void>;
  getBadgeRewardClaim(userId: string, badgeId: string): Promise<{ lastClaimedAt: Date } | null>;
  upsertBadgeRewardClaim(userId: string, badgeId: string): Promise<void>;
  getBadgeLeaderboard(limit?: number): Promise<{ userId: string; username: string; profileImage: string | null; totalPoints: number; topBadges: { id: string; name: string; imageUrl: string }[]; allBadges: { id: string; name: string; imageUrl: string }[] }[]>;
  // Emblems CRUD (PvP rank trophies — admin-managed catalog only for now).
  listEmblems(): Promise<Emblem[]>;
  createEmblem(data: { name: string; description?: string | null; imageUrl: string }): Promise<Emblem>;
  updateEmblem(id: string, data: { name?: string; description?: string | null; imageUrl?: string }): Promise<void>;
  deleteEmblem(id: string): Promise<void>;
  // Adventurer's Devotion: lifetime earnings minus coins received from coin-bundle purchases.
  getDevotionLeaderboard(limit?: number): Promise<{ userId: string; username: string; profileImage: string | null; totalPoints: number; topBadges: { id: string; name: string; imageUrl: string }[]; allBadges: { id: string; name: string; imageUrl: string }[] }[]>;
  getKeepersCentralEnemies(): Promise<(KeepersCentralEnemy & { enemyName: string; enemyImageUrl: string | null })[]>;
  addKeepersCentralEnemy(enemyId: string, spawnX: number, spawnY: number): Promise<KeepersCentralEnemy>;
  removeKeepersCentralEnemy(id: string): Promise<void>;
  getKcDoors(worldId: string): Promise<KcDoor[]>;
  createKcDoor(data: { worldId: string; name: string; posX: number; posY: number; triggerRadius: number; bgUrl?: string | null; isShop?: boolean }): Promise<KcDoor>;
  updateKcDoor(id: string, data: { name?: string; posX?: number; posY?: number; triggerRadius?: number; bgUrl?: string | null; isShop?: boolean }): Promise<KcDoor>;
  deleteKcDoor(id: string): Promise<void>;
  getKcDoorDecorPlacements(doorId: string): Promise<KcDoorDecorPlacement[]>;
  createKcDoorDecorPlacement(data: { doorId: string; name: string; imageUrl: string; posX: number; posY: number; size?: number }): Promise<KcDoorDecorPlacement>;
  updateKcDoorDecorPlacement(id: string, data: { posX?: number; posY?: number; size?: number; flipped?: boolean }): Promise<KcDoorDecorPlacement>;
  deleteKcDoorDecorPlacement(id: string): Promise<void>;
  getMarketListings(filters?: { search?: string; itemType?: string; orderAsc?: boolean }): Promise<PlayerMarketListing[]>;
  getMyMarketListings(sellerId: string): Promise<PlayerMarketListing[]>;
  getMarketListing(id: string): Promise<PlayerMarketListing | undefined>;
  createMarketListing(data: { sellerId: string; sellerName: string; inventoryId: string; shopItemId: string; itemName: string; itemImageUrl?: string | null; itemType: string; price: number }): Promise<PlayerMarketListing>;
  buyMarketListing(listingId: string, buyerId: string): Promise<{ listing: PlayerMarketListing; price: number }>;
  collectMarketCoins(listingId: string, sellerId: string): Promise<number>;
  cancelMarketListing(listingId: string, sellerId: string): Promise<void>;
  buyMarketSlot(userId: string): Promise<User>;
  getPetEquippedAccessories(petInventoryId: string): Promise<EquippedAccessoryDetail[]>;
  equipAccessory(petInventoryId: string, accessoryInventoryId: string): Promise<EquippedAccessoryDetail>;
  unequipAccessory(petInventoryId: string, accessoryInventoryId: string): Promise<void>;
  unequipAllPetAccessories(petInventoryId: string): Promise<void>;
  getFishTemplateParts(fishItemId: string): Promise<FishTemplatePart[]>;
  createFishTemplatePart(data: { fishItemId: string; partType: string; imageUrl: string; posX?: number; posY?: number; width?: number; height?: number; zIndex?: number }): Promise<FishTemplatePart>;
  updateFishTemplatePart(id: string, data: Partial<FishTemplatePart>): Promise<FishTemplatePart>;
  deleteFishTemplatePart(id: string): Promise<void>;
  getPondFish(locationId: string): Promise<(PondFish & { item: ShopItem | null })[]>;
  addFishToPond(locationId: string, shopItemId: string): Promise<PondFish>;
  removeFishFromPond(locationId: string, shopItemId: string): Promise<void>;
  getPlayerFishInventory(userId: string): Promise<(PlayerFishInventory & { item: ShopItem | null })[]>;
  addFishToPlayerInventory(userId: string, shopItemId: string): Promise<PlayerFishInventory>;
  getFishInventoryItemById(id: string, userId: string): Promise<(PlayerFishInventory & { item: ShopItem | null }) | null>;
  createListedFishInventoryEntry(userId: string, shopItemId: string, fishInventoryId: string): Promise<UserInventoryItem>;
  deleteSingleInventoryItem(id: string): Promise<void>;
  logFishCatch(userId: string, shopItemId: string): Promise<void>;
  incrementTotalFishCaught(userId: string): Promise<number>;
  addFishingPoints(userId: string, worldId: string, points: number): Promise<void>;
  getFishingLeaderboard(worldId: string, limit?: number): Promise<{ userId: string; username: string; profileImage: string | null; points: number }[]>;
  getPlayerFishingRank(userId: string, worldId: string): Promise<{ points: number; rank: number } | null>;
  getPlayerCaughtFishLog(userId: string): Promise<{ shopItemId: string; rewardClaimed: boolean }[]>;
  syncAquariumFish(userId: string, counts: { shopItemId: string; count: number }[]): Promise<void>;
  addFishToAquarium(userId: string, shopItemId: string, slot?: string): Promise<string | null>;
  removeFishFromAquarium(userId: string, shopItemId: string, slot?: string): Promise<boolean>;
  getAquariumUnlocks(userId: string): Promise<string[]>;
  unlockAquarium(userId: string, aquariumId: string): Promise<void>;
  getPlayerFishingEquipment(userId: string): Promise<PlayerFishingEquipment | null>;
  upsertPlayerFishingEquipment(userId: string, data: { poleInventoryId?: string | null; baitInventoryId?: string | null }): Promise<PlayerFishingEquipment>;
  getWorldDecorItems(worldId: string): Promise<WorldDecorItem[]>;
  createWorldDecorItem(data: { worldId: string; name: string; imageUrl: string }): Promise<WorldDecorItem>;
  updateWorldDecorItem(id: string, data: { name?: string; imageUrl?: string; message?: string | null }): Promise<void>;
  deleteWorldDecorItem(id: string): Promise<void>;
  getWorldDecorPlacements(worldId: string): Promise<WorldDecorPlacement[]>;
  createWorldDecorPlacement(data: { worldId: string; decorItemId: string; name: string; imageUrl: string; posX: number; posY: number; message?: string | null }): Promise<WorldDecorPlacement>;
  updateWorldDecorPlacement(id: string, data: { posX?: number; posY?: number; size?: number; flipped?: boolean; message?: string | null }): Promise<WorldDecorPlacement>;
  deleteWorldDecorPlacement(id: string): Promise<void>;
  deleteFishInventoryItems(fishIds: string[]): Promise<void>;
  // PvP
  createPvpBattle(data: { userId: string; opponentName: string; opponentImageUrl?: string | null; opponentLevel: number; opponentSkill?: string | null; result: string; coinsEarned: number; battlePointsDelta?: number }): Promise<any>;
  countPvpWins(userId: string): Promise<number>;
  getPvpBattlesByUser(userId: string, limit?: number): Promise<any[]>;
  getPvpLeaderboard(limit?: number): Promise<{ userId: string; username: string; profileImage: string | null; battlePoints: number; wins: number; losses: number }[]>;
  getPvpLeaderboardFull(): Promise<{ userId: string; username: string; profileImage: string | null; battlePoints: number; wins: number; losses: number; attackPower: number; isAdmin?: boolean; isModerator?: boolean }[]>;
  /** Aggregate BP / W / L for a SPECIFIC user (no leaderboard
   *  exclusions applied). Used by the /api/pvp/leaderboard route to
   *  surface stats for accounts hidden from the public board (admins,
   *  mods, paradox) so they still see their own tracked numbers. */
  getUserPvpStats(userId: string): Promise<{ battlePoints: number; wins: number; losses: number }>;
  getPvpTicketCount(userId: string): Promise<number>;
  consumePvpTicket(userId: string): Promise<boolean>;
  /** Atomic ticket-bundle purchase. Wraps coin deduct + inventory
   *  credit in a single DB transaction so the player can never be
   *  charged without receiving the tickets (or vice versa), and uses
   *  a SQL-side `quantity = quantity + N` increment so two concurrent
   *  purchases can't cause a lost-update on the stack row. Returns
   *  null if the player can't afford the bundle. */
  purchasePvpTicketBundleAtomic(
    userId: string,
    ticketShopItemId: string,
    cost: number,
    ticketsToAdd: number,
  ): Promise<{ user: User; ticketsRemaining: number } | null>;
  createPvpBattleToken(userId: string): Promise<string>;
  consumePvpBattleToken(userId: string, tokenId: string): Promise<boolean>;
  startPvpBattleAtomic(
    userId: string,
  ): Promise<{ ok: false; reason: "no_ticket" } | { ok: true; token: string; ticketsRemaining: number }>;
  getBattleGroup(userId: string): Promise<any | null>;
  upsertBattleGroup(userId: string, petInventoryIds: string[]): Promise<any>;
  getAllBattleGroupsWithUsers(): Promise<any[]>;
  // Enemy Database
  getAllEnemies(): Promise<(Enemy & { originalImageUrl?: string | null; combatStyle?: EnemyCombatStyle; drops?: EnemyCatalogDrop[]; naturalFacing?: EnemyFacing })[]>;
  getEnemy(id: string): Promise<Enemy | undefined>;
  getEnemyDropItems(id:string): Promise<{id:string;source:string;name:string}[]|null>;
  getEnemyPart(enemyId: string, partId: string): Promise<EnemyPart | undefined>;
  createEnemy(data: InsertEnemy, combatStyle?: EnemyCombatStyle, drops?: EnemyCatalogDrop[], naturalFacing?: EnemyFacing): Promise<Enemy & { combatStyle?: EnemyCombatStyle; drops?: EnemyCatalogDrop[]; naturalFacing?: EnemyFacing }>;
  updateEnemy(id: string, data: Partial<InsertEnemy>, combatStyle?: EnemyCombatStyle, drops?: EnemyCatalogDrop[], naturalFacing?: EnemyFacing): Promise<(Enemy & { combatStyle?: EnemyCombatStyle; drops?: EnemyCatalogDrop[]; naturalFacing?: EnemyFacing }) | undefined>;
  deleteEnemy(id: string): Promise<void>;
  getEnemyParts(enemyId: string): Promise<EnemyPart[]>;
  createEnemyPart(data: { enemyId: string; partType: string; imageUrl: string; posX?: number; posY?: number; width?: number; height?: number; zIndex?: number }): Promise<EnemyPart>;
  updateEnemyPart(id: string, data: Partial<EnemyPart>): Promise<EnemyPart>;
  deleteEnemyPart(id: string): Promise<void>;
  getHouseBundles(): Promise<HouseBundle[]>;
  createHouseBundle(data: { name: string; shopImageUrl?: string; bgImageUrl?: string; price: number; maxOutdoorPets?: number; maxOutdoorDecor?: number }): Promise<HouseBundle>;
  updateHouseBundle(id: string, data: Partial<HouseBundle>): Promise<HouseBundle>;
  deleteHouseBundle(id: string): Promise<void>;
  getHouseBundleBuildings(bundleId: string): Promise<HouseBundleBuilding[]>;
  createHouseBundleBuilding(data: { bundleId: string; name: string; imageUrl: string; posX?: number; posY?: number; width?: number; flippedX?: boolean; interiorImageUrl?: string | null; interiorEffects?: HouseBundleBuilding["interiorEffects"]; interiorDarkness?: number; buildingType?: string; size?: string }): Promise<HouseBundleBuilding>;
  updateHouseBundleBuilding(id: string, data: Partial<HouseBundleBuilding>): Promise<HouseBundleBuilding>;
  deleteHouseBundleBuilding(id: string): Promise<void>;
  getUserHouseBundles(userId: string): Promise<(UserHouseBundle & { bundle: HouseBundle })[]>;
  hasUserHouseBundle(userId: string, bundleId: string): Promise<boolean>;
  grantUserHouseBundle(userId: string, bundleId: string): Promise<UserHouseBundle>;
  setActiveHouseBundle(userId: string, bundleId: string | null): Promise<void>;
  getActiveBundleWithBuildings(userId: string): Promise<ActiveHouseBundleWithLighting | null>;
  updateUserHouseLighting(
    userId: string,
    bundleId: string,
    patch: { outdoorMode?: HomeOutdoorLightingMode; buildingId?: string; effectId?: string; off?: boolean },
  ): Promise<PlayerHomeLightingState | null>;
  getHouseBundleBuilding(id: string): Promise<HouseBundleBuilding | null>;
  getLocationHouseBundles(locationId: string): Promise<(LocationHouseBundle & { bundle: HouseBundle })[]>;
  addBundleToShop(locationId: string, bundleId: string): Promise<LocationHouseBundle>;
  removeBundleFromShop(locationId: string, bundleId: string): Promise<void>;
  getPendingGifts(userId: string): Promise<(Gift & { senderName: string; senderProfileImageUrl: string | null })[]>;
  getWorldChatMessages(): Promise<WorldChatMessage[]>;
  addWorldChatMessage(data: { userId: string; username: string; profileImage?: string | null; message: string; isBot?: boolean }): Promise<WorldChatMessage>;
  getLastWorldChatByUser(userId: string): Promise<WorldChatMessage | null>;
  purgeOldWorldChatMessages(): Promise<void>;
  getChatFilterWords(): Promise<ChatFilterWord[]>;
  addChatFilterWord(word: string, addedBy?: string): Promise<ChatFilterWord>;
  deleteChatFilterWord(id: string): Promise<void>;

  // Founders — public list of supporter names, admin-managed.
  getFounders(): Promise<Founder[]>;
  addFounder(name: string, addedBy?: string): Promise<Founder>;
  updateFounderTier(id: string, tier: string | null): Promise<Founder>;
  updateFounderName(id: string, name: string): Promise<Founder>;
  deleteFounder(id: string): Promise<void>;
  upsertFounderByUserId(userId: string, username: string, tier: string): Promise<void>;
  // Purchase progress & milestones
  getContributionCycle(userId: string): Promise<number>;
  incrementContributionCycle(userId: string): Promise<number>;
  getMonthlyProgress(userId: string, monthYear: string): Promise<number>;
  addPurchaseProgress(userId: string, points: number, monthYear: string): Promise<number>;
  getClaimedMilestones(userId: string, monthYear: string): Promise<number[]>;
  getMilestoneRewards(): Promise<any[]>;
  setMilestoneReward(milestonePoints: number, data: { rewardCoins?: number; rewardItemId?: string | null; rewardItemName?: string | null; rewardItemImageUrl?: string | null; rewardLabel?: string | null; starRarity?: number | null }): Promise<void>;
  getVWQuotes(): Promise<VeridianWatcherQuote[]>;
  addVWQuote(message: string, addedBy?: string): Promise<VeridianWatcherQuote>;
  deleteVWQuote(id: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async getUserByUsernameCaseInsensitive(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(sql`lower(${users.username}) = lower(${username})`);
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(sql`lower(${users.email}) = lower(${email})`);
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    return db.transaction(async tx => {
      // Serialize equivalent identifiers without changing any existing account's
      // spelling or requiring a risky data-cleanup migration.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(7101, hashtext(lower(${insertUser.username})))`);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(7102, hashtext(lower(${insertUser.email})))`);
      const [nameMatch] = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.username}) = lower(${insertUser.username})`).limit(1);
      if (nameMatch) throw new AccountConflictError("username");
      const [emailMatch] = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = lower(${insertUser.email})`).limit(1);
      if (emailMatch) throw new AccountConflictError("email");
      const [user] = await tx.insert(users).values(insertUser).returning();
      return user;
    });
  }

  async setWatcherShoutoutsEnabled(userId: string, enabled: boolean): Promise<void> {
    await db.update(users).set({ watcherShoutoutsEnabled: enabled }).where(eq(users.id, userId));
  }

  async updateUsername(id: string, username: string): Promise<User> {
    return db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(7101, hashtext(lower(${username})))`);
      const [existing] = await tx.select({ id: users.id }).from(users)
        .where(sql`lower(${users.username}) = lower(${username}) AND ${users.id} <> ${id}`).limit(1);
      if (existing) throw new AccountConflictError("username");
      const [user] = await tx.update(users).set({ username, lastUsernameChange: new Date() }).where(eq(users.id, id)).returning();
      return user;
    });
  }

  async updateProfileImage(id: string, profileImage: string | null): Promise<User> {
    const [user] = await db
      .update(users)
      .set({ profileImage, lastProfilePicChange: new Date() })
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async updateActivePet(id: string, activePetId: string | null): Promise<User> {
    const [user] = await db
      .update(users)
      .set({ activePetId })
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async getAllUsers(): Promise<User[]> {
    return db.select().from(users);
  }

  async banUser(id: string, days?: number): Promise<User> {
    const banUntil = days ? new Date(Date.now() + days * 24 * 60 * 60 * 1000) : null;
    const [user] = await db
      .update(users)
      .set({ isBanned: true, banUntil })
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async unbanUser(id: string): Promise<User> {
    const [user] = await db
      .update(users)
      .set({ isBanned: false, banUntil: null })
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async setModerator(id: string, isModerator: boolean): Promise<User> {
    const [user] = await db
      .update(users)
      .set({ isModerator })
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async getTeamMembers(): Promise<{ id: string; username: string; profileImage: string | null; isAdmin: boolean; isModerator: boolean }[]> {
    // Exclude any test / dev / seeded accounts that may have been flagged
    // with admin or moderator privileges. The public Hub team listing
    // should only ever surface REAL people on the team. Excluded here:
    //   • Usernames starting with "test"            (QA accounts)
    //   • Emails ending in @test.com                (QA email pattern)
    //   • The deterministic demo admin id           (created by
    //     server/seedSampleTemplates.ts on fresh dev DBs as `demo_admin`)
    //   • Emails ending in @parapets.local          (dev-only seed domain
    //     used by the same seeder, future-proofs against renames)
    //   • Emails ending in @qa.parapets.invalid      (reserved QA players)
    //   • The literal username "demo_admin"         (belt-and-suspenders
    //     in case someone wipes the email but keeps the seeded user)
    const DEMO_ADMIN_ID = "00000000-0000-4000-a000-000000000301";
    const members = await db
      .select({ id: users.id, username: users.username, profileImage: users.profileImage, isAdmin: users.isAdmin, isModerator: users.isModerator })
      .from(users)
      .where(sql`(${users.isAdmin} IS TRUE OR ${users.isModerator} IS TRUE)
        AND ${users.username} NOT ILIKE 'test%'
        AND ${users.username} <> 'demo_admin'
        AND ${users.id}       <> ${DEMO_ADMIN_ID}
        AND COALESCE(${users.email}, '') NOT ILIKE '%@test.com'
        AND COALESCE(${users.email}, '') NOT ILIKE '%@parapets.local'
        AND COALESCE(${users.email}, '') NOT ILIKE '%@qa.parapets.invalid'`);
    return members;
  }

  // Batch avatar lookup. Returns { [userId]: profileImage|null } only for the
  // ids requested. Used by the frontend to hydrate leaderboards / chat without
  // shipping every avatar inline with every list payload.
  async getUsersAvatars(userIds: string[]): Promise<Record<string, string | null>> {
    if (userIds.length === 0) return {};
    const rows = await db
      .select({ id: users.id, profileImage: users.profileImage })
      .from(users)
      .where(inArray(users.id, userIds));
    const out: Record<string, string | null> = {};
    for (const r of rows) out[r.id] = r.profileImage ?? null;
    return out;
  }

  async addCoins(id: string, amount: number): Promise<User> {
    const updateFields: Record<string, any> = {
      coins: sql`GREATEST(0, ${users.coins} + ${amount})`,
    };
    if (amount > 0) {
      updateFields.totalCoinsEarned = sql`${users.totalCoinsEarned} + ${amount}`;
    }
    const [updated] = await db
      .update(users)
      .set(updateFields)
      .where(eq(users.id, id))
      .returning();
    if (!updated) throw new Error("User not found");
    return updated;
  }

  // Atomic: deducts only when coins >= amount in one SQL statement. Returns null if insufficient.
  async atomicDeductCoins(id: string, amount: number): Promise<User | null> {
    const [updated] = await db
      .update(users)
      .set({ coins: sql`${users.coins} - ${amount}` })
      .where(and(eq(users.id, id), gte(users.coins, amount)))
      .returning();
    return updated ?? null;
  }

  async setWelcomeV2Sent(id: string): Promise<void> {
    await db.update(users).set({ welcomeV2Sent: true }).where(eq(users.id, id));
  }

  async setLastWatcherGreetedAt(id: string, when: Date): Promise<void> {
    await db.update(users).set({ lastWatcherGreetedAt: when }).where(eq(users.id, id));
  }

  async setLastPettingRewardAt(id: string, when: Date): Promise<void> {
    await db.update(users).set({ lastPettingRewardAt: when }).where(eq(users.id, id));
  }

  async setPettingRewardsToday(id: string, count: number): Promise<void> {
    await db.update(users).set({ pettingRewardsToday: count }).where(eq(users.id, id));
  }

  async getPetPettingState(userId: string, inventoryId: string): Promise<{ lastPettingRewardAt: Date | null; pettingRewardsToday: number } | null> {
    const [row] = await db
      .select({ lastPettingRewardAt: userInventory.lastPettingRewardAt, pettingRewardsToday: userInventory.pettingRewardsToday })
      .from(userInventory)
      .where(and(eq(userInventory.id, inventoryId), eq(userInventory.userId, userId)));
    if (!row) return null;
    return {
      lastPettingRewardAt: row.lastPettingRewardAt,
      pettingRewardsToday: row.pettingRewardsToday ?? 0,
    };
  }

  async setPetPettingState(userId: string, inventoryId: string, when: Date, count: number): Promise<void> {
    await db
      .update(userInventory)
      .set({ lastPettingRewardAt: when, pettingRewardsToday: count })
      .where(and(eq(userInventory.id, inventoryId), eq(userInventory.userId, userId)));
  }

  async updatePassword(id: string, hashedPassword: string): Promise<User> {
    const [user] = await db
      .update(users)
      .set({ password: hashedPassword })
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async deleteAccount(id: string): Promise<void> {
    const userRow = await db.select({ email: users.email }).from(users).where(eq(users.id, id));
    if (userRow.length > 0 && userRow[0].email) {
      await db.insert(deletedAccounts).values({ email: userRow[0].email.toLowerCase() });
    }
    await db.delete(playerMarketListings).where(eq(playerMarketListings.sellerId, id));
    await db.delete(playerFishInventory).where(eq(playerFishInventory.userId, id));
    await db.delete(playerFishCatchLog).where(eq(playerFishCatchLog.userId, id));
    await db.delete(playerFishingEquipment).where(eq(playerFishingEquipment.userId, id));
    // petEquippedAccessories links petInventoryId → accessoryInventoryId (no userId), cleaned up via userInventory below
    const userInvIds = await db.select({ id: userInventory.id }).from(userInventory).where(eq(userInventory.userId, id));
    if (userInvIds.length > 0) {
      await db.delete(petEquippedAccessories).where(inArray(petEquippedAccessories.petInventoryId, userInvIds.map(r => r.id)));
    }
    await db.delete(badgeRewardClaims).where(eq(badgeRewardClaims.userId, id));
    await db.delete(userBadges).where(eq(userBadges.userId, id));
    await db.delete(coinPurchases).where(eq(coinPurchases.userId, id));
    await db.delete(userRewards).where(eq(userRewards.userId, id));
    await db.delete(pvpBattles).where(eq(pvpBattles.userId, id));
    await db.delete(pvpBattleGroups).where(eq(pvpBattleGroups.userId, id));
    await db.delete(worldPetPositions).where(eq(worldPetPositions.ownerUserId, id));
    await db.delete(friendships).where(or(eq(friendships.requesterId, id), eq(friendships.receiverId, id)));
    await db.delete(userInventory).where(eq(userInventory.userId, id));
    await db.delete(users).where(eq(users.id, id));
  }

  async setPasswordResetToken(id: string, token: string, expires: Date): Promise<void> {
    await db
      .update(users)
      .set({ passwordResetToken: token, passwordResetExpires: expires })
      .where(eq(users.id, id));
  }

  async getUserByResetToken(token: string): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.passwordResetToken, token));
    return user;
  }

  async clearPasswordResetToken(id: string): Promise<void> {
    await db
      .update(users)
      .set({ passwordResetToken: null, passwordResetExpires: null })
      .where(eq(users.id, id));
  }

  async resetPasswordWithToken(id: string, token: string, password: string): Promise<boolean> {
    const rows = await db.update(users)
      .set({ password, passwordResetToken: null, passwordResetExpires: null })
      .where(and(eq(users.id, id), eq(users.passwordResetToken, token), gt(users.passwordResetExpires, new Date())))
      .returning({ id: users.id });
    return rows.length > 0;
  }

  async setEmailVerificationToken(id: string, token: string, expires: Date): Promise<void> {
    await db
      .update(users)
      .set({ emailVerificationToken: token, emailVerificationExpires: expires })
      .where(eq(users.id, id));
  }

  async prepareEmailVerification(id: string, email: string, token: string, expires: Date): Promise<User | undefined> {
    return db.transaction(async tx => {
      const [user] = await tx.select().from(users).where(eq(users.id, id)).for("update");
      if (!user || user.emailVerified || user.email !== email) return undefined;
      if (user.emailVerificationToken && user.emailVerificationExpires && user.emailVerificationExpires > new Date()) return user;
      const [updated] = await tx.update(users)
        .set({ emailVerificationToken: token, emailVerificationExpires: expires })
        .where(eq(users.id, id)).returning();
      return updated;
    });
  }

  async correctUnverifiedEmail(id: string, email: string, passwordHash: string): Promise<User | undefined> {
    return db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(7102, hashtext(lower(${email})))`);
      const [existing] = await tx.select({ id: users.id }).from(users)
        .where(sql`lower(${users.email}) = lower(${email}) AND ${users.id} <> ${id}`).limit(1);
      if (existing) throw new AccountConflictError("email");
      const [user] = await tx.select().from(users).where(eq(users.id, id)).for("update");
      if (!user || user.emailVerified || user.password !== passwordHash) return undefined;
      if (user.email === email) return user;
      const [updated] = await tx.update(users).set({
        email, emailVerificationToken: null, emailVerificationExpires: null,
        passwordResetToken: null, passwordResetExpires: null,
      }).where(eq(users.id, id)).returning();
      return updated;
    });
  }

  async getUserByEmailVerificationToken(token: string): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.emailVerificationToken, token));
    return user;
  }

  async verifyEmail(id: string, token: string): Promise<boolean> {
    const rows = await db.update(users)
      .set({ emailVerified: true, emailVerificationToken: null, emailVerificationExpires: null })
      .where(and(eq(users.id, id), eq(users.emailVerificationToken, token), eq(users.emailVerified, false), gt(users.emailVerificationExpires, new Date())))
      .returning({ id: users.id });
    return rows.length > 0;
  }

  async getShopItemsByWorld(worldId: string): Promise<ShopItem[]> {
    return db.select().from(shopItems).where(
      or(eq(shopItems.worldId, worldId), eq(shopItems.worldId, "all"))
    );
  }

  async getAllShopItems(): Promise<ShopItem[]> {
    return db.select().from(shopItems);
  }

  async getShopItem(id: string): Promise<ShopItem | undefined> {
    const [item] = await db.select().from(shopItems).where(eq(shopItems.id, id));
    return item;
  }

  async createShopItem(item: InsertShopItem): Promise<ShopItem> {
    const [created] = await db.insert(shopItems).values(item).returning();
    return created;
  }

  async updateShopItem(id: string, item: Partial<InsertShopItem>): Promise<ShopItem> {
    const [updated] = await db
      .update(shopItems)
      .set(item)
      .where(eq(shopItems.id, id))
      .returning();
    return updated;
  }

  async deleteShopItem(id: string): Promise<void> {
    // Fish-related data
    await db.delete(fishTemplateParts).where(eq(fishTemplateParts.fishItemId, id));
    await db.delete(pondFish).where(eq(pondFish.shopItemId, id));
    await db.delete(playerFishCatchLog).where(eq(playerFishCatchLog.shopItemId, id));
    await db.delete(playerFishInventory).where(eq(playerFishInventory.shopItemId, id));
    // Cross-table references
    await db.delete(enemyDrops).where(eq(enemyDrops.shopItemId, id));
    await db.delete(rewardBundleItems).where(eq(rewardBundleItems.shopItemId, id));
    await db.delete(playerMarketListings).where(eq(playerMarketListings.shopItemId, id));
    // Inventory rows — must clear accessories, house positions, and equipment refs first
    const invRows = await db.select({ id: userInventory.id }).from(userInventory).where(eq(userInventory.shopItemId, id));
    if (invRows.length > 0) {
      const invIds = invRows.map(r => r.id);
      await db.delete(petEquippedAccessories).where(inArray(petEquippedAccessories.petInventoryId, invIds));
      await db.delete(petEquippedAccessories).where(inArray(petEquippedAccessories.accessoryInventoryId, invIds));
      await db.delete(petHousePositions).where(inArray(petHousePositions.inventoryId, invIds));
      await db.update(playerFishingEquipment).set({ poleInventoryId: null }).where(inArray(playerFishingEquipment.poleInventoryId, invIds));
      await db.update(playerFishingEquipment).set({ baitInventoryId: null }).where(inArray(playerFishingEquipment.baitInventoryId, invIds));
      await db.update(userClearingLoadouts).set({ weaponInventoryId: null }).where(inArray(userClearingLoadouts.weaponInventoryId, invIds));
      await db.update(userClearingLoadouts).set({ armorInventoryId: null }).where(inArray(userClearingLoadouts.armorInventoryId, invIds));
      await db.update(userClearingLoadouts).set({ charmInventoryId: null }).where(inArray(userClearingLoadouts.charmInventoryId, invIds));
    }
    await db.delete(userInventory).where(eq(userInventory.shopItemId, id));
    await db.delete(shopItems).where(eq(shopItems.id, id));
  }

  async getUserInventory(userId: string): Promise<UserInventoryItem[]> {
    return db.select().from(userInventory).where(eq(userInventory.userId, userId));
  }

  async getUserInventoryWithItems(userId: string): Promise<{ inventory: UserInventoryItem; shopItem: ShopItem | null }[]> {
    const rows = await db
      .select()
      .from(userInventory)
      .leftJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
      .where(eq(userInventory.userId, userId))
      .orderBy(
        // Unhatched pet eggs first
        sql`CASE WHEN ${userInventory.isHatched} = false AND ${shopItems.type} = 'pet' THEN 0 ELSE 1 END`,
        // Within each group: newest acquired first
        desc(userInventory.acquiredAt)
      );
    return rows.map(r => ({ inventory: r.user_inventory, shopItem: r.shop_items ? withPetStillImage(r.shop_items, r.user_inventory) : null }));
  }

  async addToInventory(userId: string, shopItemId: string, extraFields?: Partial<UserInventoryItem>, stackQty?: number): Promise<UserInventoryItem> {
    if (stackQty && stackQty > 0) {
      // Explicit stacking mode: find existing row for this user+item and increment quantity
      const existing = await this.getInventoryItem(userId, shopItemId);
      if (existing) {
        const [updated] = await db
          .update(userInventory)
          .set({ quantity: (existing.quantity ?? 1) + stackQty })
          .where(eq(userInventory.id, existing.id))
          .returning();
        return updated;
      }
      // No existing row — insert with the given stack qty
      const [item] = await db.insert(userInventory).values({ userId, shopItemId, quantity: stackQty, ...extraFields }).returning();
      return item;
    }

    // No explicit stackQty — fetch the item type to decide whether to stack or insert fresh.
    // Pets and durable fishing poles always get a new row. A pole's remaining
    // uses belong to that physical copy, so merging poles would make one worn
    // pole represent every pole of the same type.
    // Every other item type (special, consumable, accessory, etc.) stacks into the
    // existing row so the player never ends up with duplicate slots and unique
    // indexes (e.g. raid tickets) are never violated.
    let shopItem: ShopItem | undefined;
    try {
      shopItem = await this.getShopItem(shopItemId);
    } catch {}

    const isDurablePole = shopItem?.type === "fishing" && shopItem.fishingType === "pole";
    if (shopItem?.type && shopItem.type !== "pet" && !isDurablePole) {
      // Non-pet: upsert into the single canonical row for this user+item
      const existing = await this.getInventoryItem(userId, shopItemId);
      if (existing) {
        const [updated] = await db
          .update(userInventory)
          .set({ quantity: sql`COALESCE(${userInventory.quantity}, 0) + 1` })
          .where(eq(userInventory.id, existing.id))
          .returning();
        return updated;
      }
      // No row yet — create one with quantity 1
      const [item] = await db.insert(userInventory).values({ userId, shopItemId, quantity: 1, ...extraFields }).returning();
      return item;
    }

    // Pet (or unknown type): insert a fresh row — each copy is its own entity
    const [item] = await db.insert(userInventory).values({ userId, shopItemId, ...extraFields }).returning();

    // Auto-start hatch timer for pet eggs if the caller didn't already supply one.
    // This covers every delivery path (rewards, gifts, quests, milestone drops, etc.)
    // so callers don't need to remember to set it individually.
    if (!extraFields?.hatchStartedAt) {
      try {
        const shopItem = await this.getShopItem(shopItemId);
        if (shopItem?.type === "pet") {
          const [withTimer] = await db
            .update(userInventory)
            .set({ hatchStartedAt: new Date() })
            .where(eq(userInventory.id, item.id))
            .returning();
          if (withTimer) return withTimer;
        }
      } catch (e) {
        console.warn("[addToInventory] could not auto-start hatch timer:", e);
      }
    }
    return item;
  }

  async decrementBaitQuantity(inventoryId: string): Promise<{ depleted: boolean; item: UserInventoryItem | undefined }> {
    return this.decrementInventoryQuantity(inventoryId);
  }

  // Generic "consume one charge" against a stacked inventory row. Used by
  // bait, potions, and any other stackable consumable. If the row drops
  // to zero it's removed entirely so the inventory list stays clean.
  async decrementInventoryQuantity(inventoryId: string): Promise<{ depleted: boolean; item: UserInventoryItem | undefined }> {
    // Atomic decrement: do the qty math in SQL with a guard
    // (`quantity > 0`) so concurrent uses can never double-decrement
    // or take the count below zero. If no row matched (already at
    // zero, or just deleted by another caller) we delete and report
    // depleted. If the post-decrement value is zero, we delete the
    // row in the same transaction so the inventory list stays clean.
    return await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(userInventory)
        .set({ quantity: sql`${userInventory.quantity} - 1` })
        .where(and(eq(userInventory.id, inventoryId), sql`COALESCE(${userInventory.quantity}, 1) > 0`))
        .returning();
      if (!updated) {
        // Either the row never existed, was already at 0, or was
        // deleted by a concurrent caller. Make sure no zero-qty
        // husk lingers in the table.
        await tx.delete(userInventory).where(eq(userInventory.id, inventoryId));
        return { depleted: true, item: undefined };
      }
      if ((updated.quantity ?? 0) <= 0) {
        await tx.delete(userInventory).where(eq(userInventory.id, inventoryId));
        return { depleted: true, item: undefined };
      }
      return { depleted: false, item: updated };
    });
  }

  // Atomic, unambiguous "consume exactly one" for callers that need a
  // definitive yes/no (e.g. the cauldron drop endpoint, where we must only
  // credit the cauldron if a unit was actually taken from the player's
  // inventory). Unlike decrementInventoryQuantity, this distinguishes
  // "consumed the last one" from "nothing happened" via the boolean return.
  // Also enforces ownership so a stolen inventoryId from another user can't
  // be used.
  async tryConsumeOneFromInventory(inventoryId: string, userId: string): Promise<{ consumed: boolean }> {
    return await db.transaction(async (tx) => {
      const { consumed } = await consumeOneFromInventory(tx, userId, inventoryId);
      return { consumed };
    });
  }

  // Stack a freshly-purchased run of one consumable (potion, bait, etc.) into
  // the user's existing rows up to a per-row `limit`, spilling overflow into
  // new rows. Returns every row that was touched/created so the caller can
  // surface "you now have X stacks" feedback if desired.
  //
  // Algorithm (idempotent if `qty === 0`):
  //   1. Look at every existing row of (userId, shopItemId), ordered oldest
  //      first so the first stack the player ever bought stays the head.
  //   2. Top off rows whose quantity < limit, in order, until either qty is
  //      exhausted or every existing row is at the limit.
  //   3. For any leftover qty, insert new rows of size `limit` (last one
  //      gets the remainder).
  async addStackingItem(userId: string, shopItemId: string, qty: number, limit: number = 50): Promise<UserInventoryItem[]> {
    if (qty <= 0) return [];
    if (limit <= 0) limit = 1;

    // Wrap the whole top-off + spill in a transaction with row-level
    // locks (`FOR UPDATE`) on the user's existing rows of this item.
    // Without locks, two concurrent buys can read the same `cur` and
    // each write `cur + add`, dropping one increment on the floor
    // (i.e. the player paid for both but only got one bumped). The
    // transaction also ensures partial failures roll back so coins
    // and inventory stay consistent.
    return await db.transaction(async (tx) => {
      const touched: UserInventoryItem[] = [];

      // Empty-set race: when no rows exist yet for (userId, shopItemId),
      // FOR UPDATE has nothing to lock, so two concurrent first-time
      // buys could both observe "no rows" and each insert their own
      // partial stack — quantity is preserved but the canonical
      // "at most one partial stack" invariant is violated. A
      // transaction-scoped advisory lock keyed on (userId, shopItemId)
      // serializes those concurrent inserts and is auto-released on
      // commit/rollback. The two-int variant takes int4 args, so we
      // hash the (varchar) ids down to int4 with `hashtext`.
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtext(${userId})::int, hashtext(${shopItemId})::int)
      `);

      // Lock & read this user's rows of the item, oldest first so the
      // first stack the player ever bought stays the head row.
      const existingRaw: any = await tx.execute(sql`
        SELECT * FROM user_inventory
        WHERE user_id = ${userId} AND shop_item_id = ${shopItemId}
        ORDER BY acquired_at ASC NULLS FIRST
        FOR UPDATE
      `);
      const existing: UserInventoryItem[] = (existingRaw.rows ?? existingRaw) as UserInventoryItem[];

      let remaining = qty;
      for (const row of existing) {
        if (remaining <= 0) break;
        const cur = row.quantity ?? 1;
        if (cur >= limit) continue;
        const space = limit - cur;
        const add = Math.min(space, remaining);
        // Atomic add against the row's current quantity, capped at
        // `limit` even if a stale read raced us. The cap protects
        // against any future code path that bypasses the lock.
        const [updated] = await tx
          .update(userInventory)
          .set({ quantity: sql`LEAST(${limit}, COALESCE(${userInventory.quantity}, 1) + ${add})` })
          .where(eq(userInventory.id, row.id))
          .returning();
        touched.push(updated);
        remaining -= add;
      }

      while (remaining > 0) {
        const chunk = Math.min(limit, remaining);
        const [inserted] = await tx
          .insert(userInventory)
          .values({ userId, shopItemId, quantity: chunk })
          .returning();
        touched.push(inserted);
        remaining -= chunk;
      }

      return touched;
    });
  }

  async decrementPoleUses(inventoryId: string, userId: string): Promise<UserInventoryItem | undefined> {
    // Durable poles are individual rows. Decrement and delete only the selected
    // owned row when its final use is spent; never delete by item type.
    return db.transaction(async (tx) => {
      const [updated] = await tx
        .update(userInventory)
        .set({ poleUsesLeft: sql`GREATEST(0, ${userInventory.poleUsesLeft} - 1)` })
        .where(and(
          eq(userInventory.id, inventoryId),
          eq(userInventory.userId, userId),
          sql`${userInventory.poleUsesLeft} IS NOT NULL AND ${userInventory.poleUsesLeft} > 0`,
        ))
        .returning();
      if (!updated) return undefined;
      if (updated.poleUsesLeft === 0) {
        await tx.delete(userInventory).where(and(eq(userInventory.id, inventoryId), eq(userInventory.userId, userId)));
        return undefined;
      }
      return updated;
    });
  }

  async getInventoryItem(userId: string, shopItemId: string): Promise<UserInventoryItem | undefined> {
    const [item] = await db
      .select()
      .from(userInventory)
      .where(and(eq(userInventory.userId, userId), eq(userInventory.shopItemId, shopItemId)));
    return item;
  }

  async countInventoryPetCopies(userId: string, shopItemId: string): Promise<number> {
    const rows = await db
      .select()
      .from(userInventory)
      .where(and(eq(userInventory.userId, userId), eq(userInventory.shopItemId, shopItemId)));
    return rows.length;
  }

  async getInventoryItemById(id: string): Promise<UserInventoryItem | undefined> {
    const [item] = await db.select().from(userInventory).where(eq(userInventory.id, id));
    return item;
  }

  async removeFromInventory(id: string): Promise<void> {
    await db.delete(userInventory).where(eq(userInventory.id, id));
  }

  async updateInventoryItem(id: string, updates: Partial<UserInventoryItem>): Promise<UserInventoryItem> {
    const [updated] = await db
      .update(userInventory)
      .set(updates)
      .where(eq(userInventory.id, id))
      .returning();
    return updated;
  }

  async createRewardBundle(name: string, coinAmount: number, message?: string | null): Promise<RewardBundle> {
    const [bundle] = await db.insert(rewardBundles).values({ name, coinAmount, message: message || null }).returning();
    return bundle;
  }

  async addRewardBundleItem(bundleId: string, shopItemId: string): Promise<RewardBundleItem> {
    const [item] = await db.insert(rewardBundleItems).values({ bundleId, shopItemId }).returning();
    return item;
  }

  async getRewardBundleItems(bundleId: string): Promise<RewardBundleItem[]> {
    return db.select().from(rewardBundleItems).where(eq(rewardBundleItems.bundleId, bundleId));
  }

  async createUserReward(userId: string, bundleId: string): Promise<UserReward> {
    const [reward] = await db.insert(userRewards).values({ userId, bundleId }).returning();
    return reward;
  }

  async getUserReward(id: string): Promise<UserReward | undefined> {
    const [reward] = await db.select().from(userRewards).where(eq(userRewards.id, id));
    return reward;
  }

  async getUnclaimedRewards(userId: string): Promise<UserReward[]> {
    return db.select().from(userRewards).where(and(eq(userRewards.userId, userId), eq(userRewards.claimed, false)));
  }

  async claimReward(rewardId: string): Promise<UserReward | undefined> {
    const [reward] = await db.update(userRewards).set({ claimed: true }).where(and(eq(userRewards.id, rewardId), eq(userRewards.claimed, false))).returning();
    return reward;
  }

  async getRewardBundle(id: string): Promise<RewardBundle | undefined> {
    const [bundle] = await db.select().from(rewardBundles).where(eq(rewardBundles.id, id));
    return bundle;
  }

  async getAllRewardBundles(): Promise<RewardBundle[]> {
    return db.select().from(rewardBundles);
  }

  async createCoinPurchase(userId: string, amountUsd: number, coinsReceived: number, stripeSessionId: string): Promise<CoinPurchase> {
    const [purchase] = await db.insert(coinPurchases).values({ userId, amountUsd, coinsReceived, stripeSessionId }).returning();
    return purchase;
  }

  async getCoinPurchaseBySessionId(stripeSessionId: string): Promise<CoinPurchase | undefined> {
    const [purchase] = await db.select().from(coinPurchases).where(eq(coinPurchases.stripeSessionId, stripeSessionId));
    return purchase;
  }

  async getLifetimePurchaseUsd(userId: string): Promise<number> {
    const [row] = await db
      .select({ total: sql<number>`COALESCE(SUM(${coinPurchases.amountUsd}), 0)` })
      .from(coinPurchases)
      .where(eq(coinPurchases.userId, userId));
    return Number((row as any)?.total ?? 0);
  }

  async getDailyPurchaseTotal(userId: string): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const purchases = await db.select().from(coinPurchases).where(
      and(eq(coinPurchases.userId, userId), gte(coinPurchases.createdAt, today))
    );
    return purchases.reduce((sum, p) => sum + p.amountUsd, 0);
  }

  async getWorldLocations(worldId: string): Promise<WorldLocation[]> {
    return db.select().from(worldLocations).where(eq(worldLocations.worldId, worldId)).orderBy(asc(worldLocations.sortOrder));
  }

  async getWorldLocation(id: string): Promise<WorldLocation | undefined> {
    const [loc] = await db.select().from(worldLocations).where(eq(worldLocations.id, id));
    return loc;
  }

  async createWorldLocation(data: Partial<WorldLocation> & { worldId: string; name: string; type: string }): Promise<WorldLocation> {
    const [loc] = await db.insert(worldLocations).values(data).returning();
    return loc;
  }

  async updateWorldLocation(id: string, data: Partial<WorldLocation>): Promise<WorldLocation> {
    const [loc] = await db.update(worldLocations).set(data).where(eq(worldLocations.id, id)).returning();
    return loc;
  }

  async flipWorldLocation(id: string): Promise<WorldLocation> {
    const [current] = await db.select().from(worldLocations).where(eq(worldLocations.id, id));
    const [loc] = await db.update(worldLocations).set({ flipped: !current.flipped }).where(eq(worldLocations.id, id)).returning();
    return loc;
  }

  async deleteWorldLocation(id: string): Promise<void> {
    // Remove all objects, enemies (with their drops), fish, and bundle/decor assignments
    await db.delete(locationObjects).where(eq(locationObjects.locationId, id));
    const locEnemies = await db.select({ id: locationEnemies.id }).from(locationEnemies).where(eq(locationEnemies.locationId, id));
    if (locEnemies.length > 0) {
      await db.delete(enemyDrops).where(inArray(enemyDrops.enemyId, locEnemies.map(e => e.id)));
    }
    await db.delete(locationEnemies).where(eq(locationEnemies.locationId, id));
    await db.delete(pondFish).where(eq(pondFish.locationId, id));
    await db.delete(locationHouseBundles).where(eq(locationHouseBundles.locationId, id));
    await db.delete(locationHomeDecor).where(eq(locationHomeDecor.locationId, id));
    // Unassign shop items rather than delete them
    await db.update(shopItems).set({ locationId: null }).where(eq(shopItems.locationId, id));
    await db.delete(worldLocations).where(eq(worldLocations.id, id));
  }

  async getAllWorlds(): Promise<World[]> {
    return db.select().from(worlds);
  }

  async getWorld(id: string): Promise<World | undefined> {
    const [w] = await db.select().from(worlds).where(eq(worlds.id, id));
    return w;
  }

  async createWorld(data: { id: string; name: string; iconUrl?: string | null; bgUrl?: string | null; posX: number; posY: number; glowColor: string; isDefault?: boolean }): Promise<World> {
    const [w] = await db.insert(worlds).values({
      id: data.id,
      name: data.name,
      iconUrl: data.iconUrl || null,
      bgUrl: data.bgUrl || null,
      posX: data.posX,
      posY: data.posY,
      glowColor: data.glowColor,
      isDefault: data.isDefault || false,
    }).returning();
    return w;
  }

  async updateWorldPosition(id: string, posX: number, posY: number): Promise<World> {
    const [w] = await db.update(worlds).set({ posX, posY }).where(eq(worlds.id, id)).returning();
    return w;
  }

  async updateWorld(id: string, data: Partial<World>): Promise<World> {
    const [w] = await db.update(worlds).set(data).where(eq(worlds.id, id)).returning();
    return w;
  }

  async deleteWorld(id: string): Promise<void> {
    // Cascade through every location belonging to this world
    const locs = await db.select({ id: worldLocations.id }).from(worldLocations).where(eq(worldLocations.worldId, id));
    for (const loc of locs) await this.deleteWorldLocation(loc.id);
    // World-level decorations and buildings
    await db.delete(worldBuildings).where(eq(worldBuildings.worldId, id));
    await db.delete(worldDecorPlacements).where(eq(worldDecorPlacements.worldId, id));
    // Unassign (not delete) shop items that reference this world
    await db.update(shopItems).set({ worldId: null as unknown as string }).where(eq(shopItems.worldId, id));
    await db.delete(worlds).where(eq(worlds.id, id));
  }

  async getGameSetting(key: string): Promise<string | null> {
    const [row] = await db.select().from(gameSettings).where(eq(gameSettings.key, key));
    return row?.value ?? null;
  }

  async setGameSetting(key: string, value: string): Promise<void> {
    await db.insert(gameSettings).values({ key, value }).onConflictDoUpdate({ target: gameSettings.key, set: { value } });
  }

  async getLocationObjects(locationId: string): Promise<LocationObject[]> {
    return db.select().from(locationObjects).where(eq(locationObjects.locationId, locationId)).orderBy(asc(locationObjects.createdAt));
  }

  async createLocationObject(data: { locationId: string; imageUrl: string; posX?: number; posY?: number; width?: number }): Promise<LocationObject> {
    const [obj] = await db.insert(locationObjects).values({
      locationId: data.locationId,
      imageUrl: data.imageUrl,
      posX: data.posX ?? 50,
      posY: data.posY ?? 50,
      width: data.width ?? 80,
    }).returning();
    return obj;
  }

  async deleteLocationObject(id: string): Promise<void> {
    await db.delete(locationObjects).where(eq(locationObjects.id, id));
  }

  async getLocationItems(locationId: string): Promise<ShopItem[]> {
    return db.select().from(shopItems).where(eq(shopItems.locationId, locationId));
  }

  async assignItemToLocation(itemId: string, locationId: string): Promise<ShopItem> {
    const [item] = await db.update(shopItems).set({ locationId }).where(eq(shopItems.id, itemId)).returning();
    return item;
  }

  async unassignItemFromLocation(itemId: string): Promise<ShopItem> {
    const [item] = await db.update(shopItems).set({ locationId: null }).where(eq(shopItems.id, itemId)).returning();
    return item;
  }

  async updateShopItemPosition(itemId: string, posX: number, posY: number, width: number): Promise<ShopItem> {
    const [item] = await db.update(shopItems).set({ shopPosX: posX, shopPosY: posY, shopWidth: width }).where(eq(shopItems.id, itemId)).returning();
    return item;
  }

  async updateLocationObject(id: string, data: Partial<{ posX: number; posY: number; width: number }>): Promise<LocationObject> {
    const [obj] = await db.update(locationObjects).set(data).where(eq(locationObjects.id, id)).returning();
    return obj;
  }

  async getAllPetTemplates(opts?: { includeTest?: boolean; testOnly?: boolean }): Promise<PetTemplate[]> {
    if (opts?.testOnly) {
      return db.select().from(petTemplates)
        .where(eq(petTemplates.isTest, true))
        .orderBy(asc(petTemplates.createdAt));
    }
    if (opts?.includeTest) {
      return db.select().from(petTemplates).orderBy(asc(petTemplates.createdAt));
    }
    // Default: hide Test-Animator sandbox pets from regular admin / game lists.
    return db.select().from(petTemplates)
      .where(eq(petTemplates.isTest, false))
      .orderBy(asc(petTemplates.createdAt));
  }

  async getPetTemplate(id: string): Promise<PetTemplate | undefined> {
    const [t] = await db.select().from(petTemplates).where(eq(petTemplates.id, id));
    return t;
  }

  async createPetTemplate(name: string, opts?: { isTest?: boolean }): Promise<PetTemplate> {
    const [t] = await db.insert(petTemplates).values({ name, isTest: opts?.isTest ?? false }).returning();
    return t;
  }

  async updatePetTemplate(id: string, data: Partial<PetTemplate>): Promise<PetTemplate> {
    const [t] = await db.update(petTemplates).set(data).where(eq(petTemplates.id, id)).returning();
    return t;
  }

  async deletePetTemplate(id: string): Promise<void> {
    await db.delete(petTemplateParts).where(eq(petTemplateParts.templateId, id));
    // Detach the template from any shop items rather than deleting the items
    await db.update(shopItems).set({ petTemplateId: null }).where(eq(shopItems.petTemplateId, id));
    await db.delete(petTemplates).where(eq(petTemplates.id, id));
  }

  async getPetTemplateParts(templateId: string, form: "base" | "evolution" = "base"): Promise<PetTemplatePart[]> {
    return db.select().from(petTemplateParts).where(and(
      eq(petTemplateParts.templateId, templateId),
      eq(petTemplateParts.form, form),
    ));
  }

  async createPetTemplatePart(data: { templateId: string; form?: "base" | "evolution"; partType: string; view: string; imageUrl: string; posX?: number; posY?: number; width?: number; height?: number; zIndex?: number; pivotX?: number; pivotY?: number; rotation?: number }): Promise<PetTemplatePart> {
    const [p] = await db.insert(petTemplateParts).values({
      templateId: data.templateId,
      form: data.form ?? "base",
      partType: data.partType,
      view: data.view,
      imageUrl: data.imageUrl,
      posX: data.posX ?? 0,
      posY: data.posY ?? 0,
      width: data.width ?? 100,
      height: data.height ?? 100,
      zIndex: data.zIndex ?? 0,
      pivotX: data.pivotX ?? 50,
      pivotY: data.pivotY ?? 50,
      rotation: data.rotation ?? 0,
    }).returning();
    return p;
  }

  async updatePetTemplatePart(id: string, data: Partial<PetTemplatePart>): Promise<PetTemplatePart> {
    const [p] = await db.update(petTemplateParts).set(data).where(eq(petTemplateParts.id, id)).returning();
    return p;
  }

  async deletePetTemplatePart(id: string): Promise<void> {
    await db.delete(petTemplateParts).where(eq(petTemplateParts.id, id));
  }

  async deletePetTemplatePartsByTemplate(templateId: string): Promise<void> {
    await db.delete(petTemplateParts).where(eq(petTemplateParts.templateId, templateId));
  }

  async getDailyItemPurchaseCount(userId: string): Promise<number> {
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const rows = await db.select()
      .from(userInventory)
      .innerJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
      .where(
        and(
          eq(userInventory.userId, userId),
          gte(userInventory.acquiredAt, dayStart),
          ne(shopItems.type, "pet")
        )
      );
    return rows.length;
  }

  async getAdminUsers(): Promise<User[]> {
    return db.select().from(users).where(eq(users.isAdmin, true));
  }

  async createSupportMessage(data: InsertSupportMessage): Promise<SupportMessage> {
    const [msg] = await db.insert(supportMessages).values(data).returning();
    return msg;
  }

  async getAllSupportMessages(): Promise<SupportMessage[]> {
    return db.select().from(supportMessages).orderBy(desc(supportMessages.createdAt));
  }

  async markSupportMessageRead(id: string): Promise<void> {
    await db.update(supportMessages).set({ isRead: true }).where(eq(supportMessages.id, id));
  }

  async deleteSupportMessage(id: string): Promise<void> {
    await db.delete(supportMessages).where(eq(supportMessages.id, id));
  }

  async createAdminMessage(username: string, subject: string, message: string): Promise<AdminMessage> {
    const [msg] = await db.insert(adminMessages).values({ username, subject, message }).returning();
    return msg;
  }

  async getAdminMessagesByUsername(username: string): Promise<AdminMessage[]> {
    return db.select().from(adminMessages).where(eq(adminMessages.username, username)).orderBy(desc(adminMessages.createdAt));
  }

  async deleteAdminMessage(id: string): Promise<void> {
    await db.delete(adminMessages).where(eq(adminMessages.id, id));
  }

  async deleteAdminMessageForUsername(id: string, username: string): Promise<boolean> {
    const deleted = await db.delete(adminMessages)
      .where(and(eq(adminMessages.id, id), eq(adminMessages.username, username)))
      .returning({ id: adminMessages.id });
    return deleted.length === 1;
  }

  async getLocationEnemies(locationId: string): Promise<LocationEnemy[]> {
    return db.select().from(locationEnemies).where(eq(locationEnemies.locationId, locationId)).orderBy(asc(locationEnemies.sortOrder));
  }

  async getLocationEnemy(id: string): Promise<LocationEnemy | undefined> {
    const [enemy] = await db.select().from(locationEnemies).where(eq(locationEnemies.id, id));
    return enemy;
  }

  async getLocationEnemiesByTier(locationId: string, tier: number): Promise<any[]> {
    const result: any = await db.execute(
      sql`SELECT * FROM location_enemies WHERE location_id = ${locationId} AND cave_tier = ${tier} ORDER BY created_at ASC`
    );
    return result.rows ?? result;
  }

  async createLocationEnemy(data: { locationId: string; name: string; imageUrl?: string | null; isBoss?: boolean; archetype?: string; coinReward?: number; bossSpecialAttack?: string | null }): Promise<LocationEnemy> {
    const [enemy] = await db.insert(locationEnemies).values({
      locationId: data.locationId,
      name: data.name,
      imageUrl: data.imageUrl || null,
      isBoss: data.isBoss || false,
      archetype: data.archetype || "balanced",
      bossSpecialAttack: data.bossSpecialAttack || null,
      coinReward: data.coinReward || 0,
    }).returning();
    return enemy;
  }

  async createCaveEnemy(data: { locationId: string; name: string; imageUrl?: string | null; isBoss?: boolean; isMiniBoss?: boolean; caveTier?: number | null; coinReward?: number; bossSpecialAttack?: string | null }): Promise<any> {
    const result: any = await db.execute(sql`
      INSERT INTO location_enemies (location_id, name, image_url, is_boss, is_mini_boss, cave_tier, coin_reward, boss_special_attack, archetype)
      VALUES (
        ${data.locationId},
        ${data.name},
        ${data.imageUrl ?? null},
        ${data.isBoss ?? false},
        ${data.isMiniBoss ?? false},
        ${data.caveTier ?? null},
        ${data.coinReward ?? 0},
        ${data.bossSpecialAttack ?? null},
        'balanced'
      )
      RETURNING *
    `);
    const rows = result.rows ?? result;
    return Array.isArray(rows) ? rows[0] : rows;
  }

  async getPetCaveProgress(petInventoryId: string): Promise<{ currentTier: number; completedTiers: number[] } | null> {
    const result: any = await db.execute(
      sql`SELECT current_tier, completed_tiers FROM pet_cave_progress WHERE pet_inventory_id = ${petInventoryId}`
    );
    const rows = result.rows ?? result;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const row = rows[0];
    return {
      currentTier: row.current_tier ?? 1,
      completedTiers: Array.isArray(row.completed_tiers) ? row.completed_tiers : (JSON.parse(row.completed_tiers || "[]")),
    };
  }

  async upsertPetCaveProgress(petInventoryId: string, currentTier: number, completedTiers: number[]): Promise<void> {
    const tiersJson = JSON.stringify(completedTiers);
    await db.execute(sql`
      INSERT INTO pet_cave_progress (pet_inventory_id, current_tier, completed_tiers)
      VALUES (${petInventoryId}, ${currentTier}, ${tiersJson}::jsonb)
      ON CONFLICT (pet_inventory_id) DO UPDATE
        SET current_tier = EXCLUDED.current_tier,
            completed_tiers = EXCLUDED.completed_tiers
    `);
  }

  async completePetCaveTier(petInventoryId: string, tier: number): Promise<{ currentTier: number; completedTiers: number[]; newlyCompleted: boolean }> {
    return db.transaction(async (tx) => {
      // Serialize completions for one pet, including the first completion when
      // there is not yet a progress row for SELECT ... FOR UPDATE to lock.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${petInventoryId})::int)`);
      const result: any = await tx.execute(sql`
        SELECT current_tier, completed_tiers
        FROM pet_cave_progress
        WHERE pet_inventory_id = ${petInventoryId}
        FOR UPDATE
      `);
      const rows = result.rows ?? result;
      const row = Array.isArray(rows) ? rows[0] : undefined;
      const previousCompleted: number[] = row
        ? (Array.isArray(row.completed_tiers) ? row.completed_tiers : JSON.parse(row.completed_tiers || "[]"))
        : [];
      const newlyCompleted = !previousCompleted.includes(tier);
      const { completedTiers, currentTier } = completeCaveTier({
        currentTier: row?.current_tier ?? 1,
        completedTiers: previousCompleted,
      }, tier);
      await tx.execute(sql`
        INSERT INTO pet_cave_progress (pet_inventory_id, current_tier, completed_tiers)
        VALUES (${petInventoryId}, ${currentTier}, ${JSON.stringify(completedTiers)}::jsonb)
        ON CONFLICT (pet_inventory_id) DO UPDATE
          SET current_tier = EXCLUDED.current_tier,
              completed_tiers = EXCLUDED.completed_tiers
      `);
      return { currentTier, completedTiers, newlyCompleted };
    });
  }

  async updateLocationEnemy(id: string, data: Partial<{ name: string; imageUrl: string | null; isBoss: boolean; archetype: string; coinReward: number; bossSpecialAttack: string | null }>): Promise<LocationEnemy> {
    const [updated] = await db.update(locationEnemies).set(data).where(eq(locationEnemies.id, id)).returning();
    return updated;
  }

  async deleteLocationEnemy(id: string): Promise<void> {
    await db.delete(enemyDrops).where(eq(enemyDrops.enemyId, id));
    await db.delete(locationEnemies).where(eq(locationEnemies.id, id));
  }

  async getEnemyDrops(enemyId: string): Promise<EnemyDrop[]> {
    return db.select().from(enemyDrops).where(eq(enemyDrops.enemyId, enemyId));
  }

  async createEnemyDrop(data: { enemyId: string; shopItemId: string; dropRate: number }): Promise<EnemyDrop> {
    const [drop] = await db.insert(enemyDrops).values(data).returning();
    return drop;
  }

  async deleteEnemyDrop(id: string): Promise<void> {
    await db.delete(enemyDrops).where(eq(enemyDrops.id, id));
  }

  async getAllBadges(): Promise<Badge[]> {
    return db.select().from(badges).orderBy(desc(badges.createdAt));
  }

  async getBadgeByName(name: string): Promise<Badge | undefined> {
    const [badge] = await db.select().from(badges).where(eq(badges.name, name));
    return badge;
  }

  async createBadge(name: string, imageUrl: string, dailyRewardCoins?: number | null, badgePoints?: number, claimType?: string): Promise<Badge> {
    const [badge] = await db.insert(badges).values({ name, imageUrl, dailyRewardCoins: dailyRewardCoins ?? null, badgePoints: badgePoints ?? 0, claimType: claimType ?? "daily" }).returning();
    return badge;
  }

  async deleteBadge(id: string): Promise<void> {
    await db.delete(userBadges).where(eq(userBadges.badgeId, id));
    await db.delete(badgeRewardClaims).where(eq(badgeRewardClaims.badgeId, id));
    await db.delete(badges).where(eq(badges.id, id));
  }

  async updateBadgeDailyReward(id: string, dailyRewardCoins: number | null): Promise<void> {
    await db.update(badges).set({ dailyRewardCoins }).where(eq(badges.id, id));
  }

  async updateBadge(id: string, data: { dailyRewardCoins?: number | null; badgePoints?: number; name?: string; imageUrl?: string; claimType?: string; rarity?: string; obtainDescription?: string | null; hidden?: boolean }): Promise<void> {
    await db.update(badges).set(data).where(eq(badges.id, id));
  }

  async listEmblems(): Promise<Emblem[]> {
    return db.select().from(emblems).orderBy(desc(emblems.createdAt));
  }

  async createEmblem(data: { name: string; description?: string | null; imageUrl: string }): Promise<Emblem> {
    const [row] = await db.insert(emblems).values({
      name: data.name,
      description: data.description ?? null,
      imageUrl: data.imageUrl,
    }).returning();
    return row;
  }

  async updateEmblem(id: string, data: { name?: string; description?: string | null; imageUrl?: string }): Promise<void> {
    await db.update(emblems).set(data).where(eq(emblems.id, id));
  }

  async deleteEmblem(id: string): Promise<void> {
    await db.delete(emblems).where(eq(emblems.id, id));
  }

  async getUserBadges(userId: string): Promise<(UserBadge & { name: string; imageUrl: string; dailyRewardCoins: number | null; claimType: string; badgePoints: number; lastClaimedAt: Date | null })[]> {
    const rows = await db
      .select({
        id: userBadges.id,
        userId: userBadges.userId,
        badgeId: userBadges.badgeId,
        awardedAt: userBadges.awardedAt,
        name: badges.name,
        imageUrl: badges.imageUrl,
        dailyRewardCoins: badges.dailyRewardCoins,
        claimType: badges.claimType,
        badgePoints: badges.badgePoints,
        lastClaimedAt: badgeRewardClaims.lastClaimedAt,
      })
      .from(userBadges)
      .innerJoin(badges, eq(userBadges.badgeId, badges.id))
      .leftJoin(badgeRewardClaims, and(
        eq(badgeRewardClaims.userId, userId),
        eq(badgeRewardClaims.badgeId, userBadges.badgeId)
      ))
      .where(eq(userBadges.userId, userId))
      .orderBy(desc(userBadges.awardedAt));
    return rows;
  }

  async getBadgeLeaderboard(limit = 50): Promise<{ userId: string; username: string; profileImage: string | null; totalPoints: number; topBadges: { id: string; name: string; imageUrl: string }[]; allBadges: { id: string; name: string; imageUrl: string }[] }[]> {
    // Rank by lifetime coins earned. For users who existed before the totalCoinsEarned
    // column was added (their value is 0), fall back to their current coin balance as
    // a reasonable proxy so they still appear on the leaderboard.
    const rankScore = sql<number>`GREATEST(${users.totalCoinsEarned}, ${users.coins})`;

    // NOTE: profileImage is intentionally NOT selected here. Profile pictures
    // are stored as base64 data URLs and would balloon this payload to ~1.3 MB.
    // The frontend fetches avatars in batch via POST /api/users/avatars instead.
    const topUsers = await db
      .select({
        userId: users.id,
        username: users.username,
        totalCoinsEarned: users.totalCoinsEarned,
        coins: users.coins,
      })
      .from(users)
      .where(and(
        sql`GREATEST(${users.totalCoinsEarned}, ${users.coins}) > 0`,
        sql`${users.isAdmin} IS NOT TRUE`,
        sql`${users.isModerator} IS NOT TRUE`,
        sql`${users.isBot} IS NOT TRUE`,
      ))
      .orderBy(desc(rankScore))
      .limit(limit * 2); // fetch extra to account for excluded usernames

    const filtered = topUsers
      .filter(u => !LEADERBOARD_EXCLUDED_USERNAMES.has(u.username.toLowerCase()))
      .slice(0, limit);

    if (filtered.length === 0) return [];

    // Fetch badges for these users to show on their leaderboard card
    const userIds = filtered.map(u => u.userId);
    const badgeRows = await db
      .select({
        userId: userBadges.userId,
        badgeId: badges.id,
        badgeName: badges.name,
        badgeImageUrl: badges.imageUrl,
      })
      .from(userBadges)
      .innerJoin(badges, eq(userBadges.badgeId, badges.id))
      .where(inArray(userBadges.userId, userIds));

    const badgeMap = new Map<string, { id: string; name: string; imageUrl: string }[]>();
    for (const row of badgeRows) {
      if (!badgeMap.has(row.userId)) badgeMap.set(row.userId, []);
      badgeMap.get(row.userId)!.push({ id: row.badgeId, name: row.badgeName, imageUrl: row.badgeImageUrl });
    }

    return filtered.map(u => {
      const allBadges = badgeMap.get(u.userId) ?? [];
      const score = Math.max(u.totalCoinsEarned, u.coins);
      return {
        userId: u.userId,
        username: u.username,
        profileImage: null, // fetched separately via /api/users/avatars
        totalPoints: score, // field name kept for API compatibility
        topBadges: allBadges.slice(0, 3),
        allBadges,
      };
    });
  }

  async getDevotionLeaderboard(limit = 50): Promise<{ userId: string; username: string; profileImage: string | null; totalPoints: number; topBadges: { id: string; name: string; imageUrl: string }[]; allBadges: { id: string; name: string; imageUrl: string }[] }[]> {
    // "Adventurer's Devotion": lifetime earnings (using same MAX-fallback as the
    // Hall of Earnings) minus the total coins this user has received from coin-bundle
    // purchases. Score is clamped to >= 0. Users with score 0 are excluded.
    const purchaseTotalsRows = await db
      .select({
        userId: coinPurchases.userId,
        totalPurchased: sql<number>`COALESCE(SUM(${coinPurchases.coinsReceived}), 0)`.as("total_purchased"),
      })
      .from(coinPurchases)
      .groupBy(coinPurchases.userId);
    const purchaseTotals = new Map<string, number>();
    for (const row of purchaseTotalsRows) {
      purchaseTotals.set(row.userId, Number(row.totalPurchased) || 0);
    }

    // Fetch a generous candidate pool — we'll re-rank by devotion score in JS so
    // bundle-heavy users at the top of Hall of Earnings can drop down or off-list.
    // NOTE: profileImage intentionally not selected — see getBadgeLeaderboard.
    const candidates = await db
      .select({
        userId: users.id,
        username: users.username,
        totalCoinsEarned: users.totalCoinsEarned,
        coins: users.coins,
      })
      .from(users)
      .where(and(
        sql`GREATEST(${users.totalCoinsEarned}, ${users.coins}) > 0`,
        sql`${users.isAdmin} IS NOT TRUE`,
        sql`${users.isModerator} IS NOT TRUE`,
        sql`${users.isBot} IS NOT TRUE`,
      ));

    const scored = candidates
      .filter(u => !LEADERBOARD_EXCLUDED_USERNAMES.has(u.username.toLowerCase()))
      .map(u => {
        const earnings = Math.max(u.totalCoinsEarned, u.coins);
        const purchased = purchaseTotals.get(u.userId) ?? 0;
        const score = Math.max(0, earnings - purchased);
        return { ...u, score };
      })
      .filter(u => u.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    if (scored.length === 0) return [];

    const userIds = scored.map(u => u.userId);
    const badgeRows = await db
      .select({
        userId: userBadges.userId,
        badgeId: badges.id,
        badgeName: badges.name,
        badgeImageUrl: badges.imageUrl,
      })
      .from(userBadges)
      .innerJoin(badges, eq(userBadges.badgeId, badges.id))
      .where(inArray(userBadges.userId, userIds));

    const badgeMap = new Map<string, { id: string; name: string; imageUrl: string }[]>();
    for (const row of badgeRows) {
      if (!badgeMap.has(row.userId)) badgeMap.set(row.userId, []);
      badgeMap.get(row.userId)!.push({ id: row.badgeId, name: row.badgeName, imageUrl: row.badgeImageUrl });
    }

    return scored.map(u => {
      const allBadges = badgeMap.get(u.userId) ?? [];
      return {
        userId: u.userId,
        username: u.username,
        profileImage: null, // fetched separately via /api/users/avatars
        totalPoints: u.score,
        topBadges: allBadges.slice(0, 3),
        allBadges,
      };
    });
  }

  async getKeepersCentralEnemies(): Promise<(KeepersCentralEnemy & { enemyName: string; enemyImageUrl: string | null })[]> {
    const rows = await db
      .select({
        id: keepersCentralEnemies.id,
        enemyId: keepersCentralEnemies.enemyId,
        spawnX: keepersCentralEnemies.spawnX,
        spawnY: keepersCentralEnemies.spawnY,
        createdAt: keepersCentralEnemies.createdAt,
        enemyName: enemies.name,
        enemyImageUrl: effectiveEnemyArtworkSql(enemies.id, enemies.imageUrl),
      })
      .from(keepersCentralEnemies)
      .innerJoin(enemies, eq(keepersCentralEnemies.enemyId, enemies.id))
      .orderBy(keepersCentralEnemies.createdAt);
    return rows;
  }

  async addKeepersCentralEnemy(enemyId: string, spawnX: number, spawnY: number): Promise<KeepersCentralEnemy> {
    const [row] = await db.insert(keepersCentralEnemies).values({ enemyId, spawnX, spawnY }).returning();
    return row;
  }

  async removeKeepersCentralEnemy(id: string): Promise<void> {
    await db.delete(keepersCentralEnemies).where(eq(keepersCentralEnemies.id, id));
  }

  async getKcDoors(worldId: string): Promise<KcDoor[]> {
    return db.select().from(kcDoors).where(eq(kcDoors.worldId, worldId)).orderBy(kcDoors.createdAt);
  }

  async createKcDoor(data: { worldId: string; name: string; posX: number; posY: number; triggerRadius: number; bgUrl?: string | null; isShop?: boolean }): Promise<KcDoor> {
    const [row] = await db.insert(kcDoors).values(data).returning();
    return row;
  }

  async updateKcDoor(id: string, data: { name?: string; posX?: number; posY?: number; triggerRadius?: number; bgUrl?: string | null; isShop?: boolean }): Promise<KcDoor> {
    const [row] = await db.update(kcDoors).set(data).where(eq(kcDoors.id, id)).returning();
    return row;
  }

  async deleteKcDoor(id: string): Promise<void> {
    await db.delete(kcDoorDecorPlacements).where(eq(kcDoorDecorPlacements.doorId, id));
    await db.delete(kcDoors).where(eq(kcDoors.id, id));
  }

  async getKcDoorDecorPlacements(doorId: string): Promise<KcDoorDecorPlacement[]> {
    return db.select().from(kcDoorDecorPlacements).where(eq(kcDoorDecorPlacements.doorId, doorId)).orderBy(kcDoorDecorPlacements.createdAt);
  }

  async createKcDoorDecorPlacement(data: { doorId: string; name: string; imageUrl: string; posX: number; posY: number; size?: number }): Promise<KcDoorDecorPlacement> {
    const [row] = await db.insert(kcDoorDecorPlacements).values({ ...data, size: data.size ?? 100 }).returning();
    return row;
  }

  async updateKcDoorDecorPlacement(id: string, data: { posX?: number; posY?: number; size?: number; flipped?: boolean }): Promise<KcDoorDecorPlacement> {
    const [row] = await db.update(kcDoorDecorPlacements).set(data).where(eq(kcDoorDecorPlacements.id, id)).returning();
    return row;
  }

  async deleteKcDoorDecorPlacement(id: string): Promise<void> {
    await db.delete(kcDoorDecorPlacements).where(eq(kcDoorDecorPlacements.id, id));
  }

  async getBadgeRewardClaim(userId: string, badgeId: string): Promise<{ lastClaimedAt: Date } | null> {
    const [row] = await db.select({ lastClaimedAt: badgeRewardClaims.lastClaimedAt })
      .from(badgeRewardClaims)
      .where(and(eq(badgeRewardClaims.userId, userId), eq(badgeRewardClaims.badgeId, badgeId)));
    return row ?? null;
  }

  async upsertBadgeRewardClaim(userId: string, badgeId: string): Promise<void> {
    const now = new Date();
    const existing = await this.getBadgeRewardClaim(userId, badgeId);
    if (existing) {
      await db.update(badgeRewardClaims)
        .set({ lastClaimedAt: now })
        .where(and(eq(badgeRewardClaims.userId, userId), eq(badgeRewardClaims.badgeId, badgeId)));
    } else {
      await db.insert(badgeRewardClaims).values({ userId, badgeId, lastClaimedAt: now });
    }
  }

  async getBadgeRecipients(badgeId: string): Promise<{ userId: string; username: string; profileImage: string | null; awardedAt: Date }[]> {
    const rows = await db
      .select({ userId: userBadges.userId, username: users.username, profileImage: users.profileImage, awardedAt: userBadges.awardedAt })
      .from(userBadges)
      .innerJoin(users, eq(userBadges.userId, users.id))
      .where(eq(userBadges.badgeId, badgeId))
      .orderBy(desc(userBadges.awardedAt));
    return rows;
  }

  async awardBadge(userId: string, badgeId: string): Promise<UserBadge> {
    const existing = await db.select().from(userBadges).where(and(eq(userBadges.userId, userId), eq(userBadges.badgeId, badgeId)));
    if (existing.length > 0) return existing[0];
    const [row] = await db.insert(userBadges).values({ userId, badgeId }).returning();
    return row;
  }

  async revokeBadge(userId: string, badgeId: string): Promise<void> {
    await db.delete(userBadges).where(and(eq(userBadges.userId, userId), eq(userBadges.badgeId, badgeId)));
  }

  // Overlay each listing's `itemImageUrl` with the LATEST imageUrl from the
  // matching shop_items row (when shop_item_id resolves). The listing's
  // image_url column is a snapshot taken at listing creation time, which
  // means admin updates to a shop item's artwork would otherwise never
  // propagate to existing market listings — a buyer browsing the player
  // market would still see the old picture even though the same item in
  // the shop / inventory has been refreshed. This batch-fetches all the
  // referenced shop items in a single query and rewrites the field on
  // the way out, so reads are always "live" without needing to backfill
  // or re-write rows on every admin save. Listings whose shop_item_id is
  // null or missing from shop_items keep their stored snapshot URL.
  private async overlayMarketImages(listings: PlayerMarketListing[]): Promise<PlayerMarketListing[]> {
    if (listings.length === 0) return listings;
    const ids = Array.from(new Set(listings.map(l => l.shopItemId).filter((v): v is string => !!v)));
    if (ids.length === 0) return listings;
    const items = await db.select({ id: shopItems.id, imageUrl: shopItems.imageUrl })
      .from(shopItems)
      .where(inArray(shopItems.id, ids));
    const imageById = new Map(items.map(i => [i.id, i.imageUrl] as const));
    return listings.map(l => {
      const fresh = l.shopItemId ? imageById.get(l.shopItemId) : undefined;
      return fresh ? { ...l, itemImageUrl: fresh } : l;
    });
  }

  async getMarketListings(filters?: { search?: string; itemType?: string; orderAsc?: boolean }): Promise<PlayerMarketListing[]> {
    // Build a type condition for the given filter value
    const buildTypeCond = (t: string) => {
      if (t === "fish") return or(eq(playerMarketListings.itemType, "fish"), eq(playerMarketListings.itemType, "fishing"));
      if (t === "items") return and(
        ne(playerMarketListings.itemType, "fish"),
        ne(playerMarketListings.itemType, "fishing"),
        ne(playerMarketListings.itemType, "pet_egg")
      );
      return eq(playerMarketListings.itemType, t);
    };

    const activeOnly = eq(playerMarketListings.status, "active");
    const hasTypeFilter = !!(filters?.itemType && filters.itemType !== "all");
    const typeCond = hasTypeFilter ? buildTypeCond(filters!.itemType!) : undefined;

    let whereCond: any;
    if (filters?.search) {
      const term = `%${filters.search}%`;
      const searchCond = or(ilike(playerMarketListings.itemName, term), ilike(playerMarketListings.sellerName, term));
      whereCond = typeCond
        ? and(activeOnly, typeCond, searchCond)
        : and(activeOnly, searchCond);
    } else if (typeCond) {
      whereCond = and(activeOnly, typeCond);
    } else {
      whereCond = activeOnly;
    }

    const rows = await db.select().from(playerMarketListings)
      .where(whereCond)
      .orderBy(filters?.orderAsc ? asc(playerMarketListings.createdAt) : desc(playerMarketListings.createdAt));
    return this.overlayMarketImages(rows);
  }

  async getMyMarketListings(sellerId: string): Promise<PlayerMarketListing[]> {
    const rows = await db.select().from(playerMarketListings)
      .where(eq(playerMarketListings.sellerId, sellerId))
      .orderBy(asc(playerMarketListings.createdAt));
    return this.overlayMarketImages(rows);
  }

  async getMarketListing(id: string): Promise<PlayerMarketListing | undefined> {
    const [listing] = await db.select().from(playerMarketListings).where(eq(playerMarketListings.id, id));
    if (!listing) return undefined;
    const [fresh] = await this.overlayMarketImages([listing]);
    return fresh;
  }

  async createMarketListing(data: { sellerId: string; sellerName: string; inventoryId: string; shopItemId: string; itemName: string; itemImageUrl?: string | null; itemType: string; price: number }): Promise<PlayerMarketListing> {
    await db.update(userInventory).set({ isListed: true }).where(eq(userInventory.id, data.inventoryId));
    const [listing] = await db.insert(playerMarketListings).values(data).returning();
    return listing;
  }

  async buyMarketListing(listingId: string, buyerId: string): Promise<{ listing: PlayerMarketListing; price: number }> {
    const [listing] = await db.select().from(playerMarketListings).where(and(eq(playerMarketListings.id, listingId), eq(playerMarketListings.status, "active")));
    if (!listing) throw new Error("Listing not found or not active");
    await db.update(playerMarketListings).set({ status: "sold", buyerId }).where(eq(playerMarketListings.id, listingId));
    await db.update(userInventory).set({ userId: buyerId, isListed: false }).where(eq(userInventory.id, listing.inventoryId));
    return { listing, price: listing.price };
  }

  async collectMarketCoins(listingId: string, sellerId: string): Promise<number> {
    const [listing] = await db.select().from(playerMarketListings).where(and(eq(playerMarketListings.id, listingId), eq(playerMarketListings.sellerId, sellerId), eq(playerMarketListings.status, "sold")));
    if (!listing) throw new Error("Listing not found or coins not ready");
    await db.delete(playerMarketListings).where(eq(playerMarketListings.id, listingId));
    return listing.price;
  }

  async cancelMarketListing(listingId: string, sellerId: string): Promise<void> {
    const [listing] = await db.select().from(playerMarketListings).where(and(eq(playerMarketListings.id, listingId), eq(playerMarketListings.sellerId, sellerId), eq(playerMarketListings.status, "active")));
    if (!listing) throw new Error("Listing not found or already sold");
    await db.update(userInventory).set({ isListed: false }).where(eq(userInventory.id, listing.inventoryId));
    await db.delete(playerMarketListings).where(eq(playerMarketListings.id, listingId));
  }

  async buyMarketSlot(userId: string): Promise<User> {
    const user = await this.getUser(userId);
    if (!user) throw new Error("User not found");
    if ((user.marketExtraSlots ?? 0) >= 25) throw new Error("Maximum slot limit reached");
    // Atomic: deduct coins and increment slots only if coins >= 300
    const [updated] = await db.update(users)
      .set({
        coins: sql`${users.coins} - 300`,
        marketExtraSlots: sql`COALESCE(${users.marketExtraSlots}, 0) + 1`,
      })
      .where(and(eq(users.id, userId), gte(users.coins, 300)))
      .returning();
    if (!updated) throw new Error("Not enough coins");
    return updated;
  }

  async getPetEquippedAccessories(petInventoryId: string): Promise<EquippedAccessoryDetail[]> {
    const rows = await db
      .select()
      .from(petEquippedAccessories)
      .leftJoin(userInventory, eq(petEquippedAccessories.accessoryInventoryId, userInventory.id))
      .leftJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
      .where(eq(petEquippedAccessories.petInventoryId, petInventoryId))
      .orderBy(asc(petEquippedAccessories.slot));
    return rows.map(r => ({
      id: r.pet_equipped_accessories.id,
      slot: r.pet_equipped_accessories.slot,
      accessoryInventoryId: r.pet_equipped_accessories.accessoryInventoryId,
      name: r.shop_items?.name || "Unknown",
      imageUrl: r.shop_items?.imageUrl || null,
      atkBoost: r.shop_items?.atkBoost || null,
      defBoost: r.shop_items?.defBoost || null,
      healthBoost: r.shop_items?.healthBoost || null,
      starRarity: r.shop_items?.starRarity || null,
    }));
  }

  async equipAccessory(petInventoryId: string, accessoryInventoryId: string, maxSlots = 3): Promise<EquippedAccessoryDetail> {
    const equipped = await this.getPetEquippedAccessories(petInventoryId);
    if (equipped.length >= maxSlots) throw new Error(`All ${maxSlots} accessory slots are full`);
    const alreadyEquipped = equipped.find(e => e.accessoryInventoryId === accessoryInventoryId);
    if (alreadyEquipped) throw new Error("Accessory already equipped");
    const usedSlots = equipped.map(e => e.slot);
    const allSlots = Array.from({ length: maxSlots }, (_, i) => i);
    const slot = allSlots.find(s => !usedSlots.includes(s)) ?? 0;
    const [record] = await db.insert(petEquippedAccessories).values({ petInventoryId, accessoryInventoryId, slot }).returning();
    const [invRow] = await db.select().from(userInventory).where(eq(userInventory.id, accessoryInventoryId));
    const [shopRow] = invRow ? await db.select().from(shopItems).where(eq(shopItems.id, invRow.shopItemId)) : [null];
    return {
      id: record.id,
      slot: record.slot,
      accessoryInventoryId: record.accessoryInventoryId,
      name: shopRow?.name || "Unknown",
      imageUrl: shopRow?.imageUrl || null,
      atkBoost: shopRow?.atkBoost || null,
      defBoost: shopRow?.defBoost || null,
      healthBoost: shopRow?.healthBoost || null,
      starRarity: shopRow?.starRarity || null,
    };
  }

  async unequipAccessory(petInventoryId: string, accessoryInventoryId: string): Promise<void> {
    await db.delete(petEquippedAccessories).where(
      and(
        eq(petEquippedAccessories.petInventoryId, petInventoryId),
        eq(petEquippedAccessories.accessoryInventoryId, accessoryInventoryId),
      )
    );
  }

  async unequipAllPetAccessories(petInventoryId: string): Promise<void> {
    await db.delete(petEquippedAccessories).where(eq(petEquippedAccessories.petInventoryId, petInventoryId));
  }

  async getFishTemplateParts(fishItemId: string): Promise<FishTemplatePart[]> {
    return db.select().from(fishTemplateParts).where(eq(fishTemplateParts.fishItemId, fishItemId)).orderBy(asc(fishTemplateParts.zIndex));
  }

  async createFishTemplatePart(data: { fishItemId: string; partType: string; imageUrl: string; posX?: number; posY?: number; width?: number; height?: number; zIndex?: number }): Promise<FishTemplatePart> {
    const [part] = await db.insert(fishTemplateParts).values({
      fishItemId: data.fishItemId,
      partType: data.partType,
      imageUrl: data.imageUrl,
      posX: data.posX ?? 100,
      posY: data.posY ?? 100,
      width: data.width ?? 200,
      height: data.height ?? 200,
      zIndex: data.zIndex ?? 1,
    }).returning();
    return part;
  }

  async updateFishTemplatePart(id: string, data: Partial<FishTemplatePart>): Promise<FishTemplatePart> {
    const [part] = await db.update(fishTemplateParts).set(data).where(eq(fishTemplateParts.id, id)).returning();
    return part;
  }

  async deleteFishTemplatePart(id: string): Promise<void> {
    await db.delete(fishTemplateParts).where(eq(fishTemplateParts.id, id));
  }

  async getPondFish(locationId: string): Promise<(PondFish & { item: ShopItem | null })[]> {
    const rows = await db.select().from(pondFish)
      .leftJoin(shopItems, eq(pondFish.shopItemId, shopItems.id))
      .where(eq(pondFish.locationId, locationId))
      .orderBy(asc(pondFish.createdAt));
    return rows.map(r => ({ ...r.pond_fish, item: r.shop_items }));
  }

  async addFishToPond(locationId: string, shopItemId: string): Promise<PondFish> {
    // Spot stocking is synchronized across every fishing spot in the same
    // world: adding a fish to one Bayou spot adds it to every Bayou spot,
    // adding a fish to a Forest spot adds it to every Forest spot, and so on.
    // This way an admin only has to maintain a single fish list per world.
    // We only propagate when the source location is itself a fishing spot —
    // calling this with a non-fishing location falls back to a single-row
    // insert at that location, leaving sibling worlds untouched.
    const [sourceLoc] = await db.select().from(worldLocations).where(eq(worldLocations.id, locationId));
    const targetIds: string[] = (sourceLoc && sourceLoc.type === "fishing")
      ? (await db
          .select({ id: worldLocations.id })
          .from(worldLocations)
          .where(and(eq(worldLocations.worldId, sourceLoc.worldId), eq(worldLocations.type, "fishing")))
        ).map(p => p.id)
      : [locationId];
    // Insert a row for every target. The unique index on
    // (location_id, shop_item_id) plus onConflictDoNothing makes this safe
    // against concurrent admins and avoids duplicate rows.
    for (const lid of targetIds) {
      await db
        .insert(pondFish)
        .values({ locationId: lid, shopItemId })
        .onConflictDoNothing({ target: [pondFish.locationId, pondFish.shopItemId] });
    }
    const [row] = await db
      .select()
      .from(pondFish)
      .where(and(eq(pondFish.locationId, locationId), eq(pondFish.shopItemId, shopItemId)));
    return row;
  }

  async removeFishFromPond(locationId: string, shopItemId: string): Promise<void> {
    // Removal is synchronized across all fishing spots in the world so the
    // spot lists stay in lockstep with the per-world stock. Same defensive
    // type-check as addFishToPond: only propagate when the source is itself
    // a fishing spot, otherwise fall back to a single-row delete.
    const [sourceLoc] = await db.select().from(worldLocations).where(eq(worldLocations.id, locationId));
    if (sourceLoc && sourceLoc.type === "fishing") {
      const peers = await db
        .select({ id: worldLocations.id })
        .from(worldLocations)
        .where(and(eq(worldLocations.worldId, sourceLoc.worldId), eq(worldLocations.type, "fishing")));
      const ids = peers.map(p => p.id);
      if (ids.length > 0) {
        await db.delete(pondFish).where(and(inArray(pondFish.locationId, ids), eq(pondFish.shopItemId, shopItemId)));
        return;
      }
    }
    await db.delete(pondFish).where(and(eq(pondFish.locationId, locationId), eq(pondFish.shopItemId, shopItemId)));
  }

  async getPlayerFishInventory(userId: string): Promise<(PlayerFishInventory & { item: ShopItem | null })[]> {
    await reconcileLegacyFishInventory(db, userId);
    const rows = await db.select().from(playerFishInventory)
      .leftJoin(shopItems, eq(playerFishInventory.shopItemId, shopItems.id))
      .where(eq(playerFishInventory.userId, userId))
      .orderBy(desc(playerFishInventory.caughtAt));
    return rows.map(r => ({ ...r.player_fish_inventory, item: r.shop_items }));
  }

  async addFishToPlayerInventory(userId: string, shopItemId: string): Promise<PlayerFishInventory> {
    const [row] = await db.insert(playerFishInventory).values({ userId, shopItemId }).returning();
    return row;
  }

  async getFishInventoryItemById(id: string, userId: string): Promise<(PlayerFishInventory & { item: ShopItem | null }) | null> {
    const rows = await db.select().from(playerFishInventory)
      .leftJoin(shopItems, eq(playerFishInventory.shopItemId, shopItems.id))
      .where(and(eq(playerFishInventory.id, id), eq(playerFishInventory.userId, userId)));
    if (rows.length === 0) return null;
    return { ...rows[0].player_fish_inventory, item: rows[0].shop_items };
  }

  async createListedFishInventoryEntry(userId: string, shopItemId: string, fishInventoryId: string): Promise<UserInventoryItem> {
    await db.delete(playerFishInventory).where(eq(playerFishInventory.id, fishInventoryId));
    const [item] = await db.insert(userInventory).values({ userId, shopItemId, isListed: true }).returning();
    return item;
  }

  async deleteSingleInventoryItem(id: string): Promise<void> {
    await db.delete(userInventory).where(eq(userInventory.id, id));
  }

  async logFishCatch(userId: string, shopItemId: string): Promise<void> {
    const existing = await db.select({ id: playerFishCatchLog.id })
      .from(playerFishCatchLog)
      .where(and(eq(playerFishCatchLog.userId, userId), eq(playerFishCatchLog.shopItemId, shopItemId)))
      .limit(1);
    if (existing.length === 0) {
      await db.insert(playerFishCatchLog).values({ userId, shopItemId });
    }
  }

  async incrementTotalFishCaught(userId: string): Promise<number> {
    const result = await db.execute(sql`
      UPDATE users SET total_fish_caught = total_fish_caught + 1
      WHERE id = ${userId}
      RETURNING total_fish_caught
    `);
    return (result.rows[0] as any)?.total_fish_caught ?? 0;
  }

  async addFishingPoints(userId: string, worldId: string, points: number): Promise<void> {
    if (!points || points <= 0) return;
    await db.execute(sql`
      INSERT INTO fishing_leaderboard (user_id, world_id, points)
      VALUES (${userId}, ${worldId}, ${points})
      ON CONFLICT (user_id, world_id)
      DO UPDATE SET points = fishing_leaderboard.points + ${points}, updated_at = now()
    `);
  }

  async getFishingLeaderboard(worldId: string, limit = 20): Promise<{ userId: string; username: string; profileImage: string | null; points: number }[]> {
    const result: any = await db.execute(sql`
      SELECT fl.user_id, u.username, u.profile_image, fl.points
      FROM fishing_leaderboard fl
      JOIN users u ON u.id = fl.user_id
      WHERE fl.world_id = ${worldId} AND fl.points > 0
      ORDER BY fl.points DESC, fl.updated_at ASC
      LIMIT ${limit}
    `);
    const rows = (result.rows ?? result) as any[];
    return rows.map((r) => ({
      userId: r.user_id,
      username: r.username,
      profileImage: r.profile_image ?? null,
      points: Number(r.points),
    }));
  }

  async getPlayerFishingRank(userId: string, worldId: string): Promise<{ points: number; rank: number } | null> {
    const result: any = await db.execute(sql`
      SELECT fl.points, (
        SELECT COUNT(*) + 1 FROM fishing_leaderboard f2
        WHERE f2.world_id = ${worldId} AND f2.points > fl.points
      ) AS rank
      FROM fishing_leaderboard fl
      WHERE fl.user_id = ${userId} AND fl.world_id = ${worldId}
    `);
    const rows = (result.rows ?? result) as any[];
    if (!rows || rows.length === 0) return null;
    return { points: Number(rows[0].points), rank: Number(rows[0].rank) };
  }

  async getPlayerCaughtFishLog(userId: string): Promise<{ shopItemId: string; rewardClaimed: boolean }[]> {
    const rows = await db.select({
      shopItemId: playerFishCatchLog.shopItemId,
      rewardClaimed: playerFishCatchLog.rewardClaimed,
    })
      .from(playerFishCatchLog)
      .where(eq(playerFishCatchLog.userId, userId));
    return rows;
  }

  async syncAquariumFish(userId: string, counts: { shopItemId: string; count: number }[]): Promise<void> {
    await db.transaction(async tx => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
      const regularFish = and(eq(playerFishInventory.userId, userId),
        sql`${playerFishInventory.aquariumSlot} NOT LIKE ${HOME_TANK_SLOT_PREFIX + "%"}`);
      await tx.update(playerFishInventory).set({ inAquarium: false }).where(regularFish);
      for (const { shopItemId, count } of counts) {
        if (count <= 0) continue;
        const fish = await tx.select({ id: playerFishInventory.id })
          .from(playerFishInventory).where(and(regularFish, eq(playerFishInventory.shopItemId, shopItemId),
            eq(playerFishInventory.inAquarium, false))).limit(count).for("update");
        if (fish.length) await tx.update(playerFishInventory).set({ inAquarium: true })
          .where(inArray(playerFishInventory.id, fish.map(f => f.id)));
      }
    });
  }

  async addFishToAquarium(userId: string, shopItemId: string, slot = "main"): Promise<string | null> {
    if (slot.startsWith(HOME_TANK_SLOT_PREFIX)) return null;
    return db.transaction(async tx => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
      const [fish] = await tx.select({ id: playerFishInventory.id }).from(playerFishInventory).where(and(
        eq(playerFishInventory.userId, userId), eq(playerFishInventory.shopItemId, shopItemId),
        eq(playerFishInventory.inAquarium, false),
      )).limit(1).for("update");
      if (!fish) return null;
      await tx.update(playerFishInventory).set({ inAquarium: true, aquariumSlot: slot }).where(eq(playerFishInventory.id, fish.id));
      return fish.id;
    });
  }

  async removeFishFromAquarium(userId: string, shopItemId: string, slot = "main"): Promise<boolean> {
    if (slot.startsWith(HOME_TANK_SLOT_PREFIX)) return false;
    return db.transaction(async tx => {
      const [fish] = await tx.select({ id: playerFishInventory.id }).from(playerFishInventory).where(and(
        eq(playerFishInventory.userId, userId), eq(playerFishInventory.shopItemId, shopItemId),
        eq(playerFishInventory.inAquarium, true), eq(playerFishInventory.aquariumSlot, slot),
      )).limit(1).for("update");
      if (!fish) return false;
      await tx.update(playerFishInventory).set({ inAquarium: false, aquariumSlot: "main" }).where(eq(playerFishInventory.id, fish.id));
      return true;
    });
  }

  async getAquariumUnlocks(userId: string): Promise<string[]> {
    const result: any = await db.execute(sql`
      SELECT aquarium_id FROM player_aquarium_unlocks WHERE user_id = ${userId}
    `);
    const rows = (result.rows ?? result) as any[];
    return rows.map((r: any) => r.aquarium_id);
  }

  async unlockAquarium(userId: string, aquariumId: string): Promise<void> {
    await db.execute(sql`
      INSERT INTO player_aquarium_unlocks (user_id, aquarium_id)
      VALUES (${userId}, ${aquariumId})
      ON CONFLICT (user_id, aquarium_id) DO NOTHING
    `);
  }

  async getPlayerFishingEquipment(userId: string): Promise<PlayerFishingEquipment | null> {
    const [row] = await db.select().from(playerFishingEquipment).where(eq(playerFishingEquipment.userId, userId));
    return row ?? null;
  }

  async upsertPlayerFishingEquipment(userId: string, data: { poleInventoryId?: string | null; baitInventoryId?: string | null }): Promise<PlayerFishingEquipment> {
    const [row] = await db.insert(playerFishingEquipment)
      .values({ userId, poleInventoryId: data.poleInventoryId ?? null, baitInventoryId: data.baitInventoryId ?? null })
      .onConflictDoUpdate({
        target: playerFishingEquipment.userId,
        set: { ...data, updatedAt: new Date() },
      })
      .returning();
    return row;
  }

  async getWorldDecorItems(worldId: string): Promise<WorldDecorItem[]> {
    return db.select().from(worldDecorItems).where(eq(worldDecorItems.worldId, worldId)).orderBy(asc(worldDecorItems.createdAt));
  }

  async createWorldDecorItem(data: { worldId: string; name: string; imageUrl: string }): Promise<WorldDecorItem> {
    const [item] = await db.insert(worldDecorItems).values(data).returning();
    return item;
  }

  async updateWorldDecorItem(id: string, data: { name?: string; imageUrl?: string; message?: string | null }): Promise<void> {
    const itemUpdate: Partial<{ name: string; imageUrl: string }> = {};
    if (data.name !== undefined) itemUpdate.name = data.name;
    if (data.imageUrl !== undefined) itemUpdate.imageUrl = data.imageUrl;
    if (Object.keys(itemUpdate).length > 0) {
      await db.update(worldDecorItems).set(itemUpdate).where(eq(worldDecorItems.id, id));
      // Cascade name/imageUrl changes to all placements of this item
      await db.update(worldDecorPlacements).set(itemUpdate).where(eq(worldDecorPlacements.decorItemId, id));
    }
    // Update message on every placement of this item
    if (data.message !== undefined) {
      await db.update(worldDecorPlacements).set({ message: data.message ?? null }).where(eq(worldDecorPlacements.decorItemId, id));
    }
  }

  async deleteWorldDecorItem(id: string): Promise<void> {
    await db.delete(worldDecorPlacements).where(eq(worldDecorPlacements.decorItemId, id));
    await db.delete(worldDecorItems).where(eq(worldDecorItems.id, id));
  }

  async getWorldDecorPlacements(worldId: string): Promise<WorldDecorPlacement[]> {
    return db.select().from(worldDecorPlacements).where(eq(worldDecorPlacements.worldId, worldId)).orderBy(asc(worldDecorPlacements.createdAt));
  }

  async createWorldDecorPlacement(data: { worldId: string; decorItemId: string; name: string; imageUrl: string; posX: number; posY: number; message?: string | null }): Promise<WorldDecorPlacement> {
    const [placement] = await db.insert(worldDecorPlacements).values({ ...data, size: 100 }).returning();
    return placement;
  }

  async updateWorldDecorPlacement(id: string, data: { posX?: number; posY?: number; size?: number; flipped?: boolean; message?: string | null }): Promise<WorldDecorPlacement> {
    const [placement] = await db.update(worldDecorPlacements).set(data).where(eq(worldDecorPlacements.id, id)).returning();
    return placement;
  }

  async deleteWorldDecorPlacement(id: string): Promise<void> {
    await db.delete(worldDecorPlacements).where(eq(worldDecorPlacements.id, id));
  }

  async deleteFishInventoryItems(fishIds: string[]): Promise<void> {
    if (fishIds.length === 0) return;
    await db.delete(playerFishInventory).where(inArray(playerFishInventory.id, fishIds));
  }

  async createPvpBattle(data: { userId: string; opponentName: string; opponentImageUrl?: string | null; opponentLevel: number; opponentSkill?: string | null; result: string; coinsEarned: number; battlePointsDelta?: number }): Promise<any> {
    const [row] = await db.insert(pvpBattles).values({
      userId: data.userId,
      opponentName: data.opponentName,
      opponentImageUrl: data.opponentImageUrl ?? null,
      opponentLevel: data.opponentLevel,
      opponentSkill: data.opponentSkill ?? null,
      result: data.result,
      coinsEarned: data.coinsEarned,
      battlePointsDelta: data.battlePointsDelta ?? 0,
    }).returning();
    return row;
  }

  async countPvpWins(userId: string): Promise<number> {
    const [row] = await db.select({ count: sql<number>`count(*)::int` })
      .from(pvpBattles)
      .where(and(eq(pvpBattles.userId, userId), eq(pvpBattles.result, "win")));
    return row?.count ?? 0;
  }

  async getPvpBattlesByUser(userId: string, limit = 20): Promise<any[]> {
    return db.select().from(pvpBattles)
      .where(eq(pvpBattles.userId, userId))
      .orderBy(sql`${pvpBattles.createdAt} desc`)
      .limit(limit);
  }

  async getPvpLeaderboard(limit = 20): Promise<{ userId: string; username: string; profileImage: string | null; battlePoints: number; wins: number; losses: number }[]> {
    const all = await this.getPvpLeaderboardFull();
    return all.slice(0, limit);
  }

  /**
   * Build the FULL ranked battle-points leaderboard. Used by the PvP page so
   * we can return the top N AND the requesting user's own rank even when
   * they're outside the top N. Also enriches each entry with admin/mod flags
   * so the client can render role badges.
   */
  async getPvpLeaderboardFull(): Promise<{ userId: string; username: string; profileImage: string | null; battlePoints: number; wins: number; losses: number; attackPower: number; isAdmin?: boolean; isModerator?: boolean; isBot?: boolean }[]> {
    // Start FROM users (not pvp_battles) so EVERY eligible account shows
    // up on the leaderboard immediately — including brand-new human players
    // who are still at 0 BP. The previous implementation joined the other
    // way and only listed users who already had at least one pvp_battles
    // row, which is why fresh sign-ups never appeared until they fought
    // their first battle. Admins, moderators, and bots are filtered out
    // (see filter below) so the public board is real-player-only.
    const userRows = await db.select({
      id: users.id,
      username: users.username,
      profileImage: users.profileImage,
      isAdmin: users.isAdmin,
      isModerator: users.isModerator,
      isBot: users.isBot,
    }).from(users);

    // Only regular human players are RANKED on the public leaderboard.
    // Admins and moderators are excluded so true staff accounts don't
    // pollute the ranking — the /api/pvp/leaderboard route still returns
    // their personal BP/wins/losses via getUserPvpStats so the Rank panel
    // can render N/A. Bots are also excluded (the user reverted the
    // earlier "bots seed a starting podium" decision — the leaderboard
    // is for real players' BP/W/L only). Bots still appear in opponent
    // matchmaking, just not on the rankings board.
    const eligible = userRows.filter(u =>
      !u.isAdmin &&
      !u.isModerator &&
      !u.isBot &&
      !LEADERBOARD_EXCLUDED_USERNAMES.has((u.username || "").toLowerCase())
    );
    if (eligible.length === 0) return [];

    const eligibleIds = new Set(eligible.map(u => u.id));

    // Pull every battle row in one shot, then aggregate in memory. Cheaper
    // than doing one query per user and there's no realistic upper bound
    // where this becomes too large in this game's scale.
    const battleRows = await db.select({
      userId: pvpBattles.userId,
      result: pvpBattles.result,
      battlePointsDelta: pvpBattles.battlePointsDelta,
    }).from(pvpBattles);

    const stats: Record<string, { battlePoints: number; wins: number; losses: number }> = {};
    for (const row of battleRows) {
      if (!row.userId || !eligibleIds.has(row.userId)) continue;
      const s = stats[row.userId] ??= { battlePoints: 0, wins: 0, losses: 0 };
      s.battlePoints += row.battlePointsDelta || 0;
      if (row.result === "win") s.wins++;
      else s.losses++;
    }

    // Resolve current eligible team members and their live stats in bulk.
    // The stored power snapshot can become stale after leveling or inventory
    // changes; leaderboard and matchmaking must not trust that snapshot.
    const groupRows = await this.getAllBattleGroupsWithUsers();
    const apByUser: Record<string, number> = {};
    for (const g of groupRows) {
      if (g.userId) apByUser[g.userId] = g.attackPower ?? 0;
    }

    const board = eligible.map(u => {
      const s = stats[u.id] ?? { battlePoints: 0, wins: 0, losses: 0 };
      return {
        userId: u.id,
        username: u.username || "Unknown",
        profileImage: u.profileImage ?? null,
        battlePoints: s.battlePoints,
        wins: s.wins,
        losses: s.losses,
        attackPower: apByUser[u.id] ?? 0,
        isAdmin: u.isAdmin ?? false,
        isModerator: u.isModerator ?? false,
        isBot: u.isBot ?? false,
      };
    });

    // Sort by BP desc; tiebreak by wins desc, then alphabetical username
    // so the order is deterministic instead of jittering with insertion
    // order on every page refresh.
    board.sort((a, b) => {
      if (b.battlePoints !== a.battlePoints) return b.battlePoints - a.battlePoints;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return (a.username || "").localeCompare(b.username || "");
    });
    return board;
  }

  async getUserPvpStats(userId: string): Promise<{ battlePoints: number; wins: number; losses: number }> {
    const rows = await db.select({
      result: pvpBattles.result,
      battlePointsDelta: pvpBattles.battlePointsDelta,
    }).from(pvpBattles).where(eq(pvpBattles.userId, userId));
    let battlePoints = 0, wins = 0, losses = 0;
    for (const r of rows) {
      battlePoints += r.battlePointsDelta || 0;
      if (r.result === "win") wins++;
      else losses++;
    }
    return { battlePoints, wins, losses };
  }

  /** PvP ticket helpers. Tickets are inventory items: shop_items.special_type
   *  = 'pvp_ticket'. Each user_inventory row holds a stack via the `quantity`
   *  column, so a player's "ticket count" is the sum of quantities across
   *  every row they own that points at a pvp_ticket shop item. */
  async getPvpTicketCount(userId: string): Promise<number> {
    const rows = await db.select({ quantity: userInventory.quantity })
      .from(userInventory)
      .leftJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
      .where(and(eq(userInventory.userId, userId), eq(shopItems.specialType, "pvp_ticket")));
    return rows.reduce((sum, r) => sum + (r.quantity ?? 1), 0);
  }

  async purchasePvpTicketBundleAtomic(
    userId: string,
    ticketShopItemId: string,
    cost: number,
    ticketsToAdd: number,
  ): Promise<{ user: User; ticketsRemaining: number } | null> {
    return db.transaction(async (tx) => {
      // 1. Atomic coin deduct, guarded by `coins >= cost` so a stale
      //    balance can never go negative. Same one-shot UPDATE pattern
      //    `atomicDeductCoins` uses, but inlined here so we can roll
      //    the whole purchase back if the inventory credit fails.
      const [updatedUser] = await tx
        .update(users)
        .set({ coins: sql`${users.coins} - ${cost}` })
        .where(and(eq(users.id, userId), gte(users.coins, cost)))
        .returning();
      if (!updatedUser) {
        // Insufficient funds — nothing to roll back yet, just signal.
        return null;
      }

      // 2. Pick exactly ONE existing stack row to increment. We must
      //    target a single row by id (rather than UPDATE ... WHERE
      //    userId=? AND shopItemId=?) because user_inventory has no
      //    unique constraint on (userId, shopItemId) — if duplicate
      //    ticket rows ever exist, an unscoped UPDATE would credit
      //    every duplicate and over-credit the player by a multiplier
      //    of the row count on every subsequent purchase.
      const [existing] = await tx
        .select({ id: userInventory.id })
        .from(userInventory)
        .where(and(
          eq(userInventory.userId, userId),
          eq(userInventory.shopItemId, ticketShopItemId),
        ))
        .limit(1);

      if (existing) {
        // Atomic SQL-side increment on the chosen row. Postgres row
        // locks serialize concurrent UPDATEs on the same id, so two
        // simultaneous buys can't lost-update each other (the second
        // one reads the post-first-increment value).
        await tx
          .update(userInventory)
          .set({ quantity: sql`${userInventory.quantity} + ${ticketsToAdd}` })
          .where(eq(userInventory.id, existing.id));
      } else {
        // 3. No existing row → insert a fresh stack. In the rare race
        //    where two first-time buyers both reach this branch and
        //    each insert their own row, the player's total stays
        //    correct because getPvpTicketCount sums quantity across
        //    every row, AND every future purchase still credits only
        //    one row (per step 2 above).
        await tx
          .insert(userInventory)
          .values({ userId, shopItemId: ticketShopItemId, quantity: ticketsToAdd });
      }

      // 4. Recompute the post-purchase ticket total inside the same
      //    transaction so the response reflects the new reality.
      const ticketRows = await tx
        .select({ quantity: userInventory.quantity })
        .from(userInventory)
        .leftJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
        .where(and(eq(userInventory.userId, userId), eq(shopItems.specialType, "pvp_ticket")));
      const ticketsRemaining = ticketRows.reduce((sum, r) => sum + (r.quantity ?? 1), 0);

      return { user: updatedUser, ticketsRemaining };
    });
  }

  /** Consume one PvP ticket. Decrements the smallest-quantity stack first
   *  (so single-quantity rows drain before larger stacks). Returns true if a
   *  ticket was successfully consumed, false if the user had none.
   *
   *  Wrapped in a transaction with a `quantity > 0` guard on the UPDATE so
   *  two concurrent /api/pvp/start calls can't both spend the same single
   *  ticket. The UPDATE only mutates a row when quantity is still > 0, and
   *  RETURNING tells us whether it actually applied. */
  async consumePvpTicket(userId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const rows = await tx.select({ id: userInventory.id, quantity: userInventory.quantity })
        .from(userInventory)
        .leftJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
        .where(and(eq(userInventory.userId, userId), eq(shopItems.specialType, "pvp_ticket")))
        .orderBy(userInventory.quantity);
      const target = rows.find(r => (r.quantity ?? 1) > 0);
      if (!target) return false;
      // Guarded decrement: only succeeds if quantity is still > 0 at write
      // time. If a parallel request already spent it, RETURNING is empty.
      const updated = await tx.update(userInventory)
        .set({ quantity: sql`${userInventory.quantity} - 1` })
        .where(and(eq(userInventory.id, target.id), sql`${userInventory.quantity} > 0`))
        .returning({ id: userInventory.id, quantity: userInventory.quantity });
      if (updated.length === 0) return false;
      if ((updated[0].quantity ?? 0) <= 0) {
        await tx.delete(userInventory).where(eq(userInventory.id, target.id));
      }
      return true;
    });
  }

  /** Issue a one-time battle token for a user. Caller must have already
   *  spent a ticket. The returned id is opaque to the client and must be
   *  presented back to /api/pvp/result, which deletes it on use. */
  async createPvpBattleToken(userId: string): Promise<string> {
    const [row] = await db.insert(pvpBattleTokens).values({ userId }).returning({ id: pvpBattleTokens.id });
    return row.id;
  }

  /** Atomically spend one PvP ticket AND issue a battle token in a single
   *  transaction. If token creation fails for any reason (e.g. missing
   *  table, db hiccup), the ticket spend is rolled back so the player
   *  never loses a ticket on a battle that didn't start.
   *
   *  Returns:
   *    { ok: false, reason: "no_ticket" } — player had no tickets
   *    { ok: true, token, ticketsRemaining } — ticket spent, token issued
   *
   *  Throws on unexpected DB errors after rolling back the ticket spend,
   *  letting the caller surface a 500 without leaving the player short. */
  async startPvpBattleAtomic(
    userId: string,
  ): Promise<{ ok: false; reason: "no_ticket" } | { ok: true; token: string; ticketsRemaining: number }> {
    return db.transaction(async (tx) => {
      const rows = await tx.select({ id: userInventory.id, quantity: userInventory.quantity })
        .from(userInventory)
        .leftJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
        .where(and(eq(userInventory.userId, userId), eq(shopItems.specialType, "pvp_ticket")))
        .orderBy(userInventory.quantity);
      const target = rows.find(r => (r.quantity ?? 1) > 0);
      if (!target) return { ok: false, reason: "no_ticket" } as const;
      const updated = await tx.update(userInventory)
        .set({ quantity: sql`${userInventory.quantity} - 1` })
        .where(and(eq(userInventory.id, target.id), sql`${userInventory.quantity} > 0`))
        .returning({ id: userInventory.id, quantity: userInventory.quantity });
      if (updated.length === 0) return { ok: false, reason: "no_ticket" } as const;
      if ((updated[0].quantity ?? 0) <= 0) {
        await tx.delete(userInventory).where(eq(userInventory.id, target.id));
      }
      // Issue the token in the SAME transaction. If this throws, the
      // decrement above is rolled back automatically — the player keeps
      // their ticket.
      const [tokRow] = await tx.insert(pvpBattleTokens).values({ userId }).returning({ id: pvpBattleTokens.id });
      // Compute remaining inside the transaction so the response reflects
      // the post-spend reality.
      const remainingRows = await tx.select({ quantity: userInventory.quantity })
        .from(userInventory)
        .leftJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
        .where(and(eq(userInventory.userId, userId), eq(shopItems.specialType, "pvp_ticket")));
      const ticketsRemaining = remainingRows.reduce((sum, r) => sum + (r.quantity ?? 1), 0);
      return { ok: true as const, token: tokRow.id, ticketsRemaining };
    });
  }

  /** Atomically consume a battle token. Returns true only if the token
   *  existed AND belonged to this user — preventing both replay and
   *  cross-user token theft. Uses RETURNING so the delete is single-shot. */
  async consumePvpBattleToken(userId: string, tokenId: string): Promise<boolean> {
    if (!tokenId) return false;
    const deleted = await db.delete(pvpBattleTokens)
      .where(and(eq(pvpBattleTokens.id, tokenId), eq(pvpBattleTokens.userId, userId)))
      .returning({ id: pvpBattleTokens.id });
    return deleted.length > 0;
  }

  async getBattleGroup(userId: string): Promise<any | null> {
    const [row] = await db.select().from(pvpBattleGroups).where(eq(pvpBattleGroups.userId, userId));
    if (!row) return null;
    const ids = row.petInventoryIds ?? [];
    const records = ids.length
      ? await db.select(PET_TEAM_RECORD_COLUMNS)
          .from(userInventory)
          .innerJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
          .where(and(eq(userInventory.userId, userId), inArray(userInventory.id, ids)))
      : [];
    // Read-only reconciliation preserves the stored lineup until the player
    // saves again; removed, listed and otherwise invalid pets cannot fight.
    return { ...row, ...resolvePetTeam(ids, userId, records) };
  }

  async computeBattleGroupPower(userId: string, petInventoryIds: string[]): Promise<number> {
    if (!petInventoryIds.length) return 0;
    const records = await db.select(PET_TEAM_RECORD_COLUMNS)
      .from(userInventory)
      .innerJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
      .where(and(eq(userInventory.userId, userId), inArray(userInventory.id, petInventoryIds)));
    return resolvePetTeam(petInventoryIds, userId, records).attackPower;
  }

  async upsertBattleGroup(userId: string, petInventoryIds: string[]): Promise<any> {
    // Validate at the persistence boundary as well as the HTTP boundary:
    // no other caller may save unowned, unhatched, listed or duplicate pets.
    const ids = parsePetTeamSelection(petInventoryIds);
    return db.transaction(async (tx) => {
      const records = ids.length
        ? await tx.select(PET_TEAM_RECORD_COLUMNS)
            .from(userInventory)
            .innerJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
            .where(and(eq(userInventory.userId, userId), inArray(userInventory.id, ids)))
            .for("update", { of: userInventory })
        : [];
      const snapshot = resolvePetTeam(ids, userId, records);
      if (snapshot.petInventoryIds.length !== ids.length) {
        throw new PetTeamSelectionError(
          "One or more selected pets are unavailable. Choose owned, hatched, unlisted pets.",
          422,
        );
      }
      // Unique userId and one atomic upsert avoid duplicate rows when a first
      // save arrives concurrently from two devices.
      const [row] = await tx.insert(pvpBattleGroups)
        .values({ userId, petInventoryIds: ids, attackPower: snapshot.attackPower })
        .onConflictDoUpdate({
          target: pvpBattleGroups.userId,
          set: { petInventoryIds: ids, attackPower: snapshot.attackPower, updatedAt: new Date() },
        })
        .returning();
      return { ...row, ...snapshot };
    });
  }

  async getAllBattleGroupsWithUsers(): Promise<any[]> {
    // Admin accounts are still excluded from the matchmaking pool — they're
    // staff-only and shouldn't show up as opponents. Moderators and bots ARE
    // included so non-mod players can match moderators (within AP band) and
    // moderators can be matched against bots for testing.
    const groups = await db.select({
      userId: pvpBattleGroups.userId,
      petInventoryIds: pvpBattleGroups.petInventoryIds,
      attackPower: pvpBattleGroups.attackPower,
      updatedAt: pvpBattleGroups.updatedAt,
      username: users.username,
      profileImage: users.profileImage,
      isAdmin: users.isAdmin,
      isModerator: users.isModerator,
      isBot: users.isBot,
    }).from(pvpBattleGroups)
      .innerJoin(users, and(eq(pvpBattleGroups.userId, users.id), eq(users.isAdmin, false)))
      .orderBy(sql`${pvpBattleGroups.updatedAt} desc`);

    // One batched eligibility/stat lookup (chunked to bound SQL parameters),
    // rather than N per-player queries or trusting stale attackPower values.
    const ids = Array.from(new Set(groups.flatMap((group) => group.petInventoryIds ?? [])));
    const records: Array<{
      id: string; userId: string; type: string; isHatched: boolean; isListed: boolean;
      petAtk: number | null; petDef: number | null; petLevel: number | null;
    }> = [];
    for (let start = 0; start < ids.length; start += 500) {
      const chunk = ids.slice(start, start + 500);
      const batch = await db.select(PET_TEAM_RECORD_COLUMNS)
        .from(userInventory)
        .innerJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
        .where(inArray(userInventory.id, chunk));
      records.push(...batch);
    }
    return groups.map((group) => ({
      ...group,
      ...resolvePetTeam(group.petInventoryIds, group.userId, records),
    }));
  }

  // ── World pet positions ────────────────────────────────────────────────────

  async getPetPositions(worldId: string): Promise<{ ownerUserId: string; posX: number; posY: number }[]> {
    return db.select({ ownerUserId: worldPetPositions.ownerUserId, posX: worldPetPositions.posX, posY: worldPetPositions.posY })
      .from(worldPetPositions)
      .where(eq(worldPetPositions.worldId, worldId));
  }

  async getPetPosition(worldId: string, userId: string): Promise<{ posX: number; posY: number } | null> {
    const rows = await db.select({ posX: worldPetPositions.posX, posY: worldPetPositions.posY })
      .from(worldPetPositions)
      .where(and(eq(worldPetPositions.worldId, worldId), eq(worldPetPositions.ownerUserId, userId)))
      .limit(1);
    return rows[0] ?? null;
  }

  async getWorldActivePetForUser(worldId: string, userId: string): Promise<any | null> {
    // Confirm the user exists and isn't banned. If they are banned (or
    // gone) we don't put them on the world map at all.
    const [u] = await db
      .select({ id: users.id, username: users.username, profileImage: users.profileImage, activePetId: users.activePetId })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.isBanned, false)))
      .limit(1);
    if (!u) return null;

    const baseSelect = {
      userId:          users.id,
      username:        users.username,
      profileImage:    users.profileImage,
      inventoryId:     userInventory.id,
      shopItemId:      shopItems.id,
      name:            shopItems.name,
      petNickname:     userInventory.petNickname,
      imageUrl:        shopItems.imageUrl,
      hatchedImageUrl: petHatchedImageSql(userInventory.isHatched, userInventory.isEvolved, shopItems.evolutionImageUrl, shopItems.hatchedImageUrl),
      petLevel:        userInventory.petLevel,
      petHealth:       userInventory.petHealth,
      petAtk:          userInventory.petAtk,
      petDef:          userInventory.petDef,
      rarity:          shopItems.rarity,
      petTemplateId:   shopItems.petTemplateId,
      facingDirection: shopItems.facingDirection,
    };

    // Preferred: the pet the user explicitly chose as their active pet,
    // and only when that pet is hatched.
    if (u.activePetId) {
      const rows = await db
        .select(baseSelect)
        .from(users)
        .innerJoin(
          userInventory,
          and(
            eq(userInventory.userId, users.id),
            sql`${userInventory.id} = ${users.activePetId}`,
            eq(userInventory.isHatched, true),
          ),
        )
        .innerJoin(shopItems, and(
          eq(shopItems.id, userInventory.shopItemId),
          eq(shopItems.type, "pet"),
        ))
        .where(eq(users.id, userId))
        .limit(1);
      if (rows[0]) return rows[0];
    }

    // Fallback: the user owns one or more hatched pets but hasn't picked
    // one as their "active" pet (or their saved active pet was deleted /
    // is no longer hatched). Without this fallback the user simply
    // doesn't appear on Keeper's Central — no sprite and no joystick —
    // which reads as "the page is broken" rather than "you need to set
    // an active pet". Pick the most recent hatched pet so they always
    // have a working roaming sprite the moment they enter the world.
    const fallback = await db
      .select(baseSelect)
      .from(users)
      .innerJoin(
        userInventory,
        and(
          eq(userInventory.userId, users.id),
          eq(userInventory.isHatched, true),
        ),
      )
      .innerJoin(shopItems, and(
        eq(shopItems.id, userInventory.shopItemId),
        eq(shopItems.type, "pet"),
      ))
      .where(eq(users.id, userId))
      .orderBy(sql`${userInventory.acquiredAt} DESC NULLS LAST`)
      .limit(1);
    return fallback[0] ?? null;
  }

  async getWorldActivePets(worldId: string): Promise<any[]> {
    const rows = await db
      .select({
        userId:          users.id,
        username:        users.username,
        profileImage:    users.profileImage,
        inventoryId:     userInventory.id,
        shopItemId:      shopItems.id,
        name:            shopItems.name,
        petNickname:     userInventory.petNickname,
        imageUrl:        shopItems.imageUrl,
        hatchedImageUrl: petHatchedImageSql(userInventory.isHatched, userInventory.isEvolved, shopItems.evolutionImageUrl, shopItems.hatchedImageUrl),
        petLevel:        userInventory.petLevel,
        petHealth:       userInventory.petHealth,
        petAtk:          userInventory.petAtk,
        petDef:          userInventory.petDef,
        rarity:          shopItems.rarity,
        petTemplateId:   shopItems.petTemplateId,
        facingDirection: shopItems.facingDirection,
        posX:            worldPetPositions.posX,
        posY:            worldPetPositions.posY,
      })
      .from(users)
      .innerJoin(
        userInventory,
        and(
          eq(userInventory.userId, users.id),
          sql`${userInventory.id} = ${users.activePetId}`,
          eq(userInventory.isHatched, true),
        ),
      )
      .innerJoin(shopItems, and(
        eq(shopItems.id, userInventory.shopItemId),
        eq(shopItems.type, "pet"),
      ))
      .leftJoin(worldPetPositions, and(
        eq(worldPetPositions.ownerUserId, users.id),
        eq(worldPetPositions.worldId, worldId),
      ))
      .where(and(
        eq(users.isBanned, false),
        eq(users.isAdmin, false),
        sql`${users.activePetId} IS NOT NULL`,
      ));
    return rows;
  }

  async upsertPetPosition(worldId: string, ownerUserId: string, posX: number, posY: number): Promise<void> {
    await db.insert(worldPetPositions)
      .values({ worldId, ownerUserId, posX, posY })
      .onConflictDoUpdate({
        target: [worldPetPositions.worldId, worldPetPositions.ownerUserId],
        set: { posX, posY, updatedAt: new Date() },
      });
  }

  // ── Pet house positions ────────────────────────────────────────────────────

  async getPetHousePositions(userId: string): Promise<{ inventoryId: string; posLeft: string; posTop: string; location: string; scalePct: number; flipped: boolean }[]> {
    return db.select({ inventoryId: petHousePositions.inventoryId, posLeft: petHousePositions.posLeft, posTop: petHousePositions.posTop, location: petHousePositions.location, scalePct: petHousePositions.scalePct, flipped: petHousePositions.flipped })
      .from(petHousePositions)
      .where(eq(petHousePositions.userId, userId))
      .orderBy(asc(petHousePositions.updatedAt), asc(petHousePositions.id));
  }

  async upsertPetHousePosition(userId: string, inventoryId: string, posLeft: string, posTop: string, location: string = "outside", scalePct: number = 100, flipped: boolean = false): Promise<void> {
    await db.insert(petHousePositions)
      .values({ userId, inventoryId, posLeft, posTop, location, scalePct, flipped })
      .onConflictDoUpdate({
        target: [petHousePositions.userId, petHousePositions.inventoryId],
        set: { posLeft, posTop, location, scalePct, flipped, updatedAt: new Date() },
      });
  }

  async deletePetHousePosition(userId: string, inventoryId: string): Promise<void> {
    await db.delete(petHousePositions)
      .where(and(eq(petHousePositions.userId, userId), eq(petHousePositions.inventoryId, inventoryId)));
  }

  async deleteAllPetHousePositions(userId: string): Promise<void> {
    await db.delete(petHousePositions)
      .where(eq(petHousePositions.userId, userId));
  }

  async getClaimedPetHouseVisitRewardPetIds(visitorId: string, petInventoryIds: string[], claimDay: string): Promise<string[]> {
    if (petInventoryIds.length === 0) return [];
    const rows = await db
      .select({ petInventoryId: petHouseVisitRewards.petInventoryId })
      .from(petHouseVisitRewards)
      .where(and(
        eq(petHouseVisitRewards.visitorId, visitorId),
        eq(petHouseVisitRewards.claimDay, claimDay),
        inArray(petHouseVisitRewards.petInventoryId, petInventoryIds),
      ));
    return rows.map(row => row.petInventoryId);
  }

  async claimPetHouseVisitReward(
    visitorId: string,
    ownerId: string,
    petInventoryId: string,
    claimDay: string,
    amount: number,
  ): Promise<{ rewarded: boolean; coins: number } | null> {
    return db.transaction(async tx => {
      const [placedPet] = await tx
        .select({ id: userInventory.id })
        .from(userInventory)
        .innerJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
        .innerJoin(
          petHousePositions,
          and(
            eq(petHousePositions.inventoryId, userInventory.id),
            eq(petHousePositions.userId, ownerId),
          ),
        )
        .where(and(
          eq(userInventory.id, petInventoryId),
          eq(userInventory.userId, ownerId),
          eq(userInventory.isHatched, true),
          eq(shopItems.type, "pet"),
        ))
        .limit(1);

      if (!placedPet) return null;

      const inserted = await tx
        .insert(petHouseVisitRewards)
        .values({ visitorId, ownerId, petInventoryId, claimDay })
        .onConflictDoNothing()
        .returning({ id: petHouseVisitRewards.id });

      if (inserted.length === 0) {
        const [current] = await tx.select({ coins: users.coins }).from(users).where(eq(users.id, visitorId)).limit(1);
        if (!current) throw new Error("Visitor not found");
        return { rewarded: false, coins: current.coins };
      }

      const [updated] = await tx
        .update(users)
        .set({
          coins: sql`${users.coins} + ${amount}`,
          totalCoinsEarned: sql`${users.totalCoinsEarned} + ${amount}`,
        })
        .where(eq(users.id, visitorId))
        .returning({ coins: users.coins });

      if (!updated) throw new Error("Visitor not found");
      return { rewarded: true, coins: updated.coins };
    });
  }

  // ── Friendships ────────────────────────────────────────────────────────────

  async sendFriendRequest(requesterId: string, receiverId: string): Promise<Friendship> {
    const existing = await db.select().from(friendships).where(
      or(
        and(eq(friendships.requesterId, requesterId), eq(friendships.receiverId, receiverId)),
        and(eq(friendships.requesterId, receiverId), eq(friendships.receiverId, requesterId)),
      )
    );
    if (existing.length > 0) return existing[0];
    const [row] = await db.insert(friendships).values({ requesterId, receiverId, status: "pending" }).returning();
    return row;
  }

  async getPendingFriendRequests(userId: string): Promise<any[]> {
    return db.select({
      id: friendships.id,
      requesterId: friendships.requesterId,
      createdAt: friendships.createdAt,
      username: users.username,
      profileImage: users.profileImage,
    }).from(friendships)
      .leftJoin(users, eq(friendships.requesterId, users.id))
      .where(and(eq(friendships.receiverId, userId), eq(friendships.status, "pending")));
  }

  async getPendingFriendRequestCount(userId: string): Promise<number> {
    const rows = await db.select({ id: friendships.id }).from(friendships)
      .where(and(eq(friendships.receiverId, userId), eq(friendships.status, "pending")));
    return rows.length;
  }

  async acceptFriendRequest(friendshipId: string, userId: string): Promise<Friendship | null> {
    const [row] = await db.update(friendships)
      .set({ status: "accepted" })
      .where(and(eq(friendships.id, friendshipId), eq(friendships.receiverId, userId)))
      .returning();
    return row ?? null;
  }

  async removeFriendOrRequest(userId: string, otherId: string): Promise<void> {
    await db.delete(friendships).where(
      or(
        and(eq(friendships.requesterId, userId), eq(friendships.receiverId, otherId)),
        and(eq(friendships.requesterId, otherId), eq(friendships.receiverId, userId)),
      )
    );
  }

  async getFriends(userId: string): Promise<any[]> {
    const asFriendRows = await db.select({
      id: friendships.id,
      friendId: friendships.receiverId,
      username: users.username,
      profileImage: users.profileImage,
      isAdmin: users.isAdmin,
      isModerator: users.isModerator,
    }).from(friendships)
      .leftJoin(users, eq(friendships.receiverId, users.id))
      .where(and(eq(friendships.requesterId, userId), eq(friendships.status, "accepted")));

    const asReceiverRows = await db.select({
      id: friendships.id,
      friendId: friendships.requesterId,
      username: users.username,
      profileImage: users.profileImage,
      isAdmin: users.isAdmin,
      isModerator: users.isModerator,
    }).from(friendships)
      .leftJoin(users, eq(friendships.requesterId, users.id))
      .where(and(eq(friendships.receiverId, userId), eq(friendships.status, "accepted")));

    return [...asFriendRows, ...asReceiverRows];
  }

  async getFriendshipStatus(userId: string, otherId: string): Promise<Friendship | null> {
    const [row] = await db.select().from(friendships).where(
      or(
        and(eq(friendships.requesterId, userId), eq(friendships.receiverId, otherId)),
        and(eq(friendships.requesterId, otherId), eq(friendships.receiverId, userId)),
      )
    );
    return row ?? null;
  }

  async getOutgoingPendingRequestCount(userId: string): Promise<number> {
    const rows = await db.select({ id: friendships.id }).from(friendships)
      .where(and(eq(friendships.requesterId, userId), eq(friendships.status, "pending")));
    return rows.length;
  }

  async createNotification(userId: string, type: string, message: string): Promise<void> {
    await db.insert(notifications).values({ userId, type, message });
  }

  async getUnreadNotifications(userId: string): Promise<Notification[]> {
    return db.select().from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)))
      .orderBy(desc(notifications.createdAt));
  }

  async markNotificationsRead(userId: string): Promise<void> {
    await db.update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));
  }

  async getAllEnemies(): Promise<(Enemy & { originalImageUrl?: string | null; combatStyle?: EnemyCombatStyle; drops?: EnemyCatalogDrop[]; naturalFacing?: EnemyFacing })[]> {
    const rows = await db.select({ ...getTableColumns(enemies), originalImageUrl: enemies.imageUrl,
      imageUrl: effectiveEnemyArtworkSql(enemies.id, enemies.imageUrl),
      combatStyleRaw: sql<string | null>`(SELECT value FROM game_settings WHERE key = ${ENEMY_COMBAT_STYLE_PREFIX} || ${enemies.id})`,
      dropsRaw: sql<string | null>`(SELECT value FROM game_settings WHERE key = ${ENEMY_DROP_PREFIX} || ${enemies.id})`,
      facingRaw: sql<string | null>`(SELECT value FROM game_settings WHERE key = ${ENEMY_FACING_PREFIX} || ${enemies.id})`,
    }).from(enemies).orderBy(asc(enemies.createdAt));
    return rows.map(({originalImageUrl,combatStyleRaw,dropsRaw,facingRaw,...enemy})=>{
      const combatStyle = readEnemyCombatStyle(combatStyleRaw);
      return {...enemy,...(enemy.imageUrl===originalImageUrl?{}:{originalImageUrl}),...(combatStyle?{combatStyle}:{}), drops: readEnemyCatalogDrops(dropsRaw), naturalFacing: readEnemyFacing(facingRaw)};
    });
  }

  async getEnemy(id: string): Promise<Enemy | undefined> {
    const [enemy] = await db.select().from(enemies).where(eq(enemies.id,id));
    return enemy;
  }

  async getEnemyDropItems(id:string) {
    if(!await this.getEnemy(id))return null;
    const [saved]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,enemyDropKey(id)));
    const drops=readEnemyCatalogDrops(saved?.value);
    return (await readLiveCatalogItems(db,drops.map(drop=>drop.itemId),"drop"))
      .filter(item=>drops.some(drop=>drop.itemId===item.id&&drop.source===item.source))
      .map(({id,source,name})=>({id,source,name}));
  }

  async getEnemyPart(enemyId: string, partId: string): Promise<EnemyPart | undefined> {
    const [part] = await db.select().from(enemyParts).where(and(eq(enemyParts.enemyId,enemyId),eq(enemyParts.id,partId)));
    return part;
  }

  private async saveEnemyCatalogDrops(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], id: string, drops: EnemyCatalogDrop[]) {
    const catalog = await readLiveCatalogItems(tx, drops.map(drop => drop.itemId), "drop");
    if (drops.some(drop => !catalog.some(item => item.id === drop.itemId && item.source === drop.source)))
      throw Object.assign(new Error("A selected drop item is no longer available"), {code: "INVALID_ENEMY_DROPS"});
    const key = enemyDropKey(id), value = JSON.stringify(drops);
    await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
  }

  async createEnemy(data: InsertEnemy, combatStyle?: EnemyCombatStyle, drops?: EnemyCatalogDrop[], naturalFacing?: EnemyFacing): Promise<Enemy & { combatStyle?: EnemyCombatStyle; drops?: EnemyCatalogDrop[]; naturalFacing?: EnemyFacing }> {
    return db.transaction(async tx => {
      const [enemy] = await tx.insert(enemies).values(data).returning();
      if (combatStyle) await tx.insert(gameSettings).values({ key: enemyCombatStyleKey(enemy.id), value: JSON.stringify(combatStyle) });
      if (drops !== undefined) await this.saveEnemyCatalogDrops(tx, enemy.id, drops);
      if (naturalFacing!==undefined) {
        const key=enemyFacingKey(enemy.id),value=naturalFacing;
        await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
      }
      return {...enemy,...(combatStyle?{combatStyle}:{}), ...(drops !== undefined ? { drops } : {}), naturalFacing};
    });
  }

  async updateEnemy(id: string, data: Partial<InsertEnemy>, combatStyle?: EnemyCombatStyle, drops?: EnemyCatalogDrop[], naturalFacing?: EnemyFacing): Promise<(Enemy & { combatStyle?: EnemyCombatStyle; drops?: EnemyCatalogDrop[]; naturalFacing?: EnemyFacing }) | undefined> {
    return db.transaction(async tx => {
      const [enemy] = Object.keys(data).length
        ? await tx.update(enemies).set(data).where(eq(enemies.id, id)).returning()
        : await tx.select().from(enemies).where(eq(enemies.id,id)).for("update");
      if (!enemy) return undefined;
      if (combatStyle) {
        const value=JSON.stringify(combatStyle);
        await tx.insert(gameSettings).values({key:enemyCombatStyleKey(id),value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
      } else {
        const [saved]=await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,enemyCombatStyleKey(id)));
        combatStyle=readEnemyCombatStyle(saved?.value);
      }
      if (drops !== undefined) await this.saveEnemyCatalogDrops(tx, enemy.id, drops);
      if (naturalFacing!==undefined) {
        const key=enemyFacingKey(enemy.id),value=naturalFacing;
        await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
      } else {
        const [saved]=await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,enemyFacingKey(enemy.id)));
        naturalFacing=readEnemyFacing(saved?.value);
      }
      return {...enemy,...(combatStyle?{combatStyle}:{}), ...(drops !== undefined ? { drops } : {}), naturalFacing};
    });
  }

  async deleteEnemy(id: string): Promise<void> {
    await db.delete(enemyParts).where(eq(enemyParts.enemyId, id));
    await db.delete(keepersCentralEnemies).where(eq(keepersCentralEnemies.enemyId, id));
    await db.delete(enemyDrops).where(eq(enemyDrops.enemyId, id));
    await db.delete(enemies).where(eq(enemies.id, id));
    await db.delete(gameSettings).where(inArray(gameSettings.key, [enemyCombatStyleKey(id), enemyDropKey(id), enemyFacingKey(id)]));
  }

  async getEnemyParts(enemyId: string): Promise<EnemyPart[]> {
    return db.select().from(enemyParts).where(eq(enemyParts.enemyId, enemyId)).orderBy(asc(enemyParts.zIndex));
  }

  async createEnemyPart(data: { enemyId: string; partType: string; imageUrl: string; posX?: number; posY?: number; width?: number; height?: number; zIndex?: number }): Promise<EnemyPart> {
    const [part] = await db.insert(enemyParts).values({
      enemyId: data.enemyId,
      partType: data.partType,
      imageUrl: data.imageUrl,
      posX: data.posX ?? 100,
      posY: data.posY ?? 100,
      width: data.width ?? 200,
      height: data.height ?? 200,
      zIndex: data.zIndex ?? 1,
    }).returning();
    return part;
  }

  async updateEnemyPart(id: string, data: Partial<EnemyPart>): Promise<EnemyPart> {
    const [part] = await db.update(enemyParts).set(data).where(eq(enemyParts.id, id)).returning();
    return part;
  }

  async deleteEnemyPart(id: string): Promise<void> {
    await db.delete(enemyParts).where(eq(enemyParts.id, id));
  }

  // ── House Bundles ─────────────────────────────────────────────────────────────
  async getHouseBundles(): Promise<HouseBundle[]> {
    return db.select().from(houseBundles).orderBy(asc(houseBundles.createdAt));
  }

  async getHouseBundle(id: string): Promise<HouseBundle | undefined> {
    const [b] = await db.select().from(houseBundles).where(eq(houseBundles.id, id));
    return b;
  }

  async createHouseBundle(data: { name: string; shopImageUrl?: string; bgImageUrl?: string; price: number; maxOutdoorPets?: number; maxOutdoorDecor?: number }): Promise<HouseBundle> {
    const [b] = await db.insert(houseBundles).values(data).returning();
    return b;
  }

  async updateHouseBundle(id: string, data: Partial<HouseBundle>): Promise<HouseBundle> {
    const [b] = await db.update(houseBundles).set(data).where(eq(houseBundles.id, id)).returning();
    return b;
  }

  async deleteHouseBundle(id: string): Promise<void> {
    await db.delete(houseBundleBuildings).where(eq(houseBundleBuildings.bundleId, id));
    await db.delete(userHouseBundles).where(eq(userHouseBundles.bundleId, id));
    await db.delete(locationHouseBundles).where(eq(locationHouseBundles.bundleId, id));
    await db.delete(houseBundles).where(eq(houseBundles.id, id));
    await db.delete(gameSettings).where(eq(gameSettings.key, homeTerrainSettingKey(id)));
  }

  async getHouseBundleBuildings(bundleId: string): Promise<HouseBundleBuilding[]> {
    return db.select().from(houseBundleBuildings).where(eq(houseBundleBuildings.bundleId, bundleId)).orderBy(asc(houseBundleBuildings.createdAt));
  }

  async getHouseBundleBuilding(id: string): Promise<HouseBundleBuilding | null> {
    const [b] = await db.select().from(houseBundleBuildings).where(eq(houseBundleBuildings.id, id));
    return b ?? null;
  }

  async createHouseBundleBuilding(data: { bundleId: string; name: string; imageUrl: string; posX?: number; posY?: number; width?: number; flippedX?: boolean; interiorImageUrl?: string | null; interiorEffects?: HouseBundleBuilding["interiorEffects"]; interiorDarkness?: number; buildingType?: string; size?: string }): Promise<HouseBundleBuilding> {
    const [b] = await db.insert(houseBundleBuildings).values({
      bundleId: data.bundleId,
      name: data.name,
      imageUrl: data.imageUrl,
      posX: data.posX ?? 50,
      posY: data.posY ?? 50,
      ...(data.width !== undefined ? { width: data.width } : {}),
      ...(data.flippedX !== undefined ? { flippedX: data.flippedX } : {}),
      ...(data.interiorImageUrl !== undefined ? { interiorImageUrl: data.interiorImageUrl } : {}),
      ...(data.interiorEffects !== undefined ? { interiorEffects: data.interiorEffects } : {}),
      ...(data.interiorDarkness !== undefined ? { interiorDarkness: data.interiorDarkness } : {}),
      ...(data.buildingType !== undefined ? { buildingType: data.buildingType } : {}),
      ...(data.size !== undefined ? { size: data.size } : {}),
    }).returning();
    return b;
  }

  async updateHouseBundleBuilding(id: string, data: Partial<HouseBundleBuilding>): Promise<HouseBundleBuilding> {
    const [b] = await db.update(houseBundleBuildings).set(data).where(eq(houseBundleBuildings.id, id)).returning();
    return b;
  }

  async deleteHouseBundleBuilding(id: string): Promise<void> {
    await db.delete(houseBundleBuildings).where(eq(houseBundleBuildings.id, id));
  }

  // ── Home Decor Items ──────────────────────────────────────────────────────────
  private async withHomeDecorSurfaces<T>(rows: T[], getId: (row: T) => string | null) {
    const keys = [...new Set(rows.map(getId).filter((id): id is string => !!id).map(homeDecorSurfaceKey))];
    const settings = keys.length ? await db.select().from(gameSettings).where(inArray(gameSettings.key, keys)) : [];
    const values = new Map(settings.map(row => [row.key, row.value]));
    return rows.map(row => ({ ...row, decorSurface: readHomeDecorSurface(values.get(homeDecorSurfaceKey(getId(row) ?? ""))) }));
  }

  async getHomeDecorItems() {
    const rows = await withDecorSwimScenes(db, "home", await db.select().from(homeDecorItems).orderBy(asc(homeDecorItems.createdAt)), item => item.id);
    return this.withHomeDecorSurfaces(await withHomeDecorHabitat(db, rows, item => item.id), item => item.id);
  }

  // Only confirmed imports become real catalogue items. The world asset ID
  // provides a stable, idempotent identity without copying or changing world art.
  async getHomeDecorWorldAssets() {
    const currentAssets = await db.select().from(worldSceneAssets).where(eq(worldSceneAssets.kind, "decor")).orderBy(asc(worldSceneAssets.createdAt), asc(worldSceneAssets.id));
    const legacyAssets = await db.select().from(worldDecorItems).orderBy(asc(worldDecorItems.createdAt), asc(worldDecorItems.id));
    const assets = [...currentAssets, ...legacyAssets];
    const home = await db.select({id: homeDecorItems.id, imageUrl: homeDecorItems.imageUrl}).from(homeDecorItems);
    const knownIds = new Set(home.map(row => row.id));
    const knownImages = new Set(home.map(row => row.imageUrl));
    const placements = await db.select({assetId: worldScenePlacements.assetId, decorSurface: worldScenePlacements.decorSurface, decorEffects: worldScenePlacements.decorEffects, size: worldScenePlacements.size}).from(worldScenePlacements).where(eq(worldScenePlacements.kind, "decor")).orderBy(desc(worldScenePlacements.createdAt), asc(worldScenePlacements.id));
    const byAsset = new Map<string, typeof placements[number]>();
    for (const placement of placements) {
      if (!placement.assetId) continue;
      const previous = byAsset.get(placement.assetId);
      if (!previous || (!previous.decorEffects?.some(effect => effect.type === "lamp_light") &&
        placement.decorEffects?.some(effect => effect.type === "lamp_light"))) byAsset.set(placement.assetId, placement);
    }
    return assets.filter(asset => {
      if (knownIds.has(asset.id) || knownImages.has(asset.imageUrl)) return false;
      knownImages.add(asset.imageUrl);
      return true;
    }).map(asset => {
      const placement = byAsset.get(asset.id);
      const lamp = placement?.decorEffects?.find(effect => effect.type === "lamp_light");
      return {
        id: asset.id, name: asset.name, imageUrl: asset.imageUrl, price: null,
        createdAt: asset.createdAt, worldId: asset.worldId,
        homeSceneSize: Math.max(60, Math.min(500, placement?.size ?? 250)),
        homeEffect: lamp ? "lamp_light" as const : null,
        homeEffectX: lamp?.x ?? 0.5, homeEffectY: lamp?.y ?? 0.5,
        homeEffectSize: Math.max(10, Math.round(lamp?.size ?? 40)),
        decorSurface: readHomeDecorSurface(placement?.decorSurface),
      };
    });
  }

  async importHomeDecorWorldAsset(id: string, data: Partial<HomeDecorItem> & { name: string; price: number }, rawSwimAreas?: unknown, decorSurface?: WorldDecorSurface, habitat?: Partial<HomeDecorHabitat>) {
    const areas = await prepareDecorSwimAreas(db, rawSwimAreas);
    return db.transaction(async tx => {
      const [currentAsset] = await tx.select().from(worldSceneAssets).where(and(eq(worldSceneAssets.id, id), eq(worldSceneAssets.kind, "decor"))).for("update");
      const asset = currentAsset ?? (await tx.select().from(worldDecorItems).where(eq(worldDecorItems.id, id)).for("update"))[0];
      if (!asset) return null;
      const [existing] = await tx.select().from(homeDecorItems).where(or(eq(homeDecorItems.id, id), eq(homeDecorItems.imageUrl, asset.imageUrl)));
      if (existing) return null;
      const [item] = await tx.insert(homeDecorItems).values({ ...data, id: asset.id, imageUrl: asset.imageUrl }).onConflictDoNothing().returning();
      if (!item) return null;
      if (areas?.length) await saveDecorSwimAreas(tx, "home", item.id, areas);
      if (decorSurface) await tx.insert(gameSettings).values({key: homeDecorSurfaceKey(item.id), value: decorSurface}).onConflictDoUpdate({target: gameSettings.key, set: {value: decorSurface}});
      const homeHabitat = await saveHomeDecorHabitat(tx, item.id, habitat);
      return {...item, decorSurface: readHomeDecorSurface(decorSurface), homeHabitat};
    });
  }

  async createHomeDecorItem(data: { name: string; imageUrl?: string; price: number }, rawSwimAreas?: unknown, habitat?: Partial<HomeDecorHabitat>): Promise<HomeDecorItem> {
    const areas = await prepareDecorSwimAreas(db, rawSwimAreas);
    const createDecor = async (tx: Pick<typeof db, "insert" | "select" | "delete">) => {
      const [d] = await tx.insert(homeDecorItems).values(data).returning();
      if (areas?.length) await saveDecorSwimAreas(tx, "home", d.id, areas);
      if (habitat) await saveHomeDecorHabitat(tx, d.id, habitat);
      return d;
    };
    return areas?.length || habitat ? db.transaction(createDecor) : createDecor(db);
  }

  async updateHomeDecorItem(id: string, data: Partial<HomeDecorItem>, rawSwimAreas?: unknown, decorSurface?: WorldDecorSurface, habitat?: Partial<HomeDecorHabitat>) {
    const areas = await prepareDecorSwimAreas(db, rawSwimAreas);
    const updateDecor = async (tx: Pick<typeof db, "update" | "select" | "insert" | "delete">) => {
      const [d] = Object.keys(data).length ? await tx.update(homeDecorItems).set(data).where(eq(homeDecorItems.id, id)).returning()
        : await tx.select().from(homeDecorItems).where(eq(homeDecorItems.id, id)).for("update");
      if (!d) return d;
      await saveDecorSwimAreas(tx, "home", d.id, areas);
      if (areas?.length === 0) {
        const placements = await tx.select({ id: placedHomeDecor.id }).from(placedHomeDecor).where(eq(placedHomeDecor.decorItemId, id));
        await returnHomeTankFish(tx, placements.map(p => p.id));
      }
      const homeHabitat = await saveHomeDecorHabitat(tx, id, habitat);
      if (decorSurface) await tx.insert(gameSettings).values({key: homeDecorSurfaceKey(d.id), value: decorSurface}).onConflictDoUpdate({target: gameSettings.key, set: {value: decorSurface}});
      const [setting] = await tx.select().from(gameSettings).where(eq(gameSettings.key, homeDecorSurfaceKey(id)));
      return {...d, decorSurface: readHomeDecorSurface(setting?.value), homeHabitat};
    };
    return db.transaction(updateDecor);
  }

  async deleteHomeDecorItem(id: string): Promise<void> {
    await db.transaction(async tx => {
      await tx.delete(locationHomeDecor).where(eq(locationHomeDecor.decorId, id));
      await tx.delete(homeDecorItems).where(eq(homeDecorItems.id, id));
      await saveDecorSwimAreas(tx, "home", id, []);
      const placements = await tx.select({ id: placedHomeDecor.id }).from(placedHomeDecor).where(eq(placedHomeDecor.decorItemId, id));
      await returnHomeTankFish(tx, placements.map(p => p.id));
      await tx.delete(gameSettings).where(inArray(gameSettings.key, [homeDecorSurfaceKey(id), homeDecorHabitatKey(id)]));
    });
  }

  // ── User House Bundle Ownership ───────────────────────────────────────────────
  async getUserHouseBundles(userId: string): Promise<(UserHouseBundle & { bundle: HouseBundle })[]> {
    const rows = await db
      .select()
      .from(userHouseBundles)
      .innerJoin(houseBundles, eq(userHouseBundles.bundleId, houseBundles.id))
      .where(eq(userHouseBundles.userId, userId))
      .orderBy(asc(userHouseBundles.purchasedAt));
    return rows.map((r) => ({ ...r.user_house_bundles, bundle: r.house_bundles }));
  }

  async hasUserHouseBundle(userId: string, bundleId: string): Promise<boolean> {
    const [row] = await db
      .select()
      .from(userHouseBundles)
      .where(and(eq(userHouseBundles.userId, userId), eq(userHouseBundles.bundleId, bundleId)));
    return !!row;
  }

  async grantUserHouseBundle(userId: string, bundleId: string): Promise<UserHouseBundle> {
    return db.transaction(async (tx) => {
      const [row] = await tx.insert(userHouseBundles).values({ userId, bundleId }).returning();
      await grantHouseBundleIncludedItemsInTransaction(tx, userId, bundleId);
      return row;
    });
  }

  async setActiveHouseBundle(userId: string, bundleId: string | null): Promise<void> {
    await db.update(users).set({ activeHouseBundleId: bundleId } as any).where(eq(users.id, userId));
  }

  async getActiveBundleWithBuildings(userId: string): Promise<ActiveHouseBundleWithLighting | null> {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user?.activeHouseBundleId) return null;
    const [bundle] = await db.select().from(houseBundles).where(eq(houseBundles.id, user.activeHouseBundleId));
    if (!bundle) return null;
    const [buildings, ownership] = await Promise.all([
      db.select().from(houseBundleBuildings).where(eq(houseBundleBuildings.bundleId, bundle.id)).orderBy(asc(houseBundleBuildings.createdAt)),
      db.select().from(userHouseBundles)
        .where(and(eq(userHouseBundles.userId, userId), eq(userHouseBundles.bundleId, bundle.id)))
        .limit(1),
    ]);
    const owned = ownership[0];
    const outdoorMode: HomeOutdoorLightingMode =
      owned?.outdoorLightingMode === "day" || owned?.outdoorLightingMode === "night"
        ? owned.outdoorLightingMode
        : "auto";
    return {
      ...bundle,
      buildings,
      playerLighting: {
        outdoorMode,
        offInteriorEffectIds: normalizeOffInteriorEffectIds(owned?.offInteriorEffectIds),
      },
    };
  }

  async updateUserHouseLighting(
    userId: string,
    bundleId: string,
    patch: { outdoorMode?: HomeOutdoorLightingMode; buildingId?: string; effectId?: string; off?: boolean },
  ): Promise<PlayerHomeLightingState | null> {
    const [owned] = await db.select().from(userHouseBundles)
      .where(and(eq(userHouseBundles.userId, userId), eq(userHouseBundles.bundleId, bundleId)))
      .limit(1);
    if (!owned) return null;

    const updates: Partial<UserHouseBundle> = {};
    if (patch.outdoorMode !== undefined) updates.outdoorLightingMode = patch.outdoorMode;

    if (patch.buildingId && patch.effectId && patch.off !== undefined) {
      const nextMap = normalizeOffInteriorEffectIds(owned.offInteriorEffectIds);
      const nextIds = new Set(nextMap[patch.buildingId] ?? []);
      if (patch.off) nextIds.add(patch.effectId);
      else nextIds.delete(patch.effectId);
      if (nextIds.size > 0) nextMap[patch.buildingId] = Array.from(nextIds);
      else delete nextMap[patch.buildingId];
      updates.offInteriorEffectIds = nextMap;
    }

    const [updated] = Object.keys(updates).length > 0
      ? await db.update(userHouseBundles).set(updates).where(eq(userHouseBundles.id, owned.id)).returning()
      : [owned];

    const outdoorMode: HomeOutdoorLightingMode =
      updated.outdoorLightingMode === "day" || updated.outdoorLightingMode === "night"
        ? updated.outdoorLightingMode
        : "auto";
    return {
      outdoorMode,
      offInteriorEffectIds: normalizeOffInteriorEffectIds(updated.offInteriorEffectIds),
    };
  }

  // ── Location House Bundle shop stock ─────────────────────────────────────────
  async getLocationHouseBundles(locationId: string): Promise<(LocationHouseBundle & { bundle: HouseBundle })[]> {
    const rows = await db.select().from(locationHouseBundles).where(eq(locationHouseBundles.locationId, locationId));
    const result: (LocationHouseBundle & { bundle: HouseBundle })[] = [];
    for (const row of rows) {
      const [bundle] = await db.select().from(houseBundles).where(eq(houseBundles.id, row.bundleId));
      if (bundle) result.push({ ...row, bundle });
    }
    return result;
  }

  async addBundleToShop(locationId: string, bundleId: string): Promise<LocationHouseBundle> {
    const [row] = await db.insert(locationHouseBundles).values({ locationId, bundleId }).returning();
    return row;
  }

  async removeBundleFromShop(locationId: string, bundleId: string): Promise<void> {
    await db.delete(locationHouseBundles).where(and(eq(locationHouseBundles.locationId, locationId), eq(locationHouseBundles.bundleId, bundleId)));
  }

  // ── Location Home Decor shop stock ───────────────────────────────────────────
  async getLocationHomeDecor(locationId: string): Promise<(LocationHomeDecor & { decor: HomeDecorItem })[]> {
    const rows = await db.select().from(locationHomeDecor).where(eq(locationHomeDecor.locationId, locationId));
    const result: (LocationHomeDecor & { decor: HomeDecorItem })[] = [];
    for (const row of rows) {
      const [decor] = await db.select().from(homeDecorItems).where(eq(homeDecorItems.id, row.decorId));
      if (decor) result.push({ ...row, decor });
    }
    return result;
  }

  async addDecorToShop(locationId: string, decorId: string): Promise<LocationHomeDecor> {
    const [row] = await db.insert(locationHomeDecor).values({ locationId, decorId }).returning();
    return row;
  }

  async removeDecorFromShop(locationId: string, decorId: string): Promise<void> {
    await db.delete(locationHomeDecor).where(and(eq(locationHomeDecor.locationId, locationId), eq(locationHomeDecor.decorId, decorId)));
  }

  // ── Player Home Decor Inventory ───────────────────────────────────────────────
  async getUserHomeDecorInventory(userId: string): Promise<HomeSceneInventoryEntry[]> {
    const rows = await db.select().from(userHomeDecorInventory).where(eq(userHomeDecorInventory.userId, userId));
    const result: HomeSceneInventoryEntry[] = [];
    for (const row of rows) {
      const [item] = await db.select().from(homeDecorItems).where(eq(homeDecorItems.id, row.decorItemId));
      if (item) result.push({ ...row, item: { id: item.id, name: item.name, imageUrl: item.imageUrl, price: item.price, type: "decor", homeSceneSize: item.homeSceneSize, homeEffect: item.homeEffect as HomeCatalogEffect | null, homeTapImageUrl: null, homeEffectX: item.homeEffectX, homeEffectY: item.homeEffectY, homeEffectSize: item.homeEffectSize } });
    }

    const objectRows = await db
      .select({
        id: userInventory.id,
        userId: userInventory.userId,
        decorItemId: userInventory.shopItemId,
        quantity: userInventory.quantity,
        itemId: shopItems.id,
        itemName: shopItems.name,
        itemImageUrl: shopItems.imageUrl,
        itemPrice: shopItems.price,
        itemHomeSceneSize: shopItems.homeSceneSize,
        itemHomeEffect: shopItems.homeEffect,
        itemHomeTapImageUrl: shopItems.homeTapImageUrl,
        itemHomeEffectX: shopItems.homeEffectX,
        itemHomeEffectY: shopItems.homeEffectY,
        itemHomeEffectSize: shopItems.homeEffectSize,
      })
      .from(userInventory)
      .innerJoin(shopItems, eq(userInventory.shopItemId, shopItems.id))
      .where(and(eq(userInventory.userId, userId), eq(shopItems.type, "object")));

    for (const row of objectRows) {
      result.push({
        id: row.id,
        userId: row.userId,
        decorItemId: row.decorItemId,
        quantity: row.quantity ?? 1,
        item: {
          id: row.itemId,
          name: row.itemName,
          imageUrl: row.itemImageUrl,
          price: row.itemPrice,
          type: "object",
          homeSceneSize: row.itemHomeSceneSize,
          homeEffect: row.itemHomeEffect as HomeCatalogEffect | null,
          homeTapImageUrl: row.itemHomeTapImageUrl,
          homeEffectX: row.itemHomeEffectX,
          homeEffectY: row.itemHomeEffectY,
          homeEffectSize: row.itemHomeEffectSize,
        },
      });
    }

    return result;
  }

  async grantHomeDecorToUser(userId: string, decorItemId: string): Promise<void> {
    const [existing] = await db.select().from(userHomeDecorInventory)
      .where(and(eq(userHomeDecorInventory.userId, userId), eq(userHomeDecorInventory.decorItemId, decorItemId)));
    if (existing) {
      await db.update(userHomeDecorInventory).set({ quantity: existing.quantity + 1 })
        .where(eq(userHomeDecorInventory.id, existing.id));
    } else {
      await db.insert(userHomeDecorInventory).values({ userId, decorItemId, quantity: 1 });
    }
  }

  // ── Placed Home Decor ─────────────────────────────────────────────────────────
  async getPlacedHomeDecor(userId: string, location?: string): Promise<PlacedHomeSceneEntry[]> {
    const rows = await db.select().from(placedHomeDecor)
      .where(location
        ? and(eq(placedHomeDecor.userId, userId), eq(placedHomeDecor.location, location))
        : eq(placedHomeDecor.userId, userId))
      .orderBy(asc(placedHomeDecor.createdAt));
    const result: PlacedHomeSceneEntry[] = [];
    for (const row of rows) {
      const [decor] = await db.select().from(homeDecorItems).where(eq(homeDecorItems.id, row.decorItemId));
      if (decor) {
        result.push({
          ...row,
          item: { id: decor.id, name: decor.name, imageUrl: decor.imageUrl, price: decor.price, type: "decor", homeSceneSize: decor.homeSceneSize, homeEffect: decor.homeEffect as HomeCatalogEffect | null, homeTapImageUrl: null, homeEffectX: decor.homeEffectX, homeEffectY: decor.homeEffectY, homeEffectSize: decor.homeEffectSize },
        });
        continue;
      }

      const [object] = await db
        .select()
        .from(shopItems)
        .where(and(eq(shopItems.id, row.decorItemId), eq(shopItems.type, "object")));
      if (object) {
        result.push({
          ...row,
          item: { id: object.id, name: object.name, imageUrl: object.imageUrl, price: object.price, type: "object", homeSceneSize: object.homeSceneSize, homeEffect: object.homeEffect as HomeCatalogEffect | null, homeTapImageUrl: object.homeTapImageUrl, homeEffectX: object.homeEffectX, homeEffectY: object.homeEffectY, homeEffectSize: object.homeEffectSize },
        });
      }
    }
    const catalog = await withDecorSwimScenes(db, "home", result.map(row => row.item), item => item.type === "decor" ? item.id : null);
    const surfaces = await this.withHomeDecorSurfaces(catalog, item => item.type === "decor" ? item.id : null);
    const habitats = await withHomeDecorHabitat(db, surfaces, item => item.type === "decor" ? item.id : null);
    return withHomeTankFish(db, userId, result.map((row, index) => ({...row, item: habitats[index]})));
  }

  async updatePlacedHomeDecor(id: string, userId: string, data: Partial<{ xPct: number; yPct: number; size: number; flipped: boolean; effectEnabled: boolean }>): Promise<PlacedHomeDecor> {
    const [row] = await db.update(placedHomeDecor).set(data).where(and(eq(placedHomeDecor.id, id), eq(placedHomeDecor.userId, userId))).returning();
    return row;
  }

  // ── Gifts ─────────────────────────────────────────────────────────────────
  async getPendingGifts(userId: string): Promise<(Gift & { senderName: string; senderProfileImageUrl: string | null })[]> {
    const rows = await db
      .select({
        gift: gifts,
        senderName: users.username,
        senderProfileImageUrl: users.profileImage,
      })
      .from(gifts)
      .leftJoin(users, eq(gifts.senderId, users.id))
      .where(and(
        eq(gifts.receiverId, userId),
        eq(gifts.status, "pending"),
        or(isNull(gifts.expiresAt), gt(gifts.expiresAt, new Date())),
      ))
      .orderBy(desc(gifts.createdAt));
    return rows.map((r) => ({
      ...r.gift,
      senderName: r.senderName ?? "Unknown",
      senderProfileImageUrl: r.senderProfileImageUrl ?? null,
    }));
  }

  async getWorldChatMessages(): Promise<(WorldChatMessage & { isAdmin: boolean; isModerator: boolean })[]> {
    const rows = await db.select({
      id: worldChatMessages.id,
      userId: worldChatMessages.userId,
      username: worldChatMessages.username,
      profileImage: worldChatMessages.profileImage,
      message: worldChatMessages.message,
      isBot: worldChatMessages.isBot,
      createdAt: worldChatMessages.createdAt,
      isAdmin: users.isAdmin,
      isModerator: users.isModerator,
    }).from(worldChatMessages)
      .leftJoin(users, eq(worldChatMessages.userId, users.id))
      .orderBy(asc(worldChatMessages.createdAt))
      .limit(50);
    return rows.map(r => ({ ...r, isAdmin: r.isAdmin ?? false, isModerator: r.isModerator ?? false }));
  }

  async addWorldChatMessage(data: { userId: string; username: string; profileImage?: string | null; message: string; isBot?: boolean }): Promise<WorldChatMessage> {
    const [msg] = await db.insert(worldChatMessages).values({
      userId: data.userId,
      username: data.username,
      profileImage: data.profileImage ?? null,
      message: data.message,
      isBot: data.isBot ?? false,
    }).returning();
    return msg;
  }

  async getLastWorldChatByUser(userId: string): Promise<WorldChatMessage | null> {
    const [msg] = await db.select().from(worldChatMessages)
      .where(eq(worldChatMessages.userId, userId))
      .orderBy(desc(worldChatMessages.createdAt))
      .limit(1);
    return msg ?? null;
  }

  async purgeOldWorldChatMessages(): Promise<void> {
    // When count reaches 50, delete the 10 oldest messages so recent chat stays visible
    const [{ count }] = await db.select({ count: sql<number>`COUNT(*)::int` }).from(worldChatMessages);
    if (count >= 50) {
      await db.execute(sql`
        DELETE FROM world_chat_messages
        WHERE id IN (
          SELECT id FROM world_chat_messages
          ORDER BY created_at ASC
          LIMIT 10
        )
      `);
    }
  }

  async getChatFilterWords(): Promise<ChatFilterWord[]> {
    return db.select().from(chatFilterWords).orderBy(asc(chatFilterWords.word));
  }

  async addChatFilterWord(word: string, addedBy?: string): Promise<ChatFilterWord> {
    const [row] = await db.insert(chatFilterWords).values({ word: word.toLowerCase().trim(), addedBy }).returning();
    return row;
  }

  async deleteChatFilterWord(id: string): Promise<void> {
    await db.delete(chatFilterWords).where(eq(chatFilterWords.id, id));
  }

  // ── Founders ─────────────────────────────────────────────────────────────
  async getFounders(): Promise<Founder[]> {
    return db.select().from(founders).orderBy(asc(founders.createdAt));
  }

  async addFounder(name: string, addedBy?: string): Promise<Founder> {
    const [row] = await db.insert(founders).values({ name: name.trim(), addedBy }).returning();
    return row;
  }

  async updateFounderTier(id: string, tier: string | null): Promise<Founder> {
    const [row] = await db.update(founders).set({ tier }).where(eq(founders.id, id)).returning();
    return row;
  }

  async updateFounderName(id: string, name: string): Promise<Founder> {
    const [row] = await db.update(founders).set({ name }).where(eq(founders.id, id)).returning();
    return row;
  }

  async deleteFounder(id: string): Promise<void> {
    await db.delete(founders).where(eq(founders.id, id));
  }

  async upsertFounderByUserId(userId: string, username: string, tier: string): Promise<void> {
    // Use a true upsert on user_id (unique index uq_founders_user_id).
    // The DO UPDATE only upgrades tier — never downgrades — by keeping whichever
    // tier has the higher priority value.
    await db.execute(sql`
      INSERT INTO founders (id, name, user_id, tier, added_by)
      VALUES (gen_random_uuid(), ${username}, ${userId}, ${tier}, 'system')
      ON CONFLICT (user_id) DO UPDATE
        SET tier = CASE
          WHEN (CASE founders.tier
                  WHEN 'legendary' THEN 4
                  WHEN 'gold'      THEN 3
                  WHEN 'silver'    THEN 2
                  WHEN 'bronze'    THEN 1
                  ELSE 0
                END) < (CASE EXCLUDED.tier
                  WHEN 'legendary' THEN 4
                  WHEN 'gold'      THEN 3
                  WHEN 'silver'    THEN 2
                  WHEN 'bronze'    THEN 1
                  ELSE 0
                END)
          THEN EXCLUDED.tier
          ELSE founders.tier
        END
    `);
  }

  async getContributionCycle(userId: string): Promise<number> {
    const result = await db.execute(sql`
      SELECT cycle FROM user_contribution_cycles WHERE user_id = ${userId}
    `);
    return (result.rows[0] as any)?.cycle ?? 1;
  }

  async incrementContributionCycle(userId: string): Promise<number> {
    const result = await db.execute(sql`
      INSERT INTO user_contribution_cycles (user_id, cycle) VALUES (${userId}, 2)
      ON CONFLICT (user_id) DO UPDATE SET cycle = user_contribution_cycles.cycle + 1
      RETURNING cycle
    `);
    return (result.rows[0] as any)?.cycle ?? 2;
  }

  async getMonthlyProgress(userId: string, monthYear: string): Promise<number> {
    const result = await db.execute(sql`
      SELECT points FROM purchase_monthly_progress
      WHERE user_id = ${userId} AND month_year = ${monthYear}
    `);
    return (result.rows[0] as any)?.points ?? 0;
  }

  async addPurchaseProgress(userId: string, points: number, monthYear: string): Promise<number> {
    const result = await db.execute(sql`
      INSERT INTO purchase_monthly_progress (user_id, month_year, points)
      VALUES (${userId}, ${monthYear}, ${points})
      ON CONFLICT (user_id, month_year)
      DO UPDATE SET points = purchase_monthly_progress.points + EXCLUDED.points
      RETURNING points
    `);
    return (result.rows[0] as any)?.points ?? points;
  }

  async getClaimedMilestones(userId: string, monthYear: string): Promise<number[]> {
    const result = await db.execute(sql`
      SELECT milestone_points FROM purchase_milestone_claims
      WHERE user_id = ${userId} AND month_year = ${monthYear}
    `);
    return result.rows.map((r: any) => Number(r.milestone_points));
  }

  async getMilestoneRewards(): Promise<any[]> {
    const result = await db.execute(sql`
      SELECT pmr.milestone_points, pmr.reward_coins, pmr.reward_item_id, pmr.reward_item_name,
             pmr.reward_item_image_url, pmr.reward_label,
             si.type AS item_type, si.stat_boost_amount, si.stat_boost_type,
             COALESCE(pmr.star_rarity, si.star_rarity) AS star_rarity,
             si.gift_points
      FROM purchase_milestone_rewards pmr
      LEFT JOIN shop_items si ON si.id = pmr.reward_item_id
      ORDER BY pmr.milestone_points
    `);
    return result.rows;
  }

  async setMilestoneReward(milestonePoints: number, data: { rewardCoins?: number; rewardItemId?: string | null; rewardItemName?: string | null; rewardItemImageUrl?: string | null; rewardLabel?: string | null; starRarity?: number | null }): Promise<void> {
    await db.execute(sql`
      INSERT INTO purchase_milestone_rewards
        (milestone_points, reward_coins, reward_item_id, reward_item_name, reward_item_image_url, reward_label, star_rarity, updated_at)
      VALUES
        (${milestonePoints}, ${data.rewardCoins ?? 0}, ${data.rewardItemId ?? null},
         ${data.rewardItemName ?? null}, ${data.rewardItemImageUrl ?? null}, ${data.rewardLabel ?? null},
         ${data.starRarity ?? null}, now())
      ON CONFLICT (milestone_points) DO UPDATE SET
        reward_coins         = EXCLUDED.reward_coins,
        reward_item_id       = EXCLUDED.reward_item_id,
        reward_item_name     = EXCLUDED.reward_item_name,
        reward_item_image_url = EXCLUDED.reward_item_image_url,
        reward_label         = EXCLUDED.reward_label,
        star_rarity          = EXCLUDED.star_rarity,
        updated_at           = now()
    `);
  }

  async getVWQuotes(): Promise<VeridianWatcherQuote[]> {
    return db.select().from(veridianWatcherQuotes).orderBy(asc(veridianWatcherQuotes.createdAt));
  }

  async getMoltenBlocksLeaderboard(viewerId?: string): Promise<{ rank: number; userId: string; username: string; score: number; isViewer: boolean; profileImage: string | null }[]> {
    const rows = await db
      .select({ id: users.id, username: users.username, score: users.moltenBlocksHighScore, profileImage: users.profileImage })
      .from(users)
      .where(and(sql`${users.moltenBlocksHighScore} > 0`, eq(users.isBot, false), eq(users.isAdmin, false)))
      .orderBy(desc(users.moltenBlocksHighScore))
      .limit(20);
    return rows.map((r, i) => ({
      rank: i + 1,
      userId: r.id,
      username: r.username,
      score: r.score ?? 0,
      isViewer: r.id === viewerId,
      profileImage: r.profileImage ?? null,
    }));
  }

  async getMoltenBlocksViewerRank(userId: string): Promise<{ rank: number; score: number }> {
    const [me] = await db
      .select({ score: users.moltenBlocksHighScore })
      .from(users)
      .where(eq(users.id, userId));
    const myScore = me?.score ?? 0;
    if (myScore === 0) return { rank: 0, score: 0 };
    const [countRow] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(users)
      .where(and(sql`${users.moltenBlocksHighScore} > ${myScore}`, eq(users.isBot, false), eq(users.isAdmin, false)));
    return { rank: (countRow?.cnt ?? 0) + 1, score: myScore };
  }

  async submitMoltenBlocksScore(userId: string, score: number): Promise<number> {
    const [updated] = await db
      .update(users)
      .set({ moltenBlocksHighScore: sql`GREATEST(COALESCE(${users.moltenBlocksHighScore}, 0), ${score})` })
      .where(eq(users.id, userId))
      .returning({ s: users.moltenBlocksHighScore });
    return updated?.s ?? score;
  }

  async getMoltenBlocksDropItems(activeOnly = false): Promise<{ id: string; shopItemId: string; rarity: string; active: boolean; itemName: string; imageUrl: string | null }[]> {
    const rows = await db.execute(sql`
      SELECT mb.id, mb.shop_item_id, mb.rarity, mb.active, si.name AS item_name, si.image_url
      FROM molten_blocks_drop_items mb
      JOIN shop_items si ON si.id = mb.shop_item_id
      ${activeOnly ? sql`WHERE mb.active = true` : sql``}
      ORDER BY mb.created_at DESC
    `);
    return (rows.rows as any[]).map(r => ({
      id: r.id as string,
      shopItemId: r.shop_item_id as string,
      rarity: r.rarity as string,
      active: r.active as boolean,
      itemName: r.item_name as string,
      imageUrl: r.image_url as string | null,
    }));
  }

  async addMoltenBlocksDropItem(shopItemId: string, rarity: string): Promise<void> {
    await db.execute(sql`INSERT INTO molten_blocks_drop_items (shop_item_id, rarity) VALUES (${shopItemId}, ${rarity})`);
  }

  async removeMoltenBlocksDropItem(id: string): Promise<void> {
    await db.execute(sql`DELETE FROM molten_blocks_drop_items WHERE id = ${id}`);
  }

  async toggleMoltenBlocksDropItem(id: string, active: boolean): Promise<void> {
    await db.execute(sql`UPDATE molten_blocks_drop_items SET active = ${active} WHERE id = ${id}`);
  }

  async addVWQuote(message: string, addedBy?: string): Promise<VeridianWatcherQuote> {
    const [row] = await db.insert(veridianWatcherQuotes).values({ message, addedBy }).returning();
    return row;
  }

  async deleteVWQuote(id: string): Promise<void> {
    await db.delete(veridianWatcherQuotes).where(eq(veridianWatcherQuotes.id, id));
  }
}

export const storage = new DatabaseStorage();

