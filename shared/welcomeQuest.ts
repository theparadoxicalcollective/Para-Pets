/** A versioned, account-owned onboarding flow. Transient arrow/menu state is
 * deliberately not persisted; the next meaningful action is reconstructed. */
export const WELCOME_QUEST_CONFIG_KEY = "welcome-quest:v1:starting-pets";
export const welcomeQuestPlayerKey = (userId: string) => "welcome-quest:v1:player:" + userId;
export const WELCOME_QUEST_STAGES = ["welcome", "choose", "avatar", "travel", "hatchery", "equip", "farewell", "complete"] as const;
export type WelcomeQuestStage = typeof WELCOME_QUEST_STAGES[number];
export type WelcomeQuestProgress = {
  stage: WelcomeQuestStage;
  starterInventoryId: string | null;
  avatarRevision: number | null;
};
export type WelcomeStarterPet = {
  id: string; name: string; eggImageUrl: string | null; hatchedImageUrl: string | null;
  imageUrl: string | null; rarity: number | null; hatchTime: number | null;
};
export type WelcomeQuestView = {
  progress: WelcomeQuestProgress | null;
  choices: WelcomeStarterPet[];
  hatcheryId: string | null;
  rewardId: string | null;
  rewardClaimed: boolean;
  watcher: { name: string; imageUrl: string | null } | null;
};
export function parseWelcomeStarterIds(value: unknown): string[] | null {
  return Array.isArray(value) && value.length === 3 && value.every((id): id is string =>
    typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) && new Set(value).size === 3 ? value : null;
}
export function isWelcomeStarter(pet: WelcomeStarterPet & { type: string }): boolean {
  return pet.type === "pet" && Number.isFinite(pet.hatchTime) && (pet.hatchTime ?? 0) > 0 &&
    !!(pet.eggImageUrl || pet.imageUrl) && !!(pet.hatchedImageUrl || pet.imageUrl);
}
export function parseWelcomeQuestProgress(value: unknown): WelcomeQuestProgress | null {
  if (!value || typeof value !== "object") return null;
  const p = value as WelcomeQuestProgress;
  if (!WELCOME_QUEST_STAGES.includes(p.stage) ||
      (p.starterInventoryId !== null && typeof p.starterInventoryId !== "string") ||
      (p.avatarRevision !== null && !Number.isInteger(p.avatarRevision))) return null;
  if (["avatar","travel","hatchery","equip","farewell","complete"].includes(p.stage) && !p.starterInventoryId) return null;
  return p;
}
export function resumeWelcomeQuest(p: WelcomeQuestProgress, facts: {
  avatarRevision: number | null; hatched: boolean; equipped: boolean;
}): WelcomeQuestProgress {
  if (p.stage === "avatar" && facts.avatarRevision !== null &&
    (p.avatarRevision === null || facts.avatarRevision > p.avatarRevision)) return { ...p, stage: "travel" };
  if (p.stage === "hatchery" && facts.hatched) return { ...p, stage: "equip" };
  if (p.stage === "equip" && facts.hatched && facts.equipped) return { ...p, stage: "farewell" };
  return p;
}
