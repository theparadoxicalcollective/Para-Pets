/** Garden configuration and progression shared by server, Admin Realm and Pet Park.
 * All quantities are measured in individual water drops. The server owns
 * transitions, inventory deductions and both harvests.
 */
export const GARDEN_WATER_CAPACITY = 100;
/** Maximum drops poured by one tool tap; never cross a crop stage boundary. */
export const GARDEN_WATER_POUR_DROPS = 10;
/** UI and server use the same eligibility rule for a refillable inventory
 * row. An unopened container (NULL charges) is already full, not empty. */
export function gardenItemNeedsRefill(item: {
  isRefillable?: boolean | null;
  isListed?: boolean | null;
  quantity?: number | null;
  gardenWaterLeft?: number | null;
}): boolean {
  // Admin's explicit Refillable flag authorizes use at water sources.
  // Item type and special effects remain unchanged by refilling.
  return item.isRefillable === true && item.isListed !== true &&
    (item.quantity ?? 1) > 0 &&
    Number.isInteger(item.gardenWaterLeft ?? GARDEN_WATER_CAPACITY) &&
    (item.gardenWaterLeft ?? GARDEN_WATER_CAPACITY) >= 0 &&
    (item.gardenWaterLeft ?? GARDEN_WATER_CAPACITY) < GARDEN_WATER_CAPACITY;
}


// Legacy saves may still carry this final-harvest deadline. New crops never set one.
export const GARDEN_PICKED_COOLDOWN_MS = 30_000;
export const GARDEN_HARVEST_COUNTS = [1, 2, 3] as const;
export const GARDEN_PHASES = [
  { key: "planted", label: "Planted seed", waterLabel: "Drops to seedling" },
  { key: "seedling", label: "Seedling", waterLabel: "Drops to partial growth" },
  { key: "partial", label: "Partially grown", waterLabel: "Drops to full growth" },
  { key: "grown", label: "Fully grown", waterLabel: "Drops to regrow after first harvest" },
  { key: "picked", label: "Picked", waterLabel: "" },
] as const;
export type GardenPhase = typeof GARDEN_PHASES[number]["key"];
/** Each crop growth image has an independent plot-relative placement.
 * x/y are offsets measured in plot-width units; scale is a multiplier of
 * the plot width. Admin preview and player renderer share this contract. */
export type GardenStagePlacement = { x: number; y: number; scale: number };
export type GardenStagePlacements = Partial<Record<GardenPhase, GardenStagePlacement>>;
export const DEFAULT_GARDEN_STAGE_PLACEMENT: GardenStagePlacement = { x: 0, y: 0, scale: 0.55 };
export const GARDEN_PLACEMENT_MIN_SCALE = 0.15;
export const GARDEN_PLACEMENT_MAX_SCALE = 1.5;
export const GARDEN_PLACEMENT_MAX_OFFSET = 1.25;
export function validGardenStagePlacement(value: unknown): value is GardenStagePlacement {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  return Object.keys(data).length === 3 &&
    ["x", "y", "scale"].every(key => typeof data[key] === "number" && Number.isFinite(data[key])) &&
    Math.abs(data.x as number) <= GARDEN_PLACEMENT_MAX_OFFSET &&
    Math.abs(data.y as number) <= GARDEN_PLACEMENT_MAX_OFFSET &&
    (data.scale as number) >= GARDEN_PLACEMENT_MIN_SCALE &&
    (data.scale as number) <= GARDEN_PLACEMENT_MAX_SCALE;
}

export type GardenToolKind = "watering_pail" | "hoe" | "scythe";
export type GardenShopType = "garden_seed" | "garden_fruit" | "garden_tool";
/** Base garden equipment is unique by *kind* across different catalog items.
 * Seed packets, harvested fruit, and future consumables remain stackable. */
export function baseGardenToolKind(item: { type?: string | null; specialType?: string | null }):
  GardenToolKind | null {
  return item.type === "garden_tool" &&
    (item.specialType === "hoe" || item.specialType === "scythe" ||
      item.specialType === "watering_pail") ? item.specialType : null;
}

export const GARDEN_TOOL_OPTIONS = [
  { key: "watering_pail", label: "Watering Pail", description: "Carries 100 drops of water" },
  { key: "hoe", label: "Hoe", description: "Prepares an empty garden plot" },
  { key: "scythe", label: "Scythe", description: "Harvests a fully grown plant" },
] as const;
export const GARDEN_IMAGE_KEYS = [
  "seedPack", "planted", "seedling", "partial", "grown", "picked", "fruit",
] as const;
export type GardenImageKey = typeof GARDEN_IMAGE_KEYS[number];
export type GardenImages = Record<GardenImageKey, string | null>;

export function validGardenDrops(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 1000;
}
export function validGardenPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000;
}
export function validGardenArtwork(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 8_000_000 &&
    /^data:image\/(?:png|webp|jpeg);base64,[a-z0-9+/=]+$/i.test(value);
}
/** Crop artwork may be saved as a draft; only complete crops are plantable. */
export function isCompleteGardenCrop(input: {
  images: GardenImages;
  drops: readonly number[];
}): boolean {
  return GARDEN_IMAGE_KEYS.every(key => !!input.images[key]) &&
    input.drops.length === 4 && input.drops.every(validGardenDrops);
}
/** Discrete, server-side harvest rarity: 75% one, 20% two, 5% three.
 * A random source is injectable for deterministic tests, never provided by clients.
 */
export function gardenHarvestQuantity(random: number = Math.random()): 1 | 2 | 3 {
  if (!Number.isFinite(random) || random < 0 || random >= 1) throw new Error("Invalid server random source");
  return random < .75 ? 1 : random < .95 ? 2 : 3;
}
/** Display images are bottom-center anchored on the garden diamond, so
 * growth never shifts sideways even when admin images have different dimensions.
 */
export const GARDEN_PLANT_ANCHOR = { x: .5, y: .5 } as const;

export type GardenPlotPhase = "empty" | "tilled" | GardenPhase;
export type GardenGrowingPhase = "planted" | "seedling" | "partial" | "grown";
export type GardenWaterRequirements = Record<GardenGrowingPhase, number>;
export type GardenGrowth = {
  phase: GardenPlotPhase;
  waterApplied: number;
  harvestReady: boolean;
};
/**
 * The existing stored phases are sufficient for two harvests, without a database
 * migration. "grown" is the first ripe plant; "picked" with no deadline is the
 * plant after its first harvest (harvestReady marks its second ripening).
 * A non-null pickedUntil belongs only to the retired final-harvest cooldown.
 */
type GardenActionState = Pick<GardenGrowth, "phase" | "harvestReady"> & {
  pickedUntil?: string | Date | null;
};
type GardenProgressState = GardenGrowth & Pick<GardenActionState, "pickedUntil">;

/** Previously saved mature plants are ripe immediately under the new rule. */
export function gardenNormalizeGrowth(current: GardenGrowth): GardenGrowth {
  return {
    phase: current.phase,
    waterApplied: current.waterApplied,
    harvestReady: current.phase === "grown" || current.harvestReady,
  };
}

/** The existing grownDrops setting now measures post-harvest regrowth. */
function gardenWaterStage(plot: GardenActionState): GardenGrowingPhase | null {
  if (plot.harvestReady) return null;
  if (plot.phase === "planted" || plot.phase === "seedling" || plot.phase === "partial") return plot.phase;
  if (plot.phase === "picked" && !plot.pickedUntil) return "grown";
  return null;
}

/** Exactly one actual watering drop advances at most one phase; natural
 * hourly growth is a separate server-authorized progression path.
 */
export function gardenAfterWaterDrop(current: GardenProgressState, required: GardenWaterRequirements): GardenGrowth {
  const stage = gardenWaterStage(current);
  if (!stage) throw new Error("This plot cannot be watered now");
  const threshold = required[stage];
  if (!validGardenDrops(threshold) || !Number.isSafeInteger(current.waterApplied) ||
      current.waterApplied < 0 || current.waterApplied >= threshold)
    throw new Error("Invalid garden growth progress");
  const progress = current.waterApplied + 1;
  if (progress < threshold)
    return { phase: current.phase, waterApplied: progress, harvestReady: false };
  if (stage === "grown")
    return { phase: "picked", waterApplied: threshold, harvestReady: true };
  if (stage === "partial")
    return { phase: "grown", waterApplied: 0, harvestReady: true };
  return { phase: stage === "planted" ? "seedling" : "partial", waterApplied: 0, harvestReady: false };
}

/** A first harvest leaves the picked plant in the plot. A second and final
 * harvest empties it immediately, ready to hoe and plant another seed.
 */
export function gardenAfterHarvest(current: GardenActionState): GardenGrowth {
  if (gardenActionForPlot(current) !== "harvest")
    throw new Error("This crop is not ready for harvesting");
  return {
    phase: current.phase === "grown" ? "picked" : "empty",
    waterApplied: 0,
    harvestReady: false,
  };
}
/** Natural growth adds the equivalent of ONE drop of stage progress per
 * completed hour. This uses server time and never debits a Watering Pail.
 * Keep the partial-hour remainder when a player waters, reopens, or switches
 * devices; progress can span crop stages but never harvest automatically. */
export const GARDEN_PASSIVE_GROWTH_INTERVAL_MS = 60 * 60 * 1000;
export function gardenAfterPassiveTime(
  current: GardenProgressState, required: GardenWaterRequirements,
  checkpoint: Date | null | undefined, now: Date,
): { growth: GardenGrowth; checkpoint: Date | null; hoursApplied: number } {
  let growth = gardenNormalizeGrowth(current);
  if (!checkpoint || !Number.isFinite(checkpoint.getTime()) || !Number.isFinite(now.getTime()))
    return { growth, checkpoint: checkpoint ?? null, hoursApplied: 0 };
  const elapsed = Math.max(0, Math.floor((now.getTime() - checkpoint.getTime()) / GARDEN_PASSIVE_GROWTH_INTERVAL_MS));
  const stage = gardenWaterStage({ ...growth, pickedUntil: current.pickedUntil });
  if (!elapsed || !stage) return { growth, checkpoint, hoursApplied: 0 };
  // Stop at the next harvest, not at the end of the entire crop cycle.
  const stages: GardenGrowingPhase[] = stage === "grown" ? ["grown"] : ["planted", "seedling", "partial"];
  const remaining = stages.slice(stages.indexOf(stage))
    .reduce((total, phase, index) =>
      total + (index === 0 ? required[phase] - growth.waterApplied : required[phase]), 0);
  // The first harvest is a real player action and starts a fresh clock.
  // Long offline periods cannot accumulate regrowth before that harvest.
  const hoursApplied = Math.min(elapsed, Math.max(0, remaining));
  for (let i = 0; i < hoursApplied; i++) {
    growth = gardenAfterWaterDrop(growth, required);
    if (growth.harvestReady) break;
  }
  return {
    growth,
    checkpoint: new Date(checkpoint.getTime() + elapsed * GARDEN_PASSIVE_GROWTH_INTERVAL_MS),
    hoursApplied,
  };
}

/** One authenticated watering action uses up to ten real drops. It stops at
 * the next stage, harvest readiness, or the remaining water in the pail.
 * No surplus drops vanish and the next stage must be watered separately. */
export function gardenAfterWaterPour(
  current: GardenProgressState, required: GardenWaterRequirements, availableDrops: number,
): { growth: GardenGrowth; dropsUsed: number } {
  if (!Number.isSafeInteger(availableDrops) || availableDrops < 1)
    throw new Error("The Watering Pail is empty");
  const maxDrops = Math.min(GARDEN_WATER_POUR_DROPS, availableDrops);
  let growth: GardenProgressState = current;
  let dropsUsed = 0;
  for (let i = 0; i < maxDrops; i++) {
    const next = gardenAfterWaterDrop(growth, required);
    growth = next;
    dropsUsed++;
    if (growth.phase !== current.phase || growth.harvestReady) break;
  }
  return { growth, dropsUsed };
}

/** Honor only legacy final-harvest deadlines. A new picked plant has no
 * deadline and remains planted until the second harvest.
 */
export function gardenEffectivePhase(
  phase: GardenPlotPhase, pickedUntil: Date | null | undefined, now: Date = new Date(),
): GardenPlotPhase {
  return phase === "picked" && pickedUntil && pickedUntil.getTime() <= now.getTime()
    ? "empty" : phase;
}

/** Player endpoint contract; positions and progression are server-authored, not
 * inferred from client timers or a second set of Pet Park coordinates. */
export type GardenPlayerPlot = {
  plotItemId: string; xPct: number; yPct: number; size: number;
  phase: GardenPlotPhase; cropId: string | null; waterApplied: number;
  harvestReady: boolean; pickedUntil: string | null;
};
export type GardenPlayerCrop = {
  id: string; seedItemId: string; fruitItemId: string;
  seedName: string; fruitName: string; ready: boolean;
  images: GardenImages; drops: GardenWaterRequirements;
  stagePlacements: GardenStagePlacements;
};
export type GardenPlayerState = {
  serverNow: string; plots: GardenPlayerPlot[]; crops: GardenPlayerCrop[];
};
export type GardenPlayerAction = "hoe" | "plant" | "water" | "harvest";
export type GardenActionResult = {
  plot: GardenPlayerPlot; replayed: boolean;
  remainingQuantity?: number; waterLeft?: number;
  reward?: { fruitItemId: string; quantity: number };
};
/** UI and server action validation use the same two-harvest state machine. */
export function gardenActionForPlot(plot: GardenActionState): GardenPlayerAction | null {
  if (plot.phase === "empty") return "hoe";
  if (plot.phase === "tilled") return "plant";
  if (plot.phase === "grown") return "harvest";
  if (plot.phase === "picked") {
    if (plot.pickedUntil) return null; // a legacy final-harvest cooldown
    return plot.harvestReady ? "harvest" : "water";
  }
  return gardenWaterStage(plot) ? "water" : null;
}

/** Reuse the author's picked artwork during regrowth and grown artwork when
 * the second harvest is ready, with their respective saved placements. */
export function gardenCropArtPhase(plot: GardenActionState): GardenPhase | null {
  if (plot.phase === "empty" || plot.phase === "tilled") return null;
  return plot.phase === "picked" && !plot.pickedUntil && plot.harvestReady ? "grown" : plot.phase;
}

export function gardenPlotIsTilled(plot: Pick<GardenActionState, "phase" | "pickedUntil">): boolean {
  return plot.phase !== "empty" && !(plot.phase === "picked" && plot.pickedUntil);
}

export function gardenCropProgress(
  plot: GardenProgressState,
  crop?: GardenPlayerCrop | null,
): { value: number; required: number } | null {
  const stage = gardenWaterStage(plot);
  if (!crop || !stage) return null;
  const required = crop.drops[stage];
  return validGardenDrops(required)
    ? { value: Math.max(0, Math.min(required, plot.waterApplied)), required } : null;
}
