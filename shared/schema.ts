import { sql } from "drizzle-orm";
import { pgTable, text, varchar, boolean, timestamp, integer, real, unique, uniqueIndex, index, jsonb, foreignKey, primaryKey } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { isAdornmentSlotKey } from "./costumeFeature";
import { isAdornmentItemEffect } from "./adornmentAnimation";
import type { HouseInteriorEffect } from "./housing";
import type { ParkInteriorEffect } from "./petParkRooms";
import type { ParkDecorEffect } from "./petParkDecorEffects";
import type { DecorSurface, WorldDecorSurface } from "./decorSurface";
import type { GardenStagePlacements } from "./garden";
import type { StoredPlayerCharacterPart } from "./playerCharacter";
import type { PlayerClothingSegment, PlayerClothingCategory } from "./playerCharacterClothing";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
  profileImage: text("profile_image"),
  timeZone: text("time_zone"),
  coins: integer("coins").notNull().default(0),
  essence: integer("essence").notNull().default(1000),
  raidTotalDamage: integer("raid_total_damage").notNull().default(0),
  isAdmin: boolean("is_admin").notNull().default(false),
  isModerator: boolean("is_moderator").notNull().default(false),
  // Marks server-managed PvP bot accounts so they're excluded from public
  // leaderboards (Hall of Earnings, Devotion, PvP) but still surface in
  // PvP opponent matchmaking.
  isBot: boolean("is_bot").notNull().default(false),
  isBanned: boolean("is_banned").notNull().default(false),
  banUntil: timestamp("ban_until"),
  activePetId: varchar("active_pet_id"),
  activeHouseBundleId: varchar("active_house_bundle_id"),
  lastUsernameChange: timestamp("last_username_change"),
  lastProfilePicChange: timestamp("last_profile_pic_change"),
  passwordResetToken: text("password_reset_token"),
  passwordResetExpires: timestamp("password_reset_expires"),
  emailVerified: boolean("email_verified").notNull().default(false),
  emailVerificationToken: text("email_verification_token"),
  emailVerificationExpires: timestamp("email_verification_expires"),
  // Verified email changes are staged; never replace the login address before verification.
  pendingEmail: text("pending_email"),
  pendingEmailTokenHash: text("pending_email_token_hash"),
  pendingEmailExpires: timestamp("pending_email_expires"),
  pendingEmailRequestedAt: timestamp("pending_email_requested_at"),
  marketExtraSlots: integer("market_extra_slots").notNull().default(0),
  accessoryExtraSlots: integer("accessory_extra_slots").notNull().default(0),
  welcomeV2Sent: boolean("welcome_v2_sent").notNull().default(false),
  totalCoinsEarned: integer("total_coins_earned").notNull().default(0),
  totalFishCaught: integer("total_fish_caught").notNull().default(0),
  watcherShoutoutsEnabled: boolean("watcher_shoutouts_enabled").notNull().default(true),
  lastWatcherGreetedAt: timestamp("last_watcher_greeted_at"),
  // Daily pet-petting reward: timestamp of the last time the player claimed
  // the +10 coins for petting a pet on the Care page.
  lastPettingRewardAt: timestamp("last_petting_reward_at"),
  // Number of petting rewards already granted today (UTC). Resets when a new
  // UTC day begins. First petting of the day is always a guaranteed 10-coin
  // grant; up to 4 additional random grants (3-5 coins each) follow.
  pettingRewardsToday: integer("petting_rewards_today").notNull().default(0),
  moltenBlocksHighScore: integer("molten_blocks_high_score").notNull().default(0),
  tutorial_hatch_potions_claimed: boolean("tutorial_hatch_potions_claimed").notNull().default(false),
  tutorial_reward_claimed: boolean("tutorial_reward_claimed").notNull().default(false),
  tutorial_quest_completed: boolean("tutorial_quest_completed").notNull().default(false),
  signup_referrer: text("signup_referrer"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Seven-part player characters use immutable published snapshots. Admin edits
// only draftParts; gameplay later consumes publishedParts of the selected default.
// Distinct from the existing user profile-picture /api/users/avatars domain.
export const playerCharacterBases = pgTable("player_character_bases", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  draftParts: jsonb("draft_parts").$type<StoredPlayerCharacterPart[]>().notNull().default(sql`'[]'::jsonb`),
  publishedParts: jsonb("published_parts").$type<StoredPlayerCharacterPart[] | null>(),
  isDefault: boolean("is_default").notNull().default(false),
  revision: integer("revision").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
  publishedAt: timestamp("published_at"),
}, table => [
  uniqueIndex("player_character_only_one_default_idx").on(table.isDefault)
    .where(sql`${table.isDefault} = true`),
]);

// Player-account progression. Deliberately independent from user_inventory's
// petLevel/petLevelPoints; no existing pet, coin or activePetId state changes.
export const playerProgression = pgTable("player_progression", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  level: integer("level").notNull().default(1),
  totalXp: integer("total_xp").notNull().default(0),
  stars: integer("stars").notNull().default(1),
  cycleStartXp: integer("cycle_start_xp").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// One unique receipt per account/source/event; future XP awards cannot be
// duplicated by retried requests, browser reconnects, or concurrent jobs.
export const playerXpReceipts = pgTable("player_xp_receipts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  source: text("source").notNull(),
  eventId: varchar("event_id", { length: 160 }).notNull(),
  amount: integer("amount").notNull(),
  levelAfter: integer("level_after").notNull(),
  totalXpAfter: integer("total_xp_after").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, table => [
  uniqueIndex("player_xp_receipts_owner_source_event_uidx").on(
    table.userId, table.source, table.eventId,
  ),
]);

export const shopItems = pgTable("shop_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  price: integer("price").notNull(),
  type: text("type").notNull(),
  adornmentSlot: text("adornment_slot"),
  adornmentEffect: text("adornment_effect"),
  hideAboveHeadPart: boolean("hide_above_head_part").notNull().default(false),
  worldId: text("world_id").notNull(),
  locationId: varchar("location_id"),
  imageUrl: text("image_url"),
  rarity: integer("rarity"),
  hatchTime: integer("hatch_time"),
  eggImageUrl: text("egg_image_url"),
  hatchedImageUrl: text("hatched_image_url"),
  evolutionImageUrl: text("evolution_image_url"),
  statBoostType: text("stat_boost_type"),
  statBoostAmount: integer("stat_boost_amount"),
  petTemplateId: varchar("pet_template_id"),
  specialSkill: text("special_skill"),
  specialSkillType: text("special_skill_type"),
  healthRestored: integer("health_restored"),
  manaRestored: integer("mana_restored"),
  petsRevived: integer("pets_revived"),
  petsHealed: integer("pets_healed"),
  atkBoost: integer("atk_boost"),
  defBoost: integer("def_boost"),
  healthBoost: integer("health_boost"),
  clearingSlot: text("clearing_slot"),
  clearingAttackStyle: text("clearing_attack_style"),
  clearingActive: boolean("clearing_active").notNull().default(true),
  specialType: text("special_type"),
  specialAmount: integer("special_amount"),
  // Admin flag. Only refill-capable equipment can use a water source;
  // future player requests must validate both item and target server-side.
  isRefillable: boolean("is_refillable").notNull().default(false),
  shopPosX: real("shop_pos_x").notNull().default(50),
  shopPosY: real("shop_pos_y").notNull().default(50),
  shopWidth: integer("shop_width").notNull().default(72),
  homeSceneSize: integer("home_scene_size").notNull().default(250),
  homeEffect: text("home_effect"),
  homeTapImageUrl: text("home_tap_image_url"),
  homeEffectX: real("home_effect_x").notNull().default(0.5),
  homeEffectY: real("home_effect_y").notNull().default(0.5),
  homeEffectSize: integer("home_effect_size").notNull().default(40),
  fishingType: text("fishing_type"),
  // For type === "fishing" + fishingType === "fish": when true, this fish
  // uses the extended "Sea Animal" parts layer set (head_accessory,
  // eyes_open, head, front_arm/leg, body, back_arm/leg, back_accessory,
  // tail_1/2/3) instead of the standard fish parts. The aquarium
  // renderer keys off this flag to pick the right layer order + per-part
  // animations.
  isSeaAnimal: boolean("is_sea_animal").notNull().default(false),
  hooklessImageUrl: text("hookless_image_url"),
  rarityBoostPercent: integer("rarity_boost_percent"),
  starRarity: integer("star_rarity"),
  poleMaxUses: integer("pole_max_uses"),
  facingDirection: text("facing_direction"),
  poleSlowdown3: real("pole_slowdown_3"),
  poleSlowdown4: real("pole_slowdown_4"),
  poleSlowdown5: real("pole_slowdown_5"),
  baitCatchBoost: integer("bait_catch_boost"),
  baitRarityBoostStar: integer("bait_rarity_boost_star"),
  fishSwimZone: text("fish_swim_zone"),
  catchEasePercent: integer("catch_ease_percent"),
  skillDamagePercent: integer("skill_damage_percent"),
  skillHealPercent: integer("skill_heal_percent"),
  skillType: text("skill_type"),
  skillAffects: text("skill_affects"),
  // For type === "gift": how many loyalty points this gift awards when given
  // to a pet on the Pet Care page (cap 1000 per pet).
  giftPoints: integer("gift_points"),
  petExp: integer("pet_exp"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Private avatar-clothing designs. One design owns 1-8 fitted segment images;
// its (optional) catalog SKU is minted only when admin explicitly saves/publishes.
// This is separate from pet costume/adornment definitions and user_inventory.
export const playerClothingDrafts = pgTable("player_clothing_drafts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  baseId: varchar("base_id").notNull().references(() => playerCharacterBases.id),
  basePublishedAt: timestamp("base_published_at").notNull(),
  name: text("name").notNull(),
  category: text("category").$type<PlayerClothingCategory>().notNull(),
  draftSegments: jsonb("draft_segments").$type<PlayerClothingSegment[]>().notNull().default(sql`'[]'::jsonb`),
  draftBodyVariants: jsonb("draft_body_variants").$type<import("./playerCharacterClothing").PlayerClothingBodyVariants | null>(),
  publishedSegments: jsonb("published_segments").$type<PlayerClothingSegment[] | null>(),
  publishedBodyVariants: jsonb("published_body_variants").$type<import("./playerCharacterClothing").PlayerClothingBodyVariants | null>(),
  // Draft category edits stay private until Save Clothing, just like segments.
  publishedCategory: text("published_category").$type<PlayerClothingCategory | null>(),
  universal: boolean("universal").notNull().default(false),
  colorPickerEnabled: boolean("color_picker_enabled").notNull().default(false),
  // Optional item catalog artwork independent of transparent character layers.
  shopImageUrl: text("shop_image_url"),
  shopItemId: varchar("shop_item_id").unique().references(() => shopItems.id, { onDelete: "set null" }),
  revision: integer("revision").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
  publishedAt: timestamp("published_at"),
  // Never hard-delete an issued SKU: user inventory and reward history may refer to it.
  deletedAt: timestamp("deleted_at"),
});

// Optional expression images for catalog NPCs. The base NPC image stays in
// shop_items; phase artwork is saved independently until dialogue uses it.
export const npcPhases = pgTable("npc_phases", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  npcId: varchar("npc_id").notNull().references(() => shopItems.id, { onDelete: "cascade" }),
  phase: text("phase").notNull(),
  imageUrl: text("image_url").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, table => [uniqueIndex("npc_phases_npc_phase_unique").on(table.npcId, table.phase)]);

export const userInventory = pgTable("user_inventory", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  acquiredAt: timestamp("acquired_at").notNull().default(sql`now()`),
  hatchStartedAt: timestamp("hatch_started_at"),
  isHatched: boolean("is_hatched").notNull().default(false),
  // Server-owned final evolution state, never inferred from feed progress.
  isEvolved: boolean("is_evolved").notNull().default(false),
  petHealth: integer("pet_health").notNull().default(1000),
  petAtk: integer("pet_atk").notNull().default(50),
  petDef: integer("pet_def").notNull().default(50),
  petLevel: integer("pet_level").notNull().default(1),
  petLevelPoints: integer("pet_level_points").notNull().default(0),
  itemsUsedThisLevel: integer("items_used_this_level").notNull().default(0),
  // Feed points are accumulated when edibles are fed to a pet. They are a
  // separate currency from pet level/XP and do not auto-level the pet.
  petFeedPoints: integer("pet_feed_points").notNull().default(0),
  // Hunger meter — current points where MAX = pet_health. Decays only while
  // the pet is placed in the pet house (inside or outside). Refilled by
  // feeding edibles (each edible's stat-boost amount = hunger pts restored).
  // -1 = "uninitialized" (treated as full on first read so existing pets
  // don't appear starving on day one).
  petHunger: integer("pet_hunger").notNull().default(-1),
  // Mood meter 0-100. Stays at 100 while hunger > 0; once hunger hits zero
  // it drains slowly the longer the pet is neglected. Feeding bumps it back.
  petMood: integer("pet_mood").notNull().default(100),
  // Last time we applied time-based hunger/mood decay for this pet.
  petStatsUpdatedAt: timestamp("pet_stats_updated_at").notNull().default(sql`now()`),
  petNickname: text("pet_nickname"),
  isListed: boolean("is_listed").notNull().default(false),
  poleUsesLeft: integer("pole_uses_left"),
  // A watering pail consumes a finite 100 drops. Null means unused/full;
  // zero stays empty until a replacement pail is acquired.
  gardenWaterLeft: integer("garden_water_left"),
  quantity: integer("quantity").notNull().default(1),
  // Per-pet petting reward tracking. Each pet has its own daily allotment
  // (1 guaranteed +10 coin reward + up to 4 random extras), so a player
  // visiting Pet Care for each of their pets gets coins from each one.
  lastPettingRewardAt: timestamp("last_petting_reward_at"),
  pettingRewardsToday: integer("petting_rewards_today").notNull().default(0),
  // Loyalty meter 0-1000. Only increases when a "gift" item is given to the
  // pet on the Pet Care page (each gift adds shopItem.giftPoints).
  petLoyalty: integer("pet_loyalty").notNull().default(0),
  // Care timestamps used by the mood-decay algorithm to penalise neglect.
  lastFedAt: timestamp("last_fed_at"),
  lastPettedAt: timestamp("last_petted_at"),
  // Sliding 1-hour window for mood-boosting pets. Up to 3 mood bumps per
  // window; once it expires the next petting opens a fresh window.
  moodPettingWindowStart: timestamp("mood_petting_window_start"),
  moodPettingCount: integer("mood_petting_count").notNull().default(0),
  // Set whenever this pet (as the active pet) is defeated in a world battle
  // or its player loses a PvP battle.
  lastBattleDefeatAt: timestamp("last_battle_defeat_at"),
  // XP boost granted by the loyalty reward. xpBoostUntil is the expiry time.
  xpBoostUntil: timestamp("xp_boost_until"),
  xpBoostPct: integer("xp_boost_pct").notNull().default(0),
  // Extra accessory slots purchased for THIS pet specifically (max 2).
  // Base slots = 3, so a pet can have up to 5 total.
  accessoryExtraSlots: integer("accessory_extra_slots").notNull().default(0),
});

// One explicit per-account character creation. Published admin bases alone
// do not mean a player has created an avatar. Unlike users.profileImage,
// this stores character anatomy selection, not an account picture.
export const playerAvatarProfiles = pgTable("player_avatar_profiles", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  baseId: varchar("base_id").notNull().references(() => playerCharacterBases.id),
  basePublishedAt: timestamp("base_published_at").notNull(),
  // Immutable artwork snapshot at explicit player save; a later admin
  // republish never silently changes this player’s character anatomy.
  baseParts: jsonb("base_parts").$type<StoredPlayerCharacterPart[]>().notNull(),
  skinTone: text("skin_tone"),
  topTucked: boolean("top_tucked").notNull().default(false),
  revision: integer("revision").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Each of the seven clothing categories has ONE equipped inventory stack.
// The actual clothing definition remains one catalog item with 1-8 fitted
// images; player equipment references the inventory record, never a client URL.
export const playerAvatarEquipment = pgTable("player_avatar_equipment", {
  userId: varchar("user_id").notNull()
    .references(() => playerAvatarProfiles.userId, { onDelete: "cascade" }),
  category: text("category").$type<PlayerClothingCategory>().notNull(),
  inventoryId: varchar("inventory_id").notNull()
    .references(() => userInventory.id, { onDelete: "cascade" }),
  equippedAt: timestamp("equipped_at").notNull().default(sql`now()`),
  colorTint: text("color_tint"),
}, table => [
  uniqueIndex("player_avatar_equipment_owner_category_uidx").on(table.userId, table.category),
  uniqueIndex("player_avatar_equipment_owner_inventory_uidx").on(table.userId, table.inventoryId),
]);

export const userClearingLoadouts = pgTable("user_clearing_loadouts", {
  userId: varchar("user_id").primaryKey(),
  helmetInventoryId: varchar("helmet_inventory_id"),
  weaponInventoryId: varchar("weapon_inventory_id"),
  armorInventoryId: varchar("armor_inventory_id"),
  charmInventoryId: varchar("charm_inventory_id"),
  bootsInventoryId: varchar("boots_inventory_id"),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const clearingGroundDrops = pgTable("clearing_ground_drops", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  sessionId: varchar("session_id").notNull(),
  clearingId: varchar("clearing_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  rewardId: varchar("reward_id").notNull(),
  worldX: real("world_x").notNull(),
  worldY: real("world_y").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  expiresAt: timestamp("expires_at").notNull(),
  collectedAt: timestamp("collected_at"),
}, (t) => [uniqueIndex("clearing_ground_drops_reward_uidx").on(t.rewardId)]);

export const clearingCurrencyDrops = pgTable("clearing_currency_drops", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`), userId: varchar("user_id").notNull(),
  sessionId: varchar("session_id").notNull(), clearingId: varchar("clearing_id").notNull(),
  rewardId: varchar("reward_id").notNull(), currency: text("currency").notNull(), amount: integer("amount").notNull(),
  worldX: real("world_x").notNull(), worldY: real("world_y").notNull(), createdAt: timestamp("created_at").notNull().default(sql`now()`),
  expiresAt: timestamp("expires_at").notNull(), collectedAt: timestamp("collected_at"),
}, (t) => [uniqueIndex("clearing_currency_drops_reward_uidx").on(t.rewardId)]);

export const clearingRewardChests = pgTable("clearing_reward_chests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(), sessionId: varchar("session_id").notNull(), clearingId: varchar("clearing_id").notNull(),
  defeatedEnemyId: varchar("defeated_enemy_id").notNull(), petInventoryId: varchar("pet_inventory_id").notNull(),
  worldX: real("world_x").notNull(), worldY: real("world_y").notNull(), rewards: jsonb("rewards").notNull(),
  highestEquipmentRarity: integer("highest_equipment_rarity").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`), expiresAt: timestamp("expires_at").notNull(), claimedAt: timestamp("claimed_at"),
}, (t) => [uniqueIndex("clearing_reward_chests_enemy_uidx").on(t.userId, t.defeatedEnemyId)]);

export const rewardBundles = pgTable("reward_bundles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  message: text("message"),
  coinAmount: integer("coin_amount").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const clearingWorldDrops = pgTable("clearing_world_drops", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: varchar("world_id").notNull(), shopItemId: varchar("shop_item_id").notNull(),
  rarity: text("rarity").notNull(), createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, (t) => [uniqueIndex("clearing_world_drops_world_item_uidx").on(t.worldId, t.shopItemId)]);

export const clearingWorldEnemies = pgTable("clearing_world_enemies", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: varchar("world_id").notNull(), enemyId: varchar("enemy_id").notNull(),
  isBoss: boolean("is_boss").notNull().default(false), sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, (t) => [uniqueIndex("clearing_world_enemies_world_enemy_uidx").on(t.worldId, t.enemyId)]);

export const clearingWorldSpecialMobs = pgTable("clearing_world_special_mobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: varchar("world_id").notNull(), petShopItemId: varchar("pet_shop_item_id").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, (t) => [uniqueIndex("clearing_world_special_mobs_world_pet_uidx").on(t.worldId, t.petShopItemId)]);

export const clearingSpecialEggDrops = pgTable("clearing_special_egg_drops", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`), userId: varchar("user_id").notNull(),
  sessionId: varchar("session_id").notNull(), clearingId: varchar("clearing_id").notNull(),
  defeatedEnemyId: varchar("defeated_enemy_id").notNull(), petShopItemId: varchar("pet_shop_item_id").notNull(),
  worldX: real("world_x").notNull(), worldY: real("world_y").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`), expiresAt: timestamp("expires_at").notNull(), collectedAt: timestamp("collected_at"),
}, (t) => [uniqueIndex("clearing_special_egg_drops_enemy_uidx").on(t.userId, t.defeatedEnemyId)]);

export const rewardBundleItems = pgTable("reward_bundle_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  bundleId: varchar("bundle_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
});

export const rewardBundleHomeItems = pgTable("reward_bundle_home_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  bundleId: varchar("bundle_id").notNull().references(() => rewardBundles.id, { onDelete: "cascade" }),
  rewardType: text("reward_type").notNull(),
  targetId: varchar("target_id").notNull(),
  quantity: integer("quantity").notNull().default(1),
}, (table) => [
  unique("reward_bundle_home_items_bundle_type_target_uidx").on(
    table.bundleId,
    table.rewardType,
    table.targetId,
  ),
]);

export type RewardBundleHomeItem = typeof rewardBundleHomeItems.$inferSelect;

export const userRewards = pgTable("user_rewards", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  bundleId: varchar("bundle_id").notNull(),
  claimed: boolean("claimed").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const redeemCodes = pgTable("redeem_codes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  code: varchar("code", { length: 32 }).notNull().unique(),
  bundleId: varchar("bundle_id").notNull().references(() => rewardBundles.id, { onDelete: "cascade" }),
  active: boolean("active").notNull().default(true),
  expiresAt: timestamp("expires_at"),
  maxRedemptions: integer("max_redemptions"), // null preserves unlimited legacy codes
  createdBy: varchar("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const redeemCodeRedemptions = pgTable("redeem_code_redemptions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  codeId: varchar("code_id").notNull().references(() => redeemCodes.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  redeemedAt: timestamp("redeemed_at").notNull().default(sql`now()`),
}, (table) => [uniqueIndex("redeem_code_redemptions_code_user_uidx").on(table.codeId, table.userId)]);

export const worldLocations = pgTable("world_locations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  iconUrl: text("icon_url"),
  bgUrl: text("bg_url"),
  description: text("description"),
  posX: real("pos_x").notNull().default(40),
  posY: real("pos_y").notNull().default(40),
  flipped: boolean("flipped").notNull().default(false),
  shopkeeperId: varchar("shopkeeper_id"),
  shopkeeperName: text("shopkeeper_name"),
  shopkeeperImageUrl: text("shopkeeper_image_url"),
  ownerImageUrl: text("owner_image_url"),
  isShop: boolean("is_shop").notNull().default(false),
  glowColor: text("glow_color"),
  sortOrder: integer("sort_order").notNull().default(0),
  iconSize: integer("icon_size").notNull().default(200),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const locationObjects = pgTable("location_objects", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  locationId: varchar("location_id").notNull(),
  imageUrl: text("image_url").notNull(),
  posX: integer("pos_x").notNull().default(50),
  posY: integer("pos_y").notNull().default(50),
  width: integer("width").notNull().default(80),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const worlds = pgTable("worlds", {
  id: varchar("id").primaryKey(),
  name: text("name").notNull(),
  iconUrl: text("icon_url"),
  bgUrl: text("bg_url"),
  skyImageUrl: text("sky_image_url"),
  groundImageUrl: text("ground_image_url"),
  posX: integer("pos_x").notNull().default(50),
  posY: integer("pos_y").notNull().default(50),
  iconSize: integer("icon_size").notNull().default(28),
  glowColor: text("glow_color").notNull().default("#ffd700"),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

/** Per-world Essence shop settings. Prices intentionally live on assignments,
 * never on shopItems.price (which remains the coin-shop price). */
export const clearingWorldShops = pgTable("clearing_world_shops", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: varchar("world_id").notNull().unique(),
  enabled: boolean("enabled").notNull().default(false),
  portalX: real("portal_x").notNull().default(.5),
  portalY: real("portal_y").notNull().default(.55),
  portalWidth: integer("portal_width").notNull().default(88),
  interactionRadiusPixels: integer("interaction_radius_pixels").notNull().default(58),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const clearingWorldShopItems = pgTable("clearing_world_shop_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: varchar("world_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  essencePrice: integer("essence_price").notNull(),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, table => [unique("clearing_world_shop_item_unique").on(table.worldId, table.shopItemId)]);

export const worldBuildings = pgTable("world_buildings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  name: text("name").notNull(),
  imageUrl: text("image_url"),
  side: text("side").notNull().default("left"),
  posY: integer("pos_y").notNull().default(50),
  destinationPage: text("destination_page"),
  destinationLocationId: varchar("destination_location_id"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const gameSettings = pgTable("game_settings", {
  key: varchar("key").primaryKey(),
  value: text("value").notNull(),
});

export const petAnimationProfileSchema = z.enum([
  "standard_ground", "standard_flying", "bat", "marionette",
]);
export type PetAnimationProfile = z.infer<typeof petAnimationProfileSchema>;

export const petTemplates = pgTable("pet_templates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  facing: text("facing").default("front"),
  frontAssembled: text("front_assembled"),
  backAssembled: text("back_assembled"),
  sleepingImageUrl: text("sleeping_image_url"),
  canFly: boolean("can_fly").notNull().default(false),
  // True for pets created from the Test Animator sandbox. They are isolated
  // from the live game (filtered out of the regular admin pet list) so admins
  // can experiment with parts without polluting real gameplay data.
  isTest: boolean("is_test").notNull().default(false),
  // Validated by petAnimationProfileSchema at API boundaries. Legacy nulls are
  // normalized to standard_ground/standard_flying by renderers.
  idleStyle: text("idle_style"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const petTemplateParts = pgTable("pet_template_parts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  templateId: varchar("template_id").notNull(),
  // Base artwork remains the default for every existing row. Evolution rows
  // are authored separately and are not selected by runtime renderers yet.
  form: text("form").notNull().default("base"),
  partType: text("part_type").notNull(),
  view: text("view").notNull().default("front"),
  imageUrl: text("image_url").notNull(),
  posX: integer("pos_x").notNull().default(0),
  posY: integer("pos_y").notNull().default(0),
  width: integer("width").notNull().default(100),
  height: integer("height").notNull().default(100),
  zIndex: integer("z_index").notNull().default(0),
  pivotX: integer("pivot_x").notNull().default(50),
  pivotY: integer("pivot_y").notNull().default(50),
  // Authored, static rotation. Runtime animation adds its own motion on top.
  rotation: integer("rotation").notNull().default(0),
});

export const petEquippedAccessories = pgTable("pet_equipped_accessories", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  petInventoryId: varchar("pet_inventory_id").notNull(),
  accessoryInventoryId: varchar("accessory_inventory_id").notNull(),
  slot: integer("slot").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const miniPetDefinitions = pgTable("mini_pet_definitions", {
  shopItemId: varchar("shop_item_id").primaryKey(),
  animationStyle: text("animation_style").notNull().default("breath"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const miniPetParts = pgTable("mini_pet_parts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  shopItemId: varchar("shop_item_id").notNull(),
  partType: text("part_type").notNull(),
  imageUrl: text("image_url").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, table => [unique("mini_pet_parts_item_part_unique").on(table.shopItemId, table.partType)]);

export const petEquippedMiniPets = pgTable("pet_equipped_mini_pets", {
  petInventoryId: varchar("pet_inventory_id").primaryKey(),
  miniPetInventoryId: varchar("mini_pet_inventory_id").notNull().unique(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const soulExchangeTransactions = pgTable("soul_exchange_transactions", {
  exchangeActionId: varchar("exchange_action_id").primaryKey(),
  userId: varchar("user_id").notNull(),
  petInventoryId: varchar("pet_inventory_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  petName: text("pet_name").notNull(),
  rarity: integer("rarity").notNull(),
  essenceAwarded: integer("essence_awarded").notNull(),
  resultingEssence: integer("resulting_essence").notNull(),
  exchangedPets: jsonb("exchanged_pets").notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type PetEquippedAccessory = typeof petEquippedAccessories.$inferSelect;

export const coinPurchases = pgTable("coin_purchases", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  amountUsd: integer("amount_usd").notNull(),
  coinsReceived: integer("coins_received").notNull(),
  stripeSessionId: text("stripe_session_id").notNull(),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  stripeEventId: text("stripe_event_id"),
  packageId: text("package_id"),
  amountCents: integer("amount_cents"),
  currency: varchar("currency", { length: 3 }),
  fulfillmentStatus: varchar("fulfillment_status", { length: 20 }).notNull().default("fulfilled"),
  fulfilledAt: timestamp("fulfilled_at"),
  resultMetadata: jsonb("result_metadata"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  email: true,
  password: true,
  profileImage: true,
  timeZone: true,
  isAdmin: true,
  coins: true,
});

const baseInsertShopItemSchema = createInsertSchema(shopItems).omit({
  id: true,
  createdAt: true,
});

export const clearingEquipmentSlots = ["helmet", "weapon", "armor", "boots", "charm"] as const;
export const clearingAttackStyles = ["sword_slash", "staff_orb", "default_melee"] as const;
export const insertShopItemSchema = baseInsertShopItemSchema.superRefine((item, ctx) => {
  if (item.petExp != null && (!Number.isInteger(item.petExp) || item.petExp < 0 || item.petExp > 1000000)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["petExp"], message: "Pet EXP must be between 0 and 1,000,000" });
  }
  if (item.type === "accessory" && (!Number.isInteger(item.starRarity) || (item.starRarity ?? 0) < 1 || (item.starRarity ?? 0) > 5)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["starRarity"], message: "Accessory star rarity must be from 1 through 5" });
  }
  if (item.type === "costume" && item.adornmentSlot != null && !isAdornmentSlotKey(item.adornmentSlot)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["adornmentSlot"], message: "Adornment space must be Head, Left Hand, Right Hand, Wings, or Back" });
  }
  if (item.type !== "costume" && item.adornmentSlot != null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["adornmentSlot"], message: "Only adornments can use an adornment space" });
  }
  if (item.adornmentEffect != null && !isAdornmentItemEffect(item.adornmentEffect)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["adornmentEffect"], message: "Adornment effect must be Follow Part, Don't Move, Float, Spin, Sway, or Pulse" });
  }
  if (item.type !== "costume" && item.adornmentEffect != null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["adornmentEffect"], message: "Only adornments can use an adornment effect" });
  }
  if (item.type === "costume" && item.adornmentSlot === "wings" && item.adornmentEffect != null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["adornmentEffect"], message: "Wings adornments use automatic mirrored wing motion instead of a selectable effect" });
  }
  if (item.hideAboveHeadPart && (item.type !== "costume" || item.adornmentSlot !== "head")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["hideAboveHeadPart"], message: "Only Head adornments can hide the Above Head pet part" });
  }
  if (item.type !== "clearing") return;
  if (!clearingEquipmentSlots.includes(item.clearingSlot as typeof clearingEquipmentSlots[number])) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["clearingSlot"], message: "Clearing slot must be helmet, weapon, armor, boots, or charm" });
  }
  if (item.clearingSlot === "weapon" && item.clearingAttackStyle != null && !clearingAttackStyles.includes(item.clearingAttackStyle as typeof clearingAttackStyles[number])) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["clearingAttackStyle"], message: "Clearing weapon attack style is invalid" });
  }
  if (!Number.isInteger(item.starRarity) || (item.starRarity ?? 0) < 1 || (item.starRarity ?? 0) > 5) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["starRarity"], message: "Clearing star rarity must be from 1 through 5" });
  }
  for (const field of ["atkBoost", "defBoost", "healthBoost"] as const) {
    if ((item[field] ?? 0) < 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message: "Clearing stat bonuses cannot be negative" });
  }
});

export const updateShopItemSchema = baseInsertShopItemSchema.partial();

export const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export const updateUsernameSchema = z.object({
  username: z.string().min(3).max(20).regex(/^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)*$/, "Username can only contain letters, numbers, underscores, and periods (periods cannot be at the start or end)"),
});

export const updateProfilePicSchema = z.object({
  profileImage: z.string(),
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type LoginData = z.infer<typeof loginSchema>;
export type ShopItem = typeof shopItems.$inferSelect;
export type InsertShopItem = z.infer<typeof insertShopItemSchema>;
export type UserInventoryItem = typeof userInventory.$inferSelect;
export type UserClearingLoadout = typeof userClearingLoadouts.$inferSelect;
export type RewardBundle = typeof rewardBundles.$inferSelect;
export type RewardBundleItem = typeof rewardBundleItems.$inferSelect;
export type UserReward = typeof userRewards.$inferSelect;
export type RedeemCode = typeof redeemCodes.$inferSelect;
export type RedeemCodeRedemption = typeof redeemCodeRedemptions.$inferSelect;
export const supportMessages = pgTable("support_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull(),
  email: text("email").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const insertSupportMessageSchema = createInsertSchema(supportMessages).omit({ id: true, isRead: true, createdAt: true });
export type InsertSupportMessage = z.infer<typeof insertSupportMessageSchema>;
export type SupportMessage = typeof supportMessages.$inferSelect;

export const adminMessages = pgTable("admin_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type AdminMessage = typeof adminMessages.$inferSelect;

export const locationEnemies = pgTable("location_enemies", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  locationId: varchar("location_id").notNull(),
  name: text("name").notNull(),
  imageUrl: text("image_url"),
  isBoss: boolean("is_boss").notNull().default(false),
  isMiniBoss: boolean("is_mini_boss").notNull().default(false),
  archetype: text("archetype").notNull().default("balanced"),
  bossSpecialAttack: text("boss_special_attack"),
  coinReward: integer("coin_reward").notNull().default(0),
  caveTier: integer("cave_tier"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const enemyDrops = pgTable("enemy_drops", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  enemyId: varchar("enemy_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  dropRate: integer("drop_rate").notNull().default(10),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const badges = pgTable("badges", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  imageUrl: text("image_url").notNull(),
  dailyRewardCoins: integer("daily_reward_coins"),
  claimType: text("claim_type").notNull().default("daily"),
  badgePoints: integer("badge_points").notNull().default(0),
  rarity: text("rarity").notNull().default("common"),
  obtainDescription: text("obtain_description"),
  hidden: boolean("hidden").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const userBadges = pgTable("user_badges", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  badgeId: varchar("badge_id").notNull(),
  awardedAt: timestamp("awarded_at").notNull().default(sql`now()`),
});

export const badgeRewardClaims = pgTable("badge_reward_claims", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  badgeId: varchar("badge_id").notNull(),
  lastClaimedAt: timestamp("last_claimed_at").notNull().default(sql`now()`),
});

// Emblems are PvP-arena trophies awarded for ranked play (placeholder
// table: created/listed/deleted via admin only for now). Once the rank
// reward flow is built we'll add a `user_emblems` join — until then the
// table just holds the catalog of available emblems.
export const emblems = pgTable("emblems", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  imageUrl: text("image_url").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});
export type Emblem = typeof emblems.$inferSelect;

export const fishTemplateParts = pgTable("fish_template_parts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  fishItemId: varchar("fish_item_id").notNull(),
  partType: text("part_type").notNull(),
  imageUrl: text("image_url").notNull(),
  posX: integer("pos_x").notNull().default(100),
  posY: integer("pos_y").notNull().default(100),
  width: integer("width").notNull().default(200),
  height: integer("height").notNull().default(200),
  zIndex: integer("z_index").notNull().default(1),
});

export const pondFish = pgTable("pond_fish", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  locationId: varchar("location_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, (t) => [uniqueIndex("uq_pond_fish_location_item").on(t.locationId, t.shopItemId)]);

export const playerFishInventory = pgTable("player_fish_inventory", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  caughtAt: timestamp("caught_at").notNull().default(sql`now()`),
  inAquarium: boolean("in_aquarium").notNull().default(false),
  aquariumSlot: text("aquarium_slot").notNull().default("main"),
});

export const playerFishCatchLog = pgTable("player_fish_catch_log", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  firstCaughtAt: timestamp("first_caught_at").notNull().default(sql`now()`),
  rewardClaimed: boolean("reward_claimed").notNull().default(false),
});

export type PlayerFishCatchLog = typeof playerFishCatchLog.$inferSelect;

export const playerFishingEquipment = pgTable("player_fishing_equipment", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().unique(),
  poleInventoryId: varchar("pole_inventory_id"),
  baitInventoryId: varchar("bait_inventory_id"),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Durable, one-time authority boundary for a fishing cast. Hidden outcome and
// equipment snapshot fields are never returned before completion.
export const fishingAttempts = pgTable("fishing_attempts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  locationId: varchar("location_id").notNull(),
  worldId: varchar("world_id"),
  selectedFishId: varchar("selected_fish_id").notNull(),
  presentationRarity: integer("presentation_rarity").notNull(),
  catchRoll: real("catch_roll").notNull(),
  poleInventoryId: varchar("pole_inventory_id").notNull(),
  baitInventoryId: varchar("bait_inventory_id"),
  status: text("status").notNull().default("pending"),
  resultJson: jsonb("result_json"),
  expiresAt: timestamp("expires_at").notNull(),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, (t) => [
  uniqueIndex("uq_fishing_attempt_id_owner").on(t.id, t.userId),
]);

export const playerMarketListings = pgTable("player_market_listings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  sellerId: varchar("seller_id").notNull(),
  sellerName: text("seller_name").notNull(),
  inventoryId: varchar("inventory_id").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  itemName: text("item_name").notNull(),
  itemImageUrl: text("item_image_url"),
  itemType: text("item_type").notNull(),
  assetData: jsonb("asset_data").$type<Record<string, unknown> | null>(),
  price: integer("price").notNull(),
  status: text("status").notNull().default("active"),
  buyerId: varchar("buyer_id"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type PlayerMarketListing = typeof playerMarketListings.$inferSelect;

export const worldDecorItems = pgTable("world_decor_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  name: text("name").notNull(),
  imageUrl: text("image_url").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const worldDecorPlacements = pgTable("world_decor_placements", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  decorItemId: varchar("decor_item_id").notNull(),
  name: text("name").notNull(),
  imageUrl: text("image_url").notNull(),
  posX: real("pos_x").notNull().default(45),
  posY: real("pos_y").notNull().default(45),
  size: integer("size").notNull().default(100),
  flipped: boolean("flipped").notNull().default(false),
  message: text("message"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Legacy table retained for migration compatibility. Fish selling is now owned by Janson
// and the Fish Market UI; runtime routes/storage no longer read or mutate this table.
export const fishBarrels = pgTable("fish_barrels", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  posX: real("pos_x").notNull().default(50),
  posY: real("pos_y").notNull().default(50),
  size: integer("size").notNull().default(80),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type CoinPurchase = typeof coinPurchases.$inferSelect;
export type WorldLocation = typeof worldLocations.$inferSelect;
export type World = typeof worlds.$inferSelect;
export type WorldBuilding = typeof worldBuildings.$inferSelect;
export type GameSetting = typeof gameSettings.$inferSelect;
export type LocationObject = typeof locationObjects.$inferSelect;
export type PetTemplate = typeof petTemplates.$inferSelect;
export type PetTemplatePart = typeof petTemplateParts.$inferSelect;
export type LocationEnemy = typeof locationEnemies.$inferSelect;
export type EnemyDrop = typeof enemyDrops.$inferSelect;
export type Badge = typeof badges.$inferSelect;
export type UserBadge = typeof userBadges.$inferSelect;
export type FishTemplatePart = typeof fishTemplateParts.$inferSelect;
export type PondFish = typeof pondFish.$inferSelect;
export type PlayerFishInventory = typeof playerFishInventory.$inferSelect;
export type PlayerFishingEquipment = typeof playerFishingEquipment.$inferSelect;
export type WorldDecorItem = typeof worldDecorItems.$inferSelect;
export type WorldDecorPlacement = typeof worldDecorPlacements.$inferSelect;
export type FishBarrel = typeof fishBarrels.$inferSelect;

// ── PvP Arena ────────────────────────────────────────────────────────────────
export const pvpBattles = pgTable("pvp_battles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  opponentName: text("opponent_name").notNull(),
  opponentImageUrl: text("opponent_image_url"),
  opponentLevel: integer("opponent_level").notNull().default(1),
  opponentSkill: text("opponent_skill"),
  result: text("result").notNull(), // 'win' | 'loss'
  coinsEarned: integer("coins_earned").notNull().default(0),
  battlePointsDelta: integer("battle_points_delta").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const insertPvpBattleSchema = createInsertSchema(pvpBattles).omit({ id: true, createdAt: true });
export type InsertPvpBattle = z.infer<typeof insertPvpBattleSchema>;
export type PvpBattle = typeof pvpBattles.$inferSelect;

export const pvpBattleGroups = pgTable("pvp_battle_groups", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().unique(),
  petInventoryIds: text("pet_inventory_ids").array().notNull().default(sql`'{}'::text[]`),
  // Cached "power rating" of the saved team. Used to match players against
  // opponents within a safe range so smaller players don't get farmed.
  attackPower: integer("attack_power").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const insertPvpBattleGroupSchema = createInsertSchema(pvpBattleGroups).omit({ id: true, updatedAt: true });
export type InsertPvpBattleGroup = z.infer<typeof insertPvpBattleGroupSchema>;
export type PvpBattleGroup = typeof pvpBattleGroups.$inferSelect;

// One-time tokens issued by /api/pvp/start when a ticket is consumed. The
// matching /api/pvp/result call MUST present the token, and the row is
// deleted on use. This makes the result endpoint un-callable without first
// paying a ticket — i.e. you can't farm BP/coins by hitting /result directly.
export const pvpBattleTokens = pgTable("pvp_battle_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});
export type PvpBattleToken = typeof pvpBattleTokens.$inferSelect;

// ── World pet positions ──────────────────────────────────────────────────────
export const worldPetPositions = pgTable("world_pet_positions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  ownerUserId: varchar("owner_user_id").notNull(),
  posX: real("pos_x").notNull().default(50),
  posY: real("pos_y").notNull().default(75),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (t) => [uniqueIndex("world_pet_positions_world_owner_uidx").on(t.worldId, t.ownerUserId)]);

// ── Friendships ─────────────────────────────────────────────────────────────
export const friendships = pgTable("friendships", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  requesterId: varchar("requester_id").notNull(),
  receiverId: varchar("receiver_id").notNull(),
  status: text("status").notNull().default("pending"), // "pending" | "accepted"
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type Friendship = typeof friendships.$inferSelect;

// ── Notifications ────────────────────────────────────────────────────────────
export const notifications = pgTable("notifications", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  type: text("type").notNull(),
  message: text("message").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type Notification = typeof notifications.$inferSelect;

// ── Pet house positions ──────────────────────────────────────────────────────
export const petHousePositions = pgTable("pet_house_positions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  inventoryId: varchar("inventory_id").notNull(),
  posLeft: text("pos_left").notNull(),
  posTop: text("pos_top").notNull(),
  location: text("location").notNull().default("outside"),
  scalePct: integer("scale_pct").notNull().default(100),
  flipped: boolean("flipped").notNull().default(false),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (t) => [uniqueIndex("pet_house_positions_user_inv_uidx").on(t.userId, t.inventoryId)]);

export const petHouseVisitRewards = pgTable("pet_house_visit_rewards", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  visitorId: varchar("visitor_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  ownerId: varchar("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  petInventoryId: varchar("pet_inventory_id").notNull().references(() => userInventory.id, { onDelete: "cascade" }),
  claimDay: text("claim_day").notNull(),
  claimedAt: timestamp("claimed_at").notNull().default(sql`now()`),
}, (t) => [
  uniqueIndex("pet_house_visit_rewards_daily_uidx").on(t.visitorId, t.petInventoryId, t.claimDay),
]);

export type PetHouseVisitReward = typeof petHouseVisitRewards.$inferSelect;

// ── Enemy Database ────────────────────────────────────────────────────────────
export const enemies = pgTable("enemies", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  imageUrl: text("image_url"),
  atk: integer("atk").notNull().default(10),
  health: integer("health").notNull().default(100),
  isBoss: boolean("is_boss").notNull().default(false),
  archetype: text("archetype").notNull().default("balanced"),
  special1: text("special1"),
  special2: text("special2"),
  special3: text("special3"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const enemyParts = pgTable("enemy_parts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  enemyId: varchar("enemy_id").notNull(),
  partType: text("part_type").notNull(),
  imageUrl: text("image_url").notNull(),
  posX: integer("pos_x").notNull().default(100),
  posY: integer("pos_y").notNull().default(100),
  width: integer("width").notNull().default(200),
  height: integer("height").notNull().default(200),
  zIndex: integer("z_index").notNull().default(1),
});

export const insertEnemySchema = createInsertSchema(enemies).omit({ id: true, createdAt: true });
export type InsertEnemy = z.infer<typeof insertEnemySchema>;
export type Enemy = typeof enemies.$inferSelect;
export type EnemyPart = typeof enemyParts.$inferSelect;

// ── Keeper's Central Spawned Enemies ─────────────────────────────────────────
export const keepersCentralEnemies = pgTable("keepers_central_enemies", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  enemyId: varchar("enemy_id").notNull(),
  spawnX: real("spawn_x").notNull().default(50),
  spawnY: real("spawn_y").notNull().default(50),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type KeepersCentralEnemy = typeof keepersCentralEnemies.$inferSelect;

// ── Keeper's Central Doors ────────────────────────────────────────────────────
export const kcDoors = pgTable("kc_doors", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull().default("pet_world"),
  name: text("name").notNull().default("Door"),
  posX: real("pos_x").notNull().default(50),
  posY: real("pos_y").notNull().default(60),
  triggerRadius: integer("trigger_radius").notNull().default(6),
  bgUrl: text("bg_url"),
  isShop: boolean("is_shop").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const kcDoorDecorPlacements = pgTable("kc_door_decor_placements", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  doorId: varchar("door_id").notNull(),
  name: text("name").notNull(),
  imageUrl: text("image_url").notNull(),
  posX: real("pos_x").notNull().default(45),
  posY: real("pos_y").notNull().default(45),
  size: integer("size").notNull().default(100),
  flipped: boolean("flipped").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type KcDoor = typeof kcDoors.$inferSelect;
export type KcDoorDecorPlacement = typeof kcDoorDecorPlacements.$inferSelect;

// ── House Bundles ─────────────────────────────────────────────────────────────
export const houseBundles = pgTable("house_bundles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  shopImageUrl: text("shop_image_url"),
  bgImageUrl: text("bg_image_url"),
  price: integer("price").notNull().default(0),
  giftNotificationX: real("gift_notification_x").notNull().default(0.05),
  giftNotificationY: real("gift_notification_y").notNull().default(0.85),
  maxOutdoorPets: integer("max_outdoor_pets").notNull().default(6),
  maxOutdoorDecor: integer("max_outdoor_decor").notNull().default(8),
  exteriorEffects: jsonb("exterior_effects").$type<HouseInteriorEffect[]>().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const houseBundleBuildings = pgTable("house_bundle_buildings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  bundleId: varchar("bundle_id").notNull(),
  name: text("name").notNull().default("Building"),
  imageUrl: text("image_url").notNull(),
  posX: real("pos_x").notNull().default(50),
  posY: real("pos_y").notNull().default(50),
  width: integer("width").notNull().default(120),
  flippedX: boolean("flipped_x").notNull().default(false),
  interiorImageUrl: text("interior_image_url"),
  interiorEffects: jsonb("interior_effects").$type<HouseInteriorEffect[]>().notNull().default(sql`'[]'::jsonb`),
  interiorDarkness: integer("interior_darkness").notNull().default(0),
  buildingType: text("building_type").notNull().default("building"),
  size: text("size").notNull().default("medium"),
  leaveButtonX: real("leave_button_x").notNull().default(0.92),
  leaveButtonY: real("leave_button_y").notNull().default(0.06),
  maxPets: integer("max_pets"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Garden plots are bundle-authored outdoor scene features, not purchasable
// inventory items. Separate persistence prevents duplication of player
// inventory or accidental garden economy changes on bundle activation.
export const houseBundleGardenPlots = pgTable("house_bundle_garden_plots", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  bundleId: varchar("bundle_id").notNull().references(() => houseBundles.id, { onDelete: "cascade" }),
  xPct: real("x_pct").notNull().default(0.5),
  yPct: real("y_pct").notNull().default(0.5),
  size: integer("size").notNull().default(180),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, table => [
  index("house_bundle_garden_plots_bundle_idx").on(table.bundleId),
]);
export type HouseBundleGardenPlot = typeof houseBundleGardenPlots.$inferSelect;

// ── Home Bundle Included Decor / Objects ──────────────────────────────────────
// One catalog item per bundle row. Quantity changes are deliberate and player
// delivery is tracked separately so refreshes, relists, and Home switching are
// idempotent and never revoke already-owned copies.
export const houseBundleIncludedItems = pgTable("house_bundle_included_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  bundleId: varchar("bundle_id").notNull().references(() => houseBundles.id, { onDelete: "cascade" }),
  buildingId: varchar("building_id").references(() => houseBundleBuildings.id, { onDelete: "set null" }),
  itemType: text("item_type").notNull(),
  itemId: varchar("item_id").notNull(),
  quantity: integer("quantity").notNull().default(1),
  xPct: real("x_pct").notNull().default(0.5),
  yPct: real("y_pct").notNull().default(0.5),
  size: integer("size").notNull().default(250),
  flipped: boolean("flipped").notNull().default(false),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, (table) => ({
  bundleCatalogItemUnique: unique("house_bundle_included_items_bundle_type_item_key")
    .on(table.bundleId, table.itemType, table.itemId),
}));

export type HouseBundleIncludedItem = typeof houseBundleIncludedItems.$inferSelect;

// Shared capacity/type rules live outside the Drizzle schema so both client and
// server behavior use one source of truth.
export { BUILDING_SIZE_CAPACITY, type BuildingSize } from "./housing";

export type HouseBundle = typeof houseBundles.$inferSelect;
export type HouseBundleBuilding = typeof houseBundleBuildings.$inferSelect;

// ── Home Decor Items ──────────────────────────────────────────────────────────
export const homeDecorItems = pgTable("home_decor_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  imageUrl: text("image_url"),
  price: integer("price").notNull().default(0),
  homeSceneSize: integer("home_scene_size").notNull().default(250),
  homeEffect: text("home_effect"),
  homeEffectX: real("home_effect_x").notNull().default(0.5),
  homeEffectY: real("home_effect_y").notNull().default(0.5),
  homeEffectSize: integer("home_effect_size").notNull().default(40),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type HomeDecorItem = typeof homeDecorItems.$inferSelect;

// ── User House Bundles (ownership) ────────────────────────────────────────────
export const userHouseBundles = pgTable("user_house_bundles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  bundleId: varchar("bundle_id").notNull(),
  outdoorLightingMode: text("outdoor_lighting_mode").notNull().default("auto"),
  offInteriorEffectIds: jsonb("off_interior_effect_ids").$type<Record<string, string[]>>().notNull().default(sql`'{}'::jsonb`),
  purchasedAt: timestamp("purchased_at").notNull().default(sql`now()`),
});

export type UserHouseBundle = typeof userHouseBundles.$inferSelect;

// Delivery ledger for Home Bundle included items. grantedQuantity is monotonic:
// decreasing an Admin bundle quantity never takes items away, and re-opening a
// Home cannot grant the same entitlement twice.
export const userHouseBundleItemGrants = pgTable("user_house_bundle_item_grants", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  includedItemId: varchar("included_item_id").notNull().references(() => houseBundleIncludedItems.id, { onDelete: "cascade" }),
  grantedQuantity: integer("granted_quantity").notNull().default(0),
  grantedAt: timestamp("granted_at").notNull().default(sql`now()`),
  templateAppliedAt: timestamp("template_applied_at"),
}, (table) => ({
  userIncludedItemUnique: unique("user_house_bundle_item_grants_user_item_key")
    .on(table.userId, table.includedItemId),
}));

export type UserHouseBundleItemGrant = typeof userHouseBundleItemGrants.$inferSelect;

// ── Location House Bundles (shop stock) ───────────────────────────────────────
export const locationHouseBundles = pgTable("location_house_bundles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  locationId: varchar("location_id").notNull(),
  bundleId: varchar("bundle_id").notNull(),
});

export type LocationHouseBundle = typeof locationHouseBundles.$inferSelect;

// ── Location Home Decor (shop stock) ──────────────────────────────────────────
export const locationHomeDecor = pgTable("location_home_decor", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  locationId: varchar("location_id").notNull(),
  decorId: varchar("decor_id").notNull(),
});

export type LocationHomeDecor = typeof locationHomeDecor.$inferSelect;

// ── Player Home Decor Inventory ───────────────────────────────────────────────
export const userHomeDecorInventory = pgTable("user_home_decor_inventory", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  decorItemId: varchar("decor_item_id").notNull(),
  quantity: integer("quantity").notNull().default(1),
});

export type UserHomeDecorInventory = typeof userHomeDecorInventory.$inferSelect;

// ── Placed Home Decor (on canvas) ─────────────────────────────────────────────
export const placedHomeDecor = pgTable("placed_home_decor", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  decorItemId: varchar("decor_item_id").notNull(),
  xPct: real("x_pct").notNull().default(0.5),
  yPct: real("y_pct").notNull().default(0.5),
  size: integer("size").notNull().default(250),
  flipped: boolean("flipped").notNull().default(false),
  effectEnabled: boolean("effect_enabled").notNull().default(false),
  location: varchar("location").notNull().default("outside"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type PlacedHomeDecor = typeof placedHomeDecor.$inferSelect;

// ── Player Gifts ──────────────────────────────────────────────────────────────
export const gifts = pgTable("gifts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  senderId: varchar("sender_id").notNull(),
  receiverId: varchar("receiver_id").notNull(),
  message: text("message"),
  coinAmount: integer("coin_amount").notNull().default(0),
  itemType: text("item_type"), // null (coins only) | 'shop_item' | 'decor'
  shopItemId: varchar("shop_item_id"),           // shopItems.id — for re-adding to receiver
  shopItemInventoryId: varchar("shop_item_inventory_id"), // userInventory.id — sender's slot
  decorItemId: varchar("decor_item_id"),          // homeDecorItems.id
  itemQuantity: integer("item_quantity").notNull().default(1),
  itemName: text("item_name"),
  itemImageUrl: text("item_image_url"),
  status: text("status").notNull().default("pending"), // 'pending' | 'accepted'
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  expiresAt: timestamp("expires_at"), // null = never expires; set to 30 days from creation for system gifts
});

export type Gift = typeof gifts.$inferSelect;

// ── Deleted Account Email Cooldown ────────────────────────────────────────────
export const deletedAccounts = pgTable("deleted_accounts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull(),
  deletedAt: timestamp("deleted_at").notNull().default(sql`now()`),
});

export type DeletedAccount = typeof deletedAccounts.$inferSelect;

// ── World Chat ────────────────────────────────────────────────────────────────
export const worldChatMessages = pgTable("world_chat_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  username: varchar("username").notNull(),
  profileImage: text("profile_image"),
  message: text("message").notNull(),
  isBot: boolean("is_bot").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type WorldChatMessage = typeof worldChatMessages.$inferSelect;

// ── Veridian Watcher Quotes ───────────────────────────────────────────────────
export const veridianWatcherQuotes = pgTable("veridian_watcher_quotes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  message: text("message").notNull(),
  addedBy: varchar("added_by"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type VeridianWatcherQuote = typeof veridianWatcherQuotes.$inferSelect;

// ── Founders ──────────────────────────────────────────────────────────────────
// Curated list of names shown on the public Founders page as a thank-you to
// people who supported the artist and made the game possible. Maintained
// exclusively by admins (see /api/founders endpoints). Stored as freeform
// text so an admin can write the name however they want — display name,
// real name, handle, etc. — without coupling to the user table.
export const founders = pgTable("founders", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: varchar("name", { length: 120 }).notNull(),
  addedBy: varchar("added_by"),
  tier: varchar("tier", { length: 12 }),
  userId: varchar("user_id"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type Founder = typeof founders.$inferSelect;

// ── Purchase Monthly Progress ─────────────────────────────────────────────────
export const purchaseMonthlyProgress = pgTable("purchase_monthly_progress", {
  userId: varchar("user_id").notNull(),
  monthYear: varchar("month_year", { length: 7 }).notNull(),
  points: integer("points").notNull().default(0),
});

// ── Purchase Milestone Claims ─────────────────────────────────────────────────
export const purchaseMilestoneClaims = pgTable("purchase_milestone_claims", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  milestonePoints: integer("milestone_points").notNull(),
  monthYear: varchar("month_year", { length: 7 }).notNull(),
  claimedAt: timestamp("claimed_at").notNull().default(sql`now()`),
}, (table) => ({
  playerMilestoneCycleUnique: unique("purchase_milestone_claims_user_id_milestone_points_month_year_key")
    .on(table.userId, table.milestonePoints, table.monthYear),
}));

// ── Purchase Milestone Rewards (admin-configured) ─────────────────────────────
export const purchaseMilestoneRewards = pgTable("purchase_milestone_rewards", {
  milestonePoints: integer("milestone_points").primaryKey(),
  rewardCoins: integer("reward_coins").default(0),
  rewardItemId: varchar("reward_item_id"),
  rewardItemName: varchar("reward_item_name"),
  rewardItemImageUrl: varchar("reward_item_image_url"),
  rewardLabel: varchar("reward_label", { length: 120 }),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// ── Chat Filter Words ─────────────────────────────────────────────────────────
export const chatFilterWords = pgTable("chat_filter_words", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  word: varchar("word", { length: 100 }).notNull().unique(),
  addedBy: varchar("added_by"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export type ChatFilterWord = typeof chatFilterWords.$inferSelect;

// ── Runtime-managed tables ────────────────────────────────────────────────────
// These tables are created at boot via raw `CREATE TABLE IF NOT EXISTS` in
// server/index.ts (session by connect-pg-simple, the others by ad-hoc
// migrations). They are declared here ONLY so drizzle-kit push doesn't see
// them as "untracked" and offer to drop them on every deploy. Don't query
// these via the drizzle client — use the existing raw-sql helpers instead.

export const session = pgTable("session", {
  sid: varchar("sid").primaryKey(),
  sess: text("sess").notNull(),
  expire: timestamp("expire", { precision: 6 }).notNull(),
});

export const mediaBlobs = pgTable("media_blobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  mimeType: text("mime_type").notNull(),
  data: text("data").notNull(),
  createdAt: timestamp("created_at").default(sql`now()`),
});

export const appMigrations = pgTable("app_migrations", {
  key: text("key").primaryKey(),
  runAt: timestamp("run_at").notNull().default(sql`now()`),
});

export const dailyLoginRewards = pgTable("daily_login_rewards", {
  dayNumber: integer("day_number").primaryKey(),
  coinAmount: integer("coin_amount").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const dailyLoginRewardItems = pgTable("daily_login_reward_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  dayNumber: integer("day_number").notNull(),
  shopItemId: varchar("shop_item_id").notNull(),
  quantity: integer("quantity").notNull().default(1),
});

export const playerDailyLoginClaims = pgTable("player_daily_login_claims", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  cycleNumber: integer("cycle_number").notNull().default(0),
  dayNumber: integer("day_number").notNull(),
  claimedAt: timestamp("claimed_at").notNull().default(sql`now()`),
});

export const dailyQuests = pgTable("daily_quests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  questKey: text("quest_key").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  targetCount: integer("target_count").notNull().default(1),
  coinReward: integer("coin_reward").notNull().default(0),
  rewardItemId: varchar("reward_item_id"),
  isActive: boolean("is_active").notNull().default(true),
});

export const userDailyQuestProgress = pgTable("user_daily_quest_progress", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  questKey: text("quest_key").notNull(),
  questDate: text("quest_date").notNull(),
  progress: integer("progress").notNull().default(0),
  completed: boolean("completed").notNull().default(false),
  rewardClaimed: boolean("reward_claimed").notNull().default(false),
});

export const userQuestLogState = pgTable("user_quest_log_state", {
  userId: varchar("user_id").primaryKey(),
  lastOpenedDate: text("last_opened_date"),
  hasUnseenCompletion: boolean("has_unseen_completion").notNull().default(false),
});

export type DailyQuest = typeof dailyQuests.$inferSelect;
export type UserDailyQuestProgress = typeof userDailyQuestProgress.$inferSelect;

// Runtime table — managed by raw SQL in server/index.ts.
// Declared here so drizzle-kit treats it as tracked.
export const moltenBlocksDropItems = pgTable("molten_blocks_drop_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  shopItemId: varchar("shop_item_id").notNull(),
  rarity: varchar("rarity", { length: 16 }).notNull().default("common"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Runtime table — managed by raw SQL in server/index.ts.
// Declared here so drizzle-kit treats it as tracked.
// Per-(user, world) fishing points. Starts empty: only catches made after this
// feature shipped accrue points, so old catches are never counted.
export const fishingLeaderboard = pgTable("fishing_leaderboard", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  worldId: varchar("world_id").notNull(),
  points: integer("points").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});


// Pet Park is independent of legacy Keeper's Central world data.
// All server mutations remain disabled until a later audited service/API PR.
// Park-only presence. The scene read refreshes at most every two minutes;
// this is not a global online status or an earnings/eligibility flag.
export const petParkPresence = pgTable("pet_park_presence", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  lastSeenAt: timestamp("last_seen_at").notNull().default(sql`now()`),
});

export const petParkSettings = pgTable("pet_park_settings", {
  id: varchar("id").primaryKey().default("main"),
  enabledForPlayers: boolean("enabled_for_players").notNull().default(false),
  enabledForModerators: boolean("enabled_for_moderators").notNull().default(false),
  backgroundUrl: text("background_url"), // Legacy uploads retained, no longer used as park terrain.
  groundLevel: integer("ground_level").notNull().default(1),
  groundTheme: text("ground_theme").notNull().default("grass"),
  coinsPerHour: integer("coins_per_hour").notNull().default(0),
  essencePerHour: integer("essence_per_hour").notNull().default(0),
  petXpPerHour: integer("pet_xp_per_hour").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const petParkSceneItems = pgTable("pet_park_scene_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  kind: text("kind").notNull(), // decor | sleep_spot | effect | terrain | mini_pet
  miniPetId: varchar("mini_pet_id").references(() => shopItems.id, { onDelete: "cascade" }),
  idleAnimation: text("idle_animation").$type<import("./miniPet").MiniPetAnimation>(),
  effectType: text("effect_type"), // waterfall_mist | water_ripple | water_shimmer
  effectColor: text("effect_color"), // Optional #RRGGBB for standalone colored lights
  // Tagged decor is a refill station; visual depth and placement are unchanged.
  isWaterSource: boolean("is_water_source").notNull().default(false),
  decorSurface: text("decor_surface").$type<DecorSurface>().notNull().default("barrier"),
  imageUrl: text("image_url"),
  // Optional player-tappable alternate artwork for gates and similar decor.
  tapImageUrl: text("tap_image_url"),
  // Only copied artwork, tap artwork and attached effects are linked.
  // Each duplicated scene item still owns its own size, flip, position and depth.
  appearanceGroupId: varchar("appearance_group_id"),
  decorEffects: jsonb("decor_effects").$type<ParkDecorEffect[]>().notNull().default(sql`'[]'::jsonb`),
  xPct: real("x_pct").notNull().default(0.5),
  yPct: real("y_pct").notNull().default(0.5),
  size: integer("size").notNull().default(100),
  flipped: boolean("flipped").notNull().default(false),
  layer: integer("layer").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Garden uses existing catalog and marketplace inventory identities.
// A single crop definition owns stage artwork; seed/fruit are ordinary
// shop_items, not a second item catalog.
export const gardenCrops = pgTable("garden_crops", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  seedItemId: varchar("seed_item_id").notNull().references(() => shopItems.id, { onDelete: "restrict" }),
  fruitItemId: varchar("fruit_item_id").notNull().references(() => shopItems.id, { onDelete: "restrict" }),
  plantedImageUrl: text("planted_image_url"),
  seedlingImageUrl: text("seedling_image_url"),
  partialImageUrl: text("partial_image_url"),
  grownImageUrl: text("grown_image_url"),
  pickedImageUrl: text("picked_image_url"),
  stagePlacements: jsonb("stage_placements").$type<GardenStagePlacements>().notNull().default(sql`'{}'::jsonb`),
  plantedDrops: integer("planted_drops").notNull().default(10),
  seedlingDrops: integer("seedling_drops").notNull().default(10),
  partialDrops: integer("partial_drops").notNull().default(10),
  grownDrops: integer("grown_drops").notNull().default(10),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, table => [
  uniqueIndex("garden_crops_seed_unique").on(table.seedItemId),
  uniqueIndex("garden_crops_fruit_unique").on(table.fruitItemId),
]);

// Player-private growth on a shared, admin-placed garden diamond. The state
// and inventory updates MUST happen inside one locked server transaction.
export const gardenPlayerPlots = pgTable("garden_player_plots", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  plotItemId: varchar("plot_item_id").notNull().references(() => petParkSceneItems.id, { onDelete: "cascade" }),
  cropId: varchar("crop_id").references(() => gardenCrops.id, { onDelete: "restrict" }),
  phase: text("phase").notNull().default("empty"),
  waterApplied: integer("water_applied").notNull().default(0),
  harvestReady: boolean("harvest_ready").notNull().default(false),
  pickedUntil: timestamp("picked_until"),
  // Independent natural-growth clock; watering does not restart the hour.
  passiveGrowthAt: timestamp("passive_growth_at"),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, table => [uniqueIndex("garden_player_plot_unique").on(table.userId, table.plotItemId)]);

// One durable receipt per signed-in player's request ID. A retried mobile
// mutation returns the committed result without another seed debit, water
// charge or fruit credit. The inventory ID is intentionally not a foreign key:
// consuming the final seed may remove that inventory row.
export const gardenActionReceipts = pgTable("garden_action_receipts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestId: varchar("request_id").notNull(),
  plotItemId: varchar("plot_item_id").notNull().references(() => petParkSceneItems.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  inventoryId: varchar("inventory_id").notNull(),
  result: jsonb("result").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, table => [uniqueIndex("garden_action_receipts_owner_request_uidx").on(table.userId, table.requestId)]);

export const petParkBuildings = pgTable("pet_park_buildings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull().default("Building"),
  imageUrl: text("image_url").notNull(),
  interiorImageUrl: text("interior_image_url"),
  nightInteriorImageUrl: text("night_interior_image_url"),
  xPct: real("x_pct").notNull().default(0.5),
  yPct: real("y_pct").notNull().default(0.5),
  size: integer("size").notNull().default(120),
  flipped: boolean("flipped").notNull().default(false),
  layer: integer("layer").notNull().default(0),
  maxPets: integer("max_pets").notNull().default(10),
  exteriorEffects: jsonb("exterior_effects").$type<ParkDecorEffect[]>().notNull().default(sql`'[]'::jsonb`),
  interiorEffects: jsonb("interior_effects").$type<ParkInteriorEffect[]>().notNull().default(sql`'[]'::jsonb`),
  isShop: boolean("is_shop").notNull().default(false),
  shopItemIds: jsonb("shop_item_ids").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  shopItemPlacements: jsonb("shop_item_placements").$type<import("./petParkShopPlacements").ParkShopPlacement[]>().notNull().default(sql`'[]'::jsonb`),
  // Same ambience scale as Pet Home. Existing rooms receive soft darkness.
  interiorDarkness: integer("interior_darkness").notNull().default(35),
  // Null keeps an existing room's original appearance at all times of day.
  interiorNightDarkness: integer("interior_night_darkness"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const petParkPlayerSlots = pgTable("pet_park_player_slots", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  unlockedSlots: integer("unlocked_slots").notNull().default(1),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export const petParkDeposits = pgTable("pet_park_deposits", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  petInventoryId: varchar("pet_inventory_id").notNull().references(() => userInventory.id, { onDelete: "cascade" }),
  slotNumber: integer("slot_number").notNull(),
  // Legacy deposits remain visible; new deposits explicitly start in idle slots.
  // Public visibility NEVER controls checkpoint or reward-claim accrual.
  showInPark: boolean("show_in_park").notNull().default(true),
  parkXPct: real("park_x_pct"),
  parkYPct: real("park_y_pct"),
  buildingId: varchar("building_id").references(() => petParkBuildings.id, { onDelete: "set null" }),
  roomEffectId: varchar("room_effect_id"),
  interiorXPct: real("interior_x_pct").notNull().default(0.5),
  interiorYPct: real("interior_y_pct").notNull().default(0.72),
  pose: text("pose").notNull().default("idle"),
  checkpointAt: timestamp("checkpoint_at").notNull().default(sql`now()`),
  pausedAt: timestamp("paused_at"),
  pausedDurationMs: integer("paused_duration_ms").notNull().default(0),
  withdrawnAt: timestamp("withdrawn_at"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, (t) => [
  uniqueIndex("pet_park_deposits_slot_active_uidx").on(t.userId, t.slotNumber).where(sql`${t.withdrawnAt} IS NULL`),
  uniqueIndex("pet_park_deposits_pet_active_uidx").on(t.petInventoryId).where(sql`${t.withdrawnAt} IS NULL`),
  index("pet_park_deposits_building_active_idx").on(t.buildingId, t.roomEffectId).where(sql`${t.withdrawnAt} IS NULL AND ${t.buildingId} IS NOT NULL`),
]);

export const petParkRewardClaims = pgTable("pet_park_reward_claims", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  depositId: varchar("deposit_id").notNull().references(() => petParkDeposits.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  intervalStartAt: timestamp("interval_start_at").notNull(),
  intervalEndAt: timestamp("interval_end_at").notNull(),
  earnedDurationMs: integer("earned_duration_ms").notNull(),
  coins: integer("coins").notNull().default(0),
  essence: integer("essence").notNull().default(0),
  petXp: integer("pet_xp").notNull().default(0),
  claimedAt: timestamp("claimed_at").notNull().default(sql`now()`),
}, (t) => [uniqueIndex("pet_park_claim_interval_uidx").on(t.depositId, t.intervalStartAt, t.intervalEndAt)]);

// Independent admin-only 2.5D world drafts. Existing maps and Pet Park use
// their original tables; no publication switch or player data lives here.
export const worldSceneDrafts = pgTable("world_scene_drafts", {
  worldId: text("world_id").primaryKey(),
  groundLevel: integer("ground_level").notNull().default(1),
  groundTheme: text("ground_theme").notNull().default("grass"),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

/** Per-world live selector: false by default, reversible, never copies legacy content. */
export const worldScenePublications = pgTable("world_scene_publications", {
  worldId: text("world_id").primaryKey(),
  active: boolean("active").notNull().default(false),
  /** First Save & Set Live grants the ability to switch back to this scene. */
  firstEnabledAt: timestamp("first_enabled_at"),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

/** Private World Editor content. Pet Park and live world state remain separate. */
export const worldSceneAssets = pgTable("world_scene_assets", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  kind: text("kind").notNull(),
  name: text("name").notNull(),
  imageUrl: text("image_url").notNull(),
  tapImageUrl: text("tap_image_url"),
  interiorImageUrl: text("interior_image_url"),
  nightInteriorImageUrl: text("night_interior_image_url"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const worldScenePlacements = pgTable("world_scene_placements", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  kind: text("kind").notNull(),
  assetId: varchar("asset_id"),
  npcId: varchar("npc_id").references(() => shopItems.id, { onDelete: "cascade" }),
  miniPetId: varchar("mini_pet_id").references(() => shopItems.id, { onDelete: "cascade" }),
  idleAnimation: text("idle_animation").$type<import("./miniPet").MiniPetAnimation>(),
  effectType: text("effect_type"),
  effectColor: text("effect_color"), // Optional #RRGGBB for standalone colored lights
  interiorDarkness: integer("interior_darkness").notNull().default(35),
  interiorNightDarkness: integer("interior_night_darkness"),
  terrainKey: text("terrain_key"),
  xPct: real("x_pct").notNull().default(0.5),
  yPct: real("y_pct").notNull().default(0.5),
  size: integer("size").notNull().default(100),
  flipped: boolean("flipped").notNull().default(false),
  rotation: integer("rotation").notNull().default(0),
  layer: integer("layer").notNull().default(0),
  decorEffects: jsonb("decor_effects").$type<ParkDecorEffect[]>().notNull().default(sql`'[]'::jsonb`),
  isWaterSource: boolean("is_water_source").notNull().default(false),
  decorSurface: text("decor_surface").$type<WorldDecorSurface>().notNull().default("barrier"),
  isShop: boolean("is_shop").notNull().default(false),
  // Optional original world page reuse; never changes the original location.
  legacyLocationId: varchar("legacy_location_id").references(() => worldLocations.id, { onDelete: "set null" }),
  shopItemIds: jsonb("shop_item_ids").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  shopItemPlacements: jsonb("shop_item_placements").$type<import("./petParkShopPlacements").ParkShopPlacement[]>().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Bank identity is the placed building, not its artwork or name. Accounts
// and action receipts are player-owned and must outlive scene geometry edits.
export const worldBanks = pgTable("world_banks", {
  buildingId: varchar("building_id").primaryKey(),
  worldId: text("world_id").notNull(),
  accountOpeningPrice: integer("account_opening_price").notNull().default(100),
  lockBoxPrice: integer("lock_box_price").notNull().default(100),
  lockBoxCount: integer("lock_box_count").notNull().default(12),
  bankerNpcId: varchar("banker_npc_id").references(() => shopItems.id, { onDelete: "set null" }),
  revision: integer("revision").notNull().default(1),
}, t => [foreignKey({ columns: [t.buildingId, t.worldId], foreignColumns: [worldScenePlacements.id, worldScenePlacements.worldId], name: "world_banks_building_fk" }).onDelete("cascade")]);

export const worldBankAccounts = pgTable("world_bank_accounts", {
  buildingId: varchar("building_id").notNull().references(() => worldBanks.buildingId, { onDelete: "restrict" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  balance: integer("balance").notNull().default(0),
  openingFee: integer("opening_fee").notNull(),
  openedAt: timestamp("opened_at").notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.buildingId, t.userId] }), index("world_bank_accounts_user_idx").on(t.userId)]);

export const worldBankTransfers = pgTable("world_bank_transfers", {
  userId: varchar("user_id").notNull(),
  actionId: varchar("action_id").notNull(),
  buildingId: varchar("building_id").notNull(),
  kind: text("kind").$type<"deposit" | "withdraw">().notNull(),
  amount: integer("amount").notNull(),
  resultingCoins: integer("resulting_coins").notNull(),
  resultingBalance: integer("resulting_balance").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.userId, t.actionId] }),
  foreignKey({ columns: [t.buildingId, t.userId], foreignColumns: [worldBankAccounts.buildingId, worldBankAccounts.userId], name: "world_bank_transfers_account_fk" }).onDelete("cascade")]);

// Each member can own the same numbered boxes independently of other players.
export const worldBankLockBoxes = pgTable("world_bank_lock_boxes", {
  buildingId: varchar("building_id").notNull(),
  userId: varchar("user_id").notNull(),
  number: integer("number").notNull(),
  pricePaid: integer("price_paid").notNull(),
  purchasedAt: timestamp("purchased_at").notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.buildingId, t.userId, t.number] }),
  foreignKey({ columns: [t.buildingId, t.userId], foreignColumns: [worldBankAccounts.buildingId, worldBankAccounts.userId], name: "world_bank_boxes_account_fk" }).onDelete("cascade")]);

// The original physical row is held under a private, non-player custody ID.
export const worldBankLockBoxSlots = pgTable("world_bank_lock_box_slots", {
  id: varchar("id").primaryKey(),
  buildingId: varchar("building_id").notNull(),
  userId: varchar("user_id").notNull(),
  number: integer("number").notNull(),
  slot: integer("slot").notNull(),
  inventoryId: varchar("inventory_id").references(() => userInventory.id, { onDelete: "restrict" }).unique(),
  fishId: varchar("fish_id").references(() => playerFishInventory.id, { onDelete: "restrict" }).unique(),
  decorId: varchar("decor_id").references(() => userHomeDecorInventory.id, { onDelete: "restrict" }).unique(),
  shopItemId: varchar("shop_item_id").references(() => shopItems.id, { onDelete: "restrict" }),
  decorItemId: varchar("decor_item_id").references(() => homeDecorItems.id, { onDelete: "restrict" }),
}, t => [unique("world_bank_box_slot_unique").on(t.buildingId, t.userId, t.number, t.slot),
  foreignKey({ columns: [t.buildingId, t.userId, t.number], foreignColumns: [worldBankLockBoxes.buildingId, worldBankLockBoxes.userId, worldBankLockBoxes.number], name: "world_bank_slots_box_fk" }).onDelete("cascade")]);

export const worldBankLockBoxReceipts = pgTable("world_bank_lock_box_receipts", {
  userId: varchar("user_id").notNull(),
  actionId: varchar("action_id").notNull(),
  buildingId: varchar("building_id").notNull(),
  number: integer("number").notNull(),
  kind: text("kind").notNull(),
  itemId: varchar("item_id").notNull(),
  source: text("source"),
}, t => [primaryKey({ columns: [t.userId, t.actionId] }),
  foreignKey({ columns: [t.buildingId, t.userId, t.number], foreignColumns: [worldBankLockBoxes.buildingId, worldBankLockBoxes.userId, worldBankLockBoxes.number], name: "world_bank_box_receipt_fk" }).onDelete("cascade")]);

export const worldSceneInteriorItems = pgTable("world_scene_interior_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  buildingId: varchar("building_id").notNull(),
  kind: text("kind").notNull(),
  assetId: varchar("asset_id"),
  effectType: text("effect_type"),
  effectColor: text("effect_color"),
  xPct: real("x_pct").notNull().default(0.5),
  yPct: real("y_pct").notNull().default(0.5),
  size: integer("size").notNull().default(100),
  flipped: boolean("flipped").notNull().default(false),
  rotation: integer("rotation").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

/** Private per-world growing state. Existing crop catalog and player inventory are shared. */
export const worldGardenPlayerPlots = pgTable("world_garden_player_plots", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  plotItemId: varchar("plot_item_id").notNull(),
  cropId: varchar("crop_id").references(() => gardenCrops.id, { onDelete: "restrict" }),
  phase: text("phase").notNull().default("empty"),
  waterApplied: integer("water_applied").notNull().default(0),
  harvestReady: boolean("harvest_ready").notNull().default(false),
  pickedUntil: timestamp("picked_until"),
  passiveGrowthAt: timestamp("passive_growth_at"),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, table => [uniqueIndex("world_garden_player_plot_unique").on(table.userId, table.worldId, table.plotItemId)]);

export const worldGardenActionReceipts = pgTable("world_garden_action_receipts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  worldId: text("world_id").notNull(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestId: varchar("request_id").notNull(),
  plotItemId: varchar("plot_item_id").notNull(),
  action: text("action").notNull(),
  inventoryId: varchar("inventory_id").notNull(),
  result: jsonb("result").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, table => [uniqueIndex("world_garden_action_owner_request_uidx").on(table.userId, table.requestId)]);
