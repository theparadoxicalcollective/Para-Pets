import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { readFileAsDataUrl } from "@/lib/utils";
import type { CardDefinition } from "@/lib/cardCatalog";
import { ADORNMENT_SLOT_DEFINITIONS, isAdornmentSlotKey, type AdornmentSlotKey } from "@shared/costumeFeature";
import { ADORNMENT_ITEM_EFFECTS, ADORNMENT_ITEM_EFFECT_LABELS, normalizeAdornmentItemEffect, type AdornmentItemEffect } from "@shared/adornmentAnimation";
import {
  GAME_ITEM_CATEGORY_LABELS,
  GAME_ITEM_CATEGORY_ORDER,
  GAME_ITEM_GROUPS,
  gameItemCategoriesForGroup,
  getGameItemCategory,
  getGameItemGroup,
  type GameItemCategoryKey,
  type GameItemGroupKey,
} from "@shared/itemTaxonomy";

export interface ShopItemFull {
  id: string;
  name: string;
  description: string | null;
  price: number;
  type: string;
  adornmentSlot?: string | null;
  adornmentEffect?: string | null;
  hideAboveHeadPart?: boolean;
  worldId: string;
  imageUrl: string | null;
  eggImageUrl: string | null;
  hatchedImageUrl: string | null;
  evolutionImageUrl?: string | null;
  rarity: number | null;
  hatchTime: number | null;
  statBoostType: string | null;
  statBoostAmount: number | null;
  petTemplateId: string | null;
  specialSkill: string | null;
  skillDamagePercent: number | null;
  skillHealPercent?: number | null;
  skillType?: string | null;
  skillAffects?: string | null;
  specialSkillType?: string | null;
  healthRestored: number | null;
  manaRestored: number | null;
  petsRevived: number | null;
  atkBoost: number | null;
  defBoost: number | null;
  healthBoost: number | null;
  clearingSlot: "helmet" | "weapon" | "armor" | "boots" | "charm" | null;
  clearingAttackStyle?: "sword_slash" | "staff_orb" | "default" | null;
  specialType: string | null;
  specialAmount: number | null;
  isRefillable?: boolean;
  fishingType: string | null;
  starRarity: number | null;
  baitCatchBoost: number | null;
  rarityBoostPercent: number | null;
  baitRarityBoostStar: number | null;
  poleMaxUses: number | null;
  giftPoints?: number | null;
  petExp?: number | null;
  facingDirection?: string | null;
  createdAt: string;
}

export interface RewardHouseBundleOption {
  id: string;
  name: string;
  shopImageUrl: string | null;
  bgImageUrl?: string | null;
}

export interface RewardHomeDecorOption {
  id: string;
  name: string;
  imageUrl: string | null;
}

export const WORLD_OPTIONS = [
  { id: "enchanted_grove", name: "Enchanted Grove" },
  { id: "snowy_mountain", name: "Frostpeak" },
  { id: "sky_realm", name: "Sky Realm" },
  { id: "island", name: "The Lost Island" },
  { id: "volcanic", name: "Volcanic Isle" },
  { id: "desert", name: "Scorched Desert" },
  { id: "swamp", name: "The Swamp" },
  { id: "haunted_woods", name: "Haunted Woods" },
];

const NON_PET_TYPES = ["power_up", "accessory", "costume", "clearing", "potion", "special", "decor", "object", "edibles", "fishing", "gift", "ingredient", "recipe"];

function formatTypeName(type: string): string {
  if (type === "clearing" || type === "clearing_equipment") return "Armor";
  if (type === "power_up") return "Power Up";
  if (type === "costume") return "Adornment";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

const ITEM_CATEGORY_COLORS: Record<GameItemCategoryKey, string> = {
  pets: "#ffb347",
  mini_pets: "#6ee7b7",
  costumes: "#c084fc",
  clothing: "#d6bd76",
  accessories: "#f9a8d4",
  fish: "#22d3ee",
  poles: "#60a5fa",
  bait: "#86efac",
  objects: "#c4b5fd",
  decor: "#d9f99d",
  homes: "#86efac",
  potions: "#a78bfa",
  power_ups: "#fde68a",
  specials: "#34d399",
  edibles: "#f87171",
  gifts: "#ec4899",
  ingredients: "#fbbf24",
  recipes: "#fde68a",
  clearing: "#5eead4",
  garden: "#b8d88a",
};

export const ITEM_CATEGORIES = GAME_ITEM_CATEGORY_ORDER.map(key => ({
  key,
  label: GAME_ITEM_CATEGORY_LABELS[key],
  color: ITEM_CATEGORY_COLORS[key],
}));

export type ItemCategoryKey = GameItemCategoryKey;

export function getItemEffectText(item: ShopItemFull): string | null {
  if (item.type === "mini_pet") {
    const parts: string[] = [];
    if (item.atkBoost) parts.push(`+${item.atkBoost} ATK`);
    if (item.healthBoost) parts.push(`+${item.healthBoost} HP`);
    if (item.defBoost) parts.push(`+${item.defBoost} DEF`);
    return parts.join(" · ") || "Mini Pet";
  }
  if (item.type === "potion") {
    const parts: string[] = [];
    if (item.healthRestored) parts.push(`+${item.healthRestored} HP`);
    if (item.manaRestored) parts.push(`+${item.manaRestored} MP`);
    if (item.petsRevived) parts.push(`Revive ${item.petsRevived}`);
    return parts.join(" · ") || null;
  }
  if (item.type === "accessory" || item.type === "clearing") {
    const parts: string[] = [];
    if (item.atkBoost) parts.push(`+${item.atkBoost} ATK`);
    if (item.defBoost) parts.push(`+${item.defBoost} DEF`);
    if (item.healthBoost) parts.push(`+${item.healthBoost} HP`);
    return parts.join(" · ") || null;
  }
  if (item.type === "power_up" || item.type === "item") {
    if (item.statBoostType && item.statBoostAmount) {
      const label = item.statBoostType === "health" ? "HP" : item.statBoostType === "atk" ? "ATK" : item.statBoostType === "def" ? "DEF" : item.statBoostType.toUpperCase();
      return `+${item.statBoostAmount} ${label}`;
    }
    return null;
  }
  if (item.type === "edibles") {
    return [item.statBoostAmount ? `+${item.statBoostAmount} Feed pts` : null, item.petExp ? `+${item.petExp} EXP` : null].filter(Boolean).join(" · ") || null;
  }
  if (item.type === "gift") {
    const gp = (item as any).giftPoints;
    return [gp ? `+${gp} Loyalty pts` : "Gift", item.petExp ? `+${item.petExp} EXP` : null].filter(Boolean).join(" · ");
  }
  if (item.type === "fishing") {
    if (item.fishingType === "fish") {
      const rarities = ["Common","Uncommon","Rare","Epic","Legendary"];
      return `${"★".repeat(item.starRarity ?? 1)} ${rarities[(item.starRarity ?? 1) - 1] ?? ""}`;
    }
    if (item.fishingType === "pole") return item.poleMaxUses ? `${item.poleMaxUses} uses` : "Unlimited uses";
    if (item.fishingType === "bait") return item.rarityBoostPercent ? `+${item.rarityBoostPercent}% on ${"★".repeat(item.baitRarityBoostStar ?? 3)}` : "Bait";
  }
  if (item.type === "special") {
    if (item.specialType === "hatch_time") return item.specialAmount ? `−${item.specialAmount}% hatch time` : "Reduces hatch time";
    if (item.specialType === "level") return item.specialAmount ? `+${item.specialAmount} level points` : "Adds level points";
    if (item.specialType === "fill_evolution_node") return "Completely fills the current evolution node";
    return item.specialType ?? null;
  }
  if (item.type === "pet") {
    if (item.specialSkill) return `Skill: ${item.specialSkill}`;
    if (item.starRarity) return `${"★".repeat(item.starRarity)} Rarity`;
    return null;
  }
  return null;
}

export function getItemCategory(item: ShopItemFull): ItemCategoryKey {
  return getGameItemCategory({ type: item.type, fishingType: item.fishingType });
}

function PetExpInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <div>
    <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1" htmlFor="input-pet-exp">+Pet EXP when used</label>
    <input id="input-pet-exp" data-testid="input-pet-exp" type="number" min="0" max="1000000" step="1"
      value={value} onChange={(event) => onChange(event.target.value)}
      className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
      style={{ background: "rgba(242,232,208,0.9)", border: "1px solid #8b5e3c", color: "#2a1a0a" }} />
  </div>;
}

export default function ItemDatabaseSection({
  mode,
  onOpenParts,
}: {
  mode?: "items-only" | "pets-only";
  onOpenParts?: (templateId: string) => void;
} = {}) {
  const lockedSection = mode === "pets-only" ? "pets" : mode === "items-only" ? "items" : null;
  const [subSection, setSubSection] = useState<"items" | "pets">(lockedSection ?? "items");
  const [editingItem, setEditingItem] = useState<ShopItemFull | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [filterGroup, setFilterGroup] = useState<"all" | GameItemGroupKey>("all");
  const [filterType, setFilterType] = useState<"all" | ItemCategoryKey>("all");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: allItems = [], isLoading } = useQuery<ShopItemFull[]>({
    queryKey: ["/api/admin/shop-items-all"],
    staleTime: 0,
  });

  const handleOpenPartsForItem = async (item: ShopItemFull) => {
    if (!onOpenParts) return;
    if (item.petTemplateId) {
      onOpenParts(item.petTemplateId);
      return;
    }
    try {
      const createRes = await apiRequest("POST", "/api/admin/pet-templates", {
        name: item.name || "Pet Template",
      });
      const template = await createRes.json();
      await apiRequest("PATCH", `/api/admin/shop/${item.id}`, {
        petTemplateId: template.id,
      });
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/shop-items-all"] });
      onOpenParts(template.id);
    } catch (err) {
      toast({ title: "Failed", description: "Could not open parts editor", variant: "destructive" });
    }
  };

  const deleteMutation = useMutation({
    mutationFn: async (itemId: string) => {
      await apiRequest("DELETE", `/api/admin/shop/${itemId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/shop-items-all"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/costumes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coins/packs"] });
      toast({ title: "Deleted", description: "Item removed from game" });
    },
    onError: () => {
      toast({ title: "Failed", description: "Could not delete item", variant: "destructive" });
    },
  });

  const handleOpenForm = (item: ShopItemFull | null = null) => {
    setEditingItem(item);
    setShowForm(true);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingItem(null);
  };

  const handleFormSuccess = () => {
    setShowForm(false);
    setEditingItem(null);
    queryClient.invalidateQueries({ queryKey: ["/api/admin/shop-items-all"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/costumes"] });
    queryClient.invalidateQueries({ queryKey: ["/api/inventory"] });
    queryClient.invalidateQueries({ queryKey: ["/api/coins/packs"] });
    WORLD_OPTIONS.forEach(w => {
      queryClient.invalidateQueries({ queryKey: ["/api/shop", w.id] });
    });
  };

  const sectionItems = allItems.filter(item => {
    if (subSection === "pets") return item.type === "pet";
    // items-only or default: exclude pets; also exclude fishing when in items-only mode
    if (item.type === "pet" || item.type === "mini_pet") return false;
    if (mode === "items-only" && item.type === "fishing") return false;
    return true;
  });

  const filtered = sectionItems.filter(item => {
    const cat = getItemCategory(item);
    if (filterGroup !== "all" && getGameItemGroup(cat) !== filterGroup) return false;
    return filterType === "all" || cat === filterType;
  });

  const isPetSection = subSection === "pets";

  return (
    <div className="space-y-3">
      {/* Sub-section toggle */}
      {!lockedSection && (
      <div className="flex rounded-lg overflow-hidden" style={{ border: "1px solid rgba(212,160,23,0.3)" }}>
        <button
          data-testid="tab-sub-items"
          onClick={() => { setSubSection("items"); setFilterGroup("all"); setFilterType("all"); }}
          className="flex-1 py-2 font-fantasy text-[11px] tracking-wider transition-all"
          style={{
            background: !isPetSection
              ? "linear-gradient(135deg, #2d6a4f 0%, #1a4a2e 100%)"
              : "rgba(0,0,0,0.25)",
            color: !isPetSection ? "#7fffd4" : "#a89878",
            border: "none",
            cursor: "pointer",
          }}
        >
          Add Item
        </button>
        <button
          data-testid="tab-sub-pets"
          onClick={() => { setSubSection("pets"); setFilterGroup("all"); setFilterType("all"); }}
          className="flex-1 py-2 font-fantasy text-[11px] tracking-wider transition-all"
          style={{
            background: isPetSection
              ? "linear-gradient(135deg, #8b4513 0%, #5c3a1e 100%)"
              : "rgba(0,0,0,0.25)",
            color: isPetSection ? "#ffb347" : "#a89878",
            border: "none",
            borderLeft: "1px solid rgba(212,160,23,0.3)",
            cursor: "pointer",
          }}
        >
          Add Pet
        </button>
      </div>
      )}

      {/* Add button */}
      <button
        data-testid={isPetSection ? "button-add-new-pet" : "button-add-new-item"}
        onClick={() => handleOpenForm(null)}
        className="w-full py-2.5 rounded-lg font-fantasy text-sm tracking-wider flex items-center justify-center gap-2 transition-transform active:scale-98"
        style={{
          background: isPetSection
            ? "linear-gradient(135deg, #8b4513 0%, #5c3a1e 100%)"
            : "linear-gradient(135deg, #2d6a4f 0%, #1a4a2e 100%)",
          border: isPetSection
            ? "1px solid rgba(255,179,71,0.4)"
            : "1px solid rgba(127,255,212,0.4)",
          color: isPetSection ? "#ffb347" : "#7fffd4",
          cursor: "pointer",
        }}
      >
        <span className="text-xl leading-none">+</span>
        {isPetSection ? "Add New Pet" : "Add New Item"}
      </button>

      {/* Shared Pets / Fish / Home / Items taxonomy for Admin item browsing. */}
      {!isPetSection && (
        <div className="space-y-1.5" data-testid="row-filter-tabs">
          <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
            <button
              type="button"
              data-testid="tab-filter-group-all"
              onClick={() => { setFilterGroup("all"); setFilterType("all"); }}
              className="flex-shrink-0 px-3 py-1 rounded-full font-fantasy text-[10px] tracking-wider"
              style={{ border: filterGroup === "all" ? "1px solid rgba(240,192,64,.55)" : "1px solid rgba(212,160,23,.2)", color: filterGroup === "all" ? "#f0c040" : "#a89878", background: "rgba(0,0,0,.25)" }}
            >
              All
            </button>
            {GAME_ITEM_GROUPS.map(group => {
              const active = filterGroup === group.key;
              return (
                <button
                  type="button"
                  key={group.key}
                  data-testid={`tab-filter-group-${group.key}`}
                  onClick={() => { setFilterGroup(group.key); setFilterType("all"); }}
                  className="flex-shrink-0 px-3 py-1 rounded-full font-fantasy text-[10px] tracking-wider"
                  style={{ border: active ? "1px solid rgba(240,192,64,.55)" : "1px solid rgba(212,160,23,.2)", color: active ? "#f0c040" : "#a89878", background: "rgba(0,0,0,.25)" }}
                >
                  {group.label}
                </button>
              );
            })}
          </div>
          {filterGroup !== "all" && (
            <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
              <button
                type="button"
                onClick={() => setFilterType("all")}
                className="flex-shrink-0 px-2.5 py-1 rounded-full font-fantasy text-[9px]"
                style={{ border: filterType === "all" ? "1px solid rgba(240,192,64,.45)" : "1px solid rgba(212,160,23,.15)", color: filterType === "all" ? "#f0c040" : "#8e7b60", background: "rgba(0,0,0,.2)" }}
              >
                All {GAME_ITEM_GROUPS.find(group => group.key === filterGroup)?.label}
              </button>
              {gameItemCategoriesForGroup(filterGroup).map(category => {
                const meta = ITEM_CATEGORIES.find(entry => entry.key === category);
                const hasCatalogItems = sectionItems.some(item => getItemCategory(item) === category);
                if (!hasCatalogItems) return null;
                return (
                  <button
                    type="button"
                    key={category}
                    data-testid={`tab-filter-${category}`}
                    onClick={() => setFilterType(category)}
                    className="flex-shrink-0 px-2.5 py-1 rounded-full font-fantasy text-[9px]"
                    style={{ border: filterType === category ? `1px solid ${meta?.color ?? "#f0c040"}88` : "1px solid rgba(212,160,23,.15)", color: filterType === category ? meta?.color ?? "#f0c040" : "#8e7b60", background: "rgba(0,0,0,.2)" }}
                  >
                    {GAME_ITEM_CATEGORY_LABELS[category]}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <p className="font-fantasy text-[#6a5840] text-[10px] tracking-wider text-center">
        {filtered.length} {isPetSection ? "pet" : "item"}{filtered.length !== 1 ? "s" : ""} in database
      </p>

      {isLoading ? (
        <div className="text-center py-8">
          <p className="font-fantasy text-[#7fbfb0] text-sm animate-pulse">Loading...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-8">
          <p className="font-fantasy text-[#a89878] text-sm tracking-wider">
            No {isPetSection ? "pets" : "items"} found
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {(() => {
            const catOrder = ITEM_CATEGORIES.map(c => c.key);
            const sorted = [...filtered].sort((a, b) => {
              const aCat = getItemCategory(a);
              const bCat = getItemCategory(b);
              const ai = catOrder.indexOf(aCat);
              const bi = catOrder.indexOf(bCat);
              if (ai !== bi) return ai - bi;
              return a.name.localeCompare(b.name);
            });

            const showTypeHeaders = !isPetSection && filterType === "all";
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const elements: any[] = [];
            let lastCat = "";

            sorted.forEach(item => {
              const cat = getItemCategory(item);
              const catMeta = ITEM_CATEGORIES.find(c => c.key === cat);
              if (showTypeHeaders && cat !== lastCat) {
                lastCat = cat;
                elements.push(
                  <div
                    key={`header-${cat}`}
                    className="pt-1 pb-0.5 px-1"
                  >
                    <p
                      className="font-fantasy text-[9px] tracking-widest uppercase"
                      style={{ color: catMeta?.color ?? "rgba(212,160,23,0.55)" }}
                    >
                      {catMeta?.label ?? cat}
                    </p>
                  </div>
                );
              }

              const primaryImg = item.type === "pet" && item.eggImageUrl ? item.eggImageUrl : item.imageUrl;
              const fallbackImg = item.type === "pet" && item.eggImageUrl ? (item.imageUrl ?? undefined) : undefined;
              elements.push(
                <div
                  key={item.id}
                  data-testid={`card-db-item-${item.id}`}
                  className="rounded-lg overflow-hidden"
                  style={{
                    background: "linear-gradient(135deg, rgba(30,15,5,0.85) 0%, rgba(50,30,10,0.85) 100%)",
                    border: item.type === "pet"
                      ? "1px solid rgba(255,179,71,0.3)"
                      : "1px solid rgba(212,160,23,0.3)",
                  }}
                >
                  <div className="flex items-center gap-3 p-3">
                    <div
                      className="w-12 h-12 rounded-md flex items-center justify-center overflow-hidden flex-shrink-0"
                      style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(212,160,23,0.15)" }}
                    >
                      {primaryImg ? (
                        <img
                          src={primaryImg}
                          alt=""
                          className="w-full h-full object-contain"
                          onError={fallbackImg ? (e) => { (e.target as HTMLImageElement).src = fallbackImg; } : undefined}
                        />
                      ) : (
                        <span className="font-fantasy text-[#5a4a3a] text-lg">?</span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-fantasy text-[#f0c040] text-xs font-semibold truncate">{item.name}</p>
                        {item.type === "pet" && item.rarity && (
                          <span className="text-[8px]" style={{ color: "#f0c040" }}>{"★".repeat(item.rarity)}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span
                          className="font-fantasy text-[8px] tracking-wider px-1.5 py-0.5 rounded-full"
                          style={{
                            background: item.type === "pet" ? "rgba(255,179,71,0.12)" : "rgba(127,255,212,0.1)",
                            color: item.type === "pet" ? "#ffb347" : "#7fbfb0",
                            border: item.type === "pet" ? "1px solid rgba(255,179,71,0.25)" : "1px solid rgba(127,255,212,0.2)",
                          }}
                        >
                          {formatTypeName(item.type)}
                        </span>
                        {item.type === "costume" && (
                          <span data-testid={`adornment-space-${item.id}`} className="font-fantasy text-[8px] tracking-wider px-1.5 py-0.5 rounded-full" style={{ color: "#d8b4fe", border: "1px solid rgba(192,132,252,.25)", background: "rgba(192,132,252,.08)" }}>
                            {ADORNMENT_SLOT_DEFINITIONS.find((space) => space.key === item.adornmentSlot)?.label ?? "Unassigned"}
                          </span>
                        )}
                        <span className="font-fantasy text-[#f0c040] text-[8px]">{item.price} coins</span>
                      </div>
                      {(item.type === "power_up" || item.type === "item") && item.statBoostType && (
                        <span className="font-fantasy text-[#a89878] text-[7px]">
                          +{item.statBoostAmount} {item.statBoostType === "health" ? "HP" : item.statBoostType === "atk" ? "ATK" : item.statBoostType === "def" ? "DEF" : item.statBoostType === "lvl" ? "Feed pts" : "Lvl pts"}
                        </span>
                      )}
                      {item.type === "edibles" && item.statBoostAmount && (
                        <span className="font-fantasy text-[#86efac] text-[7px]">+{item.statBoostAmount} Feed pts when fed</span>
                      )}
                      {item.type === "gift" && (
                        <span className="font-fantasy text-[#ec4899] text-[7px]">
                          {item.giftPoints ? `+${item.giftPoints} Loyalty pts` : "Gift"}
                        </span>
                      )}
                      {(item.type === "gift" || item.type === "edibles") && !!item.petExp && (
                        <span className="font-fantasy text-[#e9c76d] text-[7px]">+{item.petExp} Pet EXP</span>
                      )}
                      {item.type === "potion" && (
                        <span className="font-fantasy text-[#a89878] text-[7px]">
                          {item.healthRestored ? `+${item.healthRestored} HP` : ""}{item.manaRestored ? ` +${item.manaRestored} MP` : ""}{item.petsRevived ? ` Revive ${item.petsRevived}` : ""}
                        </span>
                      )}
                      {(item.type === "accessory" || item.type === "clearing") && (
                        <span className="font-fantasy text-[#a89878] text-[7px]">
                          {item.type === "clearing" ? `${item.clearingSlot ?? "Unslotted"} · ${"★".repeat(item.starRarity ?? 1)} · ` : ""}{item.atkBoost ? `+${item.atkBoost} ATK` : ""}{item.defBoost ? ` +${item.defBoost} DEF` : ""}{item.healthBoost ? ` +${item.healthBoost} HP` : ""}
                        </span>
                      )}
                      {item.type === "fishing" && (
                        <span className="font-fantasy text-[#7fd4f0] text-[7px]">
                          {item.fishingType === "fish"
                            ? `${"★".repeat(item.starRarity ?? 1)} Fish (${["Common","Uncommon","Rare","Epic","Legendary"][(item.starRarity ?? 1) - 1]})`
                            : item.fishingType === "pole"
                            ? `Pole${item.poleMaxUses ? ` · ${item.poleMaxUses} uses` : " · Unlimited"}`
                            : item.fishingType === "bait"
                            ? `Bait${item.rarityBoostPercent ? ` · +${item.rarityBoostPercent}% on ${"★".repeat(item.baitRarityBoostStar ?? 3)}` : ""}`
                            : (item.fishingType ?? "fishing")}
                        </span>
                      )}
                      {item.type === "pet" && item.specialSkill && (
                        <span className="font-fantasy text-[#c084fc] text-[7px]">Skill: {item.specialSkill}</span>
                      )}
                    </div>

                    <div className="flex flex-col gap-1 flex-shrink-0">
                      {isPetSection && onOpenParts && (
                        <button
                          data-testid={`button-parts-db-item-${item.id}`}
                          onClick={() => handleOpenPartsForItem(item)}
                          title="Edit animation parts"
                          className="px-2 py-1 rounded font-fantasy text-[8px] tracking-wider"
                          style={{
                            background: "linear-gradient(135deg, rgba(94,234,212,0.22) 0%, rgba(45,212,191,0.16) 100%)",
                            border: "1px solid rgba(94,234,212,0.45)",
                            color: "#5eead4",
                            cursor: "pointer",
                          }}
                        >
                          ✦ Parts
                        </button>
                      )}
                      <button
                        data-testid={`button-edit-db-item-${item.id}`}
                        onClick={() => handleOpenForm(item)}
                        className="px-2 py-1 rounded font-fantasy text-[8px] tracking-wider"
                        style={{ background: "linear-gradient(135deg, #5c3a1e 0%, #8b5e3c 100%)", border: "1px solid rgba(212,160,23,0.4)", color: "#f0c040", cursor: "pointer" }}
                      >
                        Edit
                      </button>
                      <button
                        data-testid={`button-delete-db-item-${item.id}`}
                        onClick={() => deleteMutation.mutate(item.id)}
                        disabled={deleteMutation.isPending}
                        className="px-2 py-1 rounded font-fantasy text-[8px] tracking-wider disabled:opacity-50"
                        style={{ background: "rgba(139,0,0,0.4)", border: "1px solid rgba(200,50,50,0.3)", color: "#ff9999", cursor: "pointer" }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            });

            return elements;
          })()}
        </div>
      )}

      {showForm && (
        <AdminItemForm
          item={editingItem}
          petOnly={isPetSection}
          onClose={handleCloseForm}
          onSuccess={handleFormSuccess}
          onOpenParts={handleOpenPartsForItem}
        />
      )}
    </div>
  );
}

function AdminItemForm({
  item,
  petOnly,
  onClose,
  onSuccess,
  onOpenParts,
}: {
  item: ShopItemFull | null;
  petOnly: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onOpenParts?: (item: ShopItemFull) => void;
}) {
  const defaultType = petOnly ? "pet" : (item?.type !== "pet" ? (item?.type || "power_up") : "power_up");
  const [name, setName] = useState(item?.name || "");
  const [description, setDescription] = useState(item?.description || "");
  const [price, setPrice] = useState(item?.price?.toString() || "");
  const [type, setType] = useState(defaultType);
  const initialAdornmentSlot = item?.adornmentSlot;
  const [adornmentSlot, setAdornmentSlot] = useState<AdornmentSlotKey>(isAdornmentSlotKey(initialAdornmentSlot) ? initialAdornmentSlot : "head");
  const [adornmentEffect, setAdornmentEffect] = useState<AdornmentItemEffect | "">(normalizeAdornmentItemEffect(item?.adornmentEffect) ?? "");
  const [hideAboveHeadPart, setHideAboveHeadPart] = useState(!!item?.hideAboveHeadPart);
  const [edibleLvlPoints, setEdibleLvlPoints] = useState(item?.statBoostAmount?.toString() || "5");
  const [giftPoints, setGiftPoints] = useState(item?.giftPoints?.toString() || "100");
  const [petExp, setPetExp] = useState(item?.petExp?.toString() || "0");
  const [fishingType, setFishingType] = useState(item?.fishingType || "fish");
  const [starRarity, setStarRarity] = useState(item?.starRarity?.toString() || "1");
  const [baitCatchBoost, setBaitCatchBoost] = useState(item?.baitCatchBoost?.toString() || "");
  const [rarityBoostPercent, setRarityBoostPercent] = useState(item?.rarityBoostPercent?.toString() || "0");
  const [baitRarityBoostStar, setBaitRarityBoostStar] = useState(item?.baitRarityBoostStar?.toString() || "3");
  const [poleMaxUses, setPoleMaxUses] = useState(item?.poleMaxUses?.toString() || "");
  const [rarity, setRarity] = useState(item?.rarity?.toString() || "1");
  const [hatchTime, setHatchTime] = useState(item?.hatchTime?.toString() || "1");
  const [specialSkill, setSpecialSkill] = useState(item?.specialSkill || "");
  const [specialSkillType, setSpecialSkillType] = useState((item as any)?.specialSkillType || "");
  const [skillDamagePercent, setSkillDamagePercent] = useState(item?.skillDamagePercent?.toString() || "");
  const [skillHealPercent, setSkillHealPercent] = useState((item as any)?.skillHealPercent?.toString() || "");
  const [skillType, setSkillType] = useState<string>((item as any)?.skillType || "");
  const [skillAffects, setSkillAffects] = useState<string>((item as any)?.skillAffects || "");
  const [facingDirection, setFacingDirection] = useState<string>((item as any)?.facingDirection || "");

  // Affects options are filtered by skill type so the admin can't pick a
  // nonsensical pairing (e.g. a damage skill that "affects self").
  const affectsOptionsByType: Record<string, { value: string; label: string }[]> = {
    damage: [
      { value: "enemy",       label: "Enemy (single target)" },
      { value: "enemy_party", label: "Enemy Party (all enemies)" },
    ],
    poison: [
      { value: "enemy",       label: "Enemy (single target)" },
      { value: "enemy_party", label: "Enemy Party (all enemies)" },
    ],
    stun: [
      { value: "enemy",       label: "Enemy (single target)" },
      { value: "enemy_party", label: "Enemy Party (all enemies)" },
    ],
    heal: [
      { value: "self",  label: "Self (caster only)" },
      { value: "party", label: "Party (all allies)" },
    ],
    revive: [
      { value: "self",  label: "Self (caster only)" },
      { value: "party", label: "Party (all allies)" },
    ],
  };
  const affectsOptions = affectsOptionsByType[skillType] || [];

  // When the admin changes Skill Type, snap Affects to a sensible default
  // and clear any percent that no longer applies to the new type.
  const handleSkillTypeChange = (next: string) => {
    setSkillType(next);
    const defaults: Record<string, string> = {
      damage: "enemy",
      poison: "enemy",
      stun:   "enemy",
      heal:   "self",
      revive: "self",
    };
    setSkillAffects(defaults[next] || "");
    if (next !== "heal") setSkillHealPercent("");
    if (next !== "damage" && next !== "poison") setSkillDamagePercent("");
  };
  const petTemplateId = item?.petTemplateId || "";
  const [statBoostType, setStatBoostType] = useState(item?.statBoostType || "health");
  const [statBoostAmount, setStatBoostAmount] = useState(item?.statBoostAmount?.toString() || "10");
  const [healthRestored, setHealthRestored] = useState(item?.healthRestored?.toString() || "");
  const [manaRestored, setManaRestored] = useState(item?.manaRestored?.toString() || "");
  const [petsRevived, setPetsRevived] = useState(item?.petsRevived?.toString() || "");
  const [petsHealed, setPetsHealed] = useState((item as any)?.petsHealed?.toString() || "");
  const [atkBoost, setAtkBoost] = useState(item?.atkBoost?.toString() || "");
  const [defBoost, setDefBoost] = useState(item?.defBoost?.toString() || "");
  const [healthBoost, setHealthBoost] = useState(item?.healthBoost?.toString() || "");
  const [clearingSlot, setClearingSlot] = useState(item?.clearingSlot || "weapon");
  const [clearingAttackStyle, setClearingAttackStyle] = useState(item?.clearingAttackStyle || "default");
  const [specialType, setSpecialType] = useState(item?.specialType || "hatch_time");
  const [specialAmount, setSpecialAmount] = useState(item?.specialAmount?.toString() || "10");
  const [isRefillable, setIsRefillable] = useState(Boolean(item?.isRefillable));
  const [imageData, setImageData] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(item?.imageUrl || null);
  const [eggImageData, setEggImageData] = useState<string | null>(null);
  const [eggImagePreview, setEggImagePreview] = useState<string | null>(item?.eggImageUrl || null);
  const [hatchedImageData, setHatchedImageData] = useState<string | null>(null);
  const [hatchedImagePreview, setHatchedImagePreview] = useState<string | null>(item?.hatchedImageUrl || null);
  const [evolutionImageData, setEvolutionImageData] = useState<string | null>(null);
  const [evolutionImagePreview, setEvolutionImagePreview] = useState<string | null>(item?.evolutionImageUrl || null);
  const [evolutionImageChanged, setEvolutionImageChanged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { toast } = useToast();

  const effectiveType = petOnly ? "pet" : type;

  const hasAnyPhoto = !!(imageData || imagePreview || eggImageData || eggImagePreview || hatchedImageData || hatchedImagePreview);

  const handleSubmit = async () => {
    if (!hasAnyPhoto) {
      toast({ title: "Photo required", description: "Upload at least one image to continue", variant: "destructive" });
      return;
    }
    const priceNum = price.trim() ? parseInt(price) : 0;

    setSubmitting(true);
    try {
      const finalName = name.trim() || (petOnly ? "Unnamed Pet" : "Unnamed Item");
      const payload: any = { name: finalName, description: description.trim() || null, price: priceNum, type: effectiveType, worldId: "all",
        isRefillable: !petOnly && effectiveType !== "pet" && isRefillable };
      payload.adornmentSlot = effectiveType === "costume" ? adornmentSlot : null;
      payload.adornmentEffect = effectiveType === "costume" && adornmentSlot !== "wings" ? (adornmentEffect || null) : null;
      payload.hideAboveHeadPart = effectiveType === "costume" && adornmentSlot === "head" ? hideAboveHeadPart : false;
      if (imageData) payload.imageData = imageData;

      if (effectiveType === "pet") {
        payload.rarity = parseInt(rarity);
        payload.hatchTime = parseInt(hatchTime);
        payload.specialSkill = specialSkill.trim() || null;
        payload.specialSkillType = specialSkillType.trim() || null;
        payload.skillType = skillType || null;
        payload.skillAffects = skillAffects || null;
        // Damage/Heal percent inputs are interpreted by skillType so admins
        // only ever fill in the one that matches what they picked.
        payload.skillDamagePercent =
          (skillType === "damage" || skillType === "poison") && skillDamagePercent.trim()
            ? parseFloat(skillDamagePercent) : null;
        payload.skillHealPercent =
          skillType === "heal" && skillHealPercent.trim()
            ? parseFloat(skillHealPercent) : null;
        payload.petTemplateId = petTemplateId || null;
        payload.facingDirection = facingDirection || null;
        if (eggImageData) payload.eggImageData = eggImageData;
        // Pets don't have a separate shop image — use the egg image for both.
        if (eggImageData) payload.imageData = eggImageData;
        if (hatchedImageData) payload.hatchedImageData = hatchedImageData;
        if (evolutionImageChanged) {
          if (evolutionImageData) payload.evolutionImageData = evolutionImageData;
          else payload.evolutionImageUrl = null;
        }
        payload.statBoostType = null;
        payload.statBoostAmount = null;
        payload.petExp = null;
        payload.healthRestored = null;
        payload.manaRestored = null;
        payload.petsRevived = null;
        payload.petsHealed = null;
        payload.atkBoost = null;
        payload.defBoost = null;
        payload.specialType = null;
        payload.specialAmount = null;
      } else {
        payload.rarity = null;
        payload.hatchTime = null;
        payload.eggImageUrl = null;
        payload.hatchedImageUrl = null;
        payload.evolutionImageUrl = null;
        payload.specialSkill = null;
        payload.skillDamagePercent = null;
        payload.petTemplateId = null;

        if (effectiveType === "power_up") {
          payload.statBoostType = statBoostType;
          payload.statBoostAmount = parseInt(statBoostAmount) || 10;
        } else if (effectiveType === "edibles") {
          payload.statBoostType = "lvl";
          payload.statBoostAmount = parseInt(edibleLvlPoints) || 5;
        } else {
          payload.statBoostType = null;
          payload.statBoostAmount = null;
        }

        payload.petExp = effectiveType === "gift" || effectiveType === "edibles"
          ? Math.max(0, Math.min(1000000, parseInt(petExp, 10) || 0)) : null;

        if (effectiveType === "gift") {
          payload.giftPoints = Math.max(0, parseInt(giftPoints) || 0);
        } else {
          payload.giftPoints = null;
        }

        if (effectiveType === "potion") {
          payload.healthRestored = parseInt(healthRestored) || null;
          payload.manaRestored = parseInt(manaRestored) || null;
          payload.petsRevived = parseInt(petsRevived) || null;
          payload.petsHealed = parseInt(petsHealed) || null;
        } else {
          payload.healthRestored = null;
          payload.manaRestored = null;
          payload.petsRevived = null;
          payload.petsHealed = null;
        }

        if (effectiveType === "accessory" || effectiveType === "clearing") {
          payload.atkBoost    = Number.isNaN(parseInt(atkBoost)) ? 0 : parseInt(atkBoost);
          payload.defBoost    = Number.isNaN(parseInt(defBoost)) ? 0 : parseInt(defBoost);
          payload.healthBoost = Number.isNaN(parseInt(healthBoost)) ? 0 : parseInt(healthBoost);
        } else {
          payload.atkBoost    = null;
          payload.defBoost    = null;
          payload.healthBoost = null;
        }

        if (effectiveType === "clearing") {
          payload.clearingSlot = clearingSlot;
          payload.clearingAttackStyle = clearingSlot === "weapon" ? clearingAttackStyle : null;
        } else {
          payload.clearingSlot = null;
          payload.clearingAttackStyle = null;
        }

        if (effectiveType === "special") {
          payload.specialType = specialType;
          payload.specialAmount = specialType === "fill_evolution_node"
            ? null
            : (parseInt(specialAmount) || 10);
        } else {
          payload.specialType = null;
          payload.specialAmount = null;
        }

        if (effectiveType === "fishing") {
          payload.fishingType = fishingType;
          if (fishingType === "fish") {
            payload.starRarity = parseInt(starRarity) || 1;
            payload.baitCatchBoost = null;
            payload.rarityBoostPercent = null;
            payload.baitRarityBoostStar = null;
            payload.poleMaxUses = null;
          } else if (fishingType === "bait") {
            payload.starRarity = null;
            payload.baitCatchBoost = null;
            payload.rarityBoostPercent = parseInt(rarityBoostPercent) || 0;
            payload.baitRarityBoostStar = parseInt(baitRarityBoostStar) || null;
            payload.poleMaxUses = null;
          } else if (fishingType === "pole") {
            payload.starRarity = null;
            payload.baitCatchBoost = null;
            payload.rarityBoostPercent = null;
            payload.baitRarityBoostStar = null;
            payload.poleMaxUses = parseInt(poleMaxUses) || null;
          }
        } else if (effectiveType !== "clearing" && effectiveType !== "accessory") {
          payload.fishingType = null;
          payload.starRarity = null;
          payload.baitCatchBoost = null;
          payload.rarityBoostPercent = null;
          payload.baitRarityBoostStar = null;
          payload.poleMaxUses = null;
        }
        if (effectiveType === "clearing" || effectiveType === "accessory") {
          payload.starRarity = Math.max(1, Math.min(5, parseInt(starRarity) || 1));
        }
      }

      if (item) {
        await apiRequest("PATCH", `/api/admin/shop/${item.id}`, payload);
        toast({ title: "Updated", description: `${petOnly ? "Pet" : "Item"} updated successfully` });
      } else {
        await apiRequest("POST", "/api/admin/shop", payload);
        toast({ title: "Created", description: `${petOnly ? "Pet" : "Item"} added to game` });
      }
      onSuccess();
    } catch {
      toast({ title: "Failed", description: "Could not save", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle = { background: "rgba(242,232,208,0.9)", border: "1px solid #8b5e3c", color: "#2a1a0a" };
  const accentColor = petOnly ? "#ffb347" : "#7fffd4";
  const accentBg = petOnly
    ? "linear-gradient(135deg, #8b4513 0%, #5c3a1e 100%)"
    : "linear-gradient(135deg, #2d6a4f 0%, #1a4a2e 100%)";
  const accentBorder = petOnly ? "rgba(255,179,71,0.4)" : "rgba(127,255,212,0.4)";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ maxWidth: "768px", margin: "0 auto", left: 0, right: 0 }}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div
        className="relative w-[90%] max-w-sm rounded-lg p-5 animate-slide-up overflow-y-auto"
        style={{
          background: "linear-gradient(135deg, rgba(30,15,5,0.97) 0%, rgba(60,35,10,0.97) 100%)",
          border: `1px solid ${petOnly ? "rgba(255,179,71,0.5)" : "rgba(212,160,23,0.5)"}`,
          boxShadow: "0 8px 40px rgba(0,0,0,0.7)",
          maxHeight: "calc(85*var(--vh))",
        }}
      >
        <button
          data-testid="button-close-item-form"
          onClick={onClose}
          className="absolute -top-3 -right-3 w-8 h-8 rounded-full flex items-center justify-center"
          style={{ background: "linear-gradient(135deg, #5c3a1e 0%, #3a2010 100%)", border: "2px solid rgba(212,160,23,0.6)", color: "#f0c040", cursor: "pointer", fontSize: "14px", fontWeight: "bold" }}
        >
          X
        </button>

        <h3 className="font-fantasy text-center text-base tracking-widest mb-2" style={{ color: accentColor }}>
          {item ? (petOnly ? "Edit Pet" : "Edit Item") : (petOnly ? "Add Pet" : "Add Item")}
        </h3>

        {petOnly && onOpenParts && (
          <div className="flex justify-center mb-4">
            <button
              data-testid="button-open-pet-parts"
              type="button"
              disabled={!item}
              onClick={() => {
                if (item) onOpenParts(item);
              }}
              title={!item ? "Save the pet first to attach parts" : "Open the parts editor"}
              className="font-fantasy text-[11px] tracking-wider px-4 py-1.5 rounded-md disabled:opacity-40"
              style={{
                background: "linear-gradient(135deg, rgba(94,234,212,0.22) 0%, rgba(45,212,191,0.16) 100%)",
                border: "1px solid rgba(94,234,212,0.5)",
                color: "#5eead4",
                cursor: !item ? "not-allowed" : "pointer",
              }}
            >
              ✦ Parts
            </button>
          </div>
        )}

        <div className="space-y-3">
          {!petOnly && (
            <ImageUpload
              label="Shop Image (PNG)"
              preview={imagePreview}
              onSelect={(d) => { setImageData(d); setImagePreview(d); }}
              onRemove={() => { setImageData(null); setImagePreview(null); }}
              inputId="admin-shop-item-img"
            />
          )}

          <div>
            <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">
              {petOnly ? "Species" : "Name"}
            </label>
            <input
              data-testid="input-item-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={petOnly ? "Species name" : "Item name"}
              className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
              style={inputStyle}
            />
          </div>

          <div>
            <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">
              Description
            </label>
            <textarea
              data-testid="input-item-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Shown in shops and when players open this item's card"
              maxLength={600}
              rows={3}
              className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none resize-y"
              style={inputStyle}
            />
            <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-1 text-right">
              {description.length}/600
            </p>
          </div>

          <div>
            <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">{type === "costume" ? "Adornment Price" : "Price"}</label>
            <input
              data-testid="input-item-price"
              type="number"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="0"
              min="0"
              className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
              style={inputStyle}
            />
          </div>

          {/* Type selector — only shown in items section */}
          {!petOnly && (
            <div>
              <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Type</label>
              <select
                data-testid="select-item-type"
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                style={inputStyle}
              >
                {NON_PET_TYPES.map((t) => (
                  <option key={t} value={t}>{formatTypeName(t)}</option>
                ))}
              </select>
            </div>
          )}

          {!petOnly && effectiveType === "costume" && (
            <div>
              <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Adornment Type</label>
              <select
                data-testid="select-adornment-slot"
                value={adornmentSlot}
                onChange={(e) => setAdornmentSlot(e.target.value as AdornmentSlotKey)}
                className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                style={inputStyle}
              >
                {ADORNMENT_SLOT_DEFINITIONS.map((space) => (
                  <option key={space.key} value={space.key}>{space.label}</option>
                ))}
              </select>
              <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-1">Choose how this adornment is equipped. Wings uses one Wings slot; the uploaded artwork is mirrored automatically into a left/right pair.</p>
              {adornmentSlot === "wings" ? (
                <div
                  data-testid="adornment-wings-effect"
                  className="mt-3 rounded-md px-3 py-2"
                  style={{ background: "rgba(127,255,212,.06)", border: "1px solid rgba(127,255,212,.24)" }}
                >
                  <p className="font-fantasy text-[#d9c291] text-[9px] tracking-wider">Wings behavior</p>
                  <p className="mt-0.5 font-fantasy text-[#6a5840] text-[7px] leading-3 tracking-wide">
                    Upload the wing adornment once. The game mirrors it into a front-facing left/right pair and gently opens and closes the wings together. No separate wing spots are needed.
                  </p>
                </div>
              ) : (
                <div className="mt-3">
                  <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Effects</label>
                  <select
                    data-testid="select-adornment-effect"
                    value={adornmentEffect}
                    onChange={(e) => setAdornmentEffect(e.target.value as AdornmentItemEffect | "")}
                    className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                    style={inputStyle}
                  >
                    <option value="">Use fitted/default motion</option>
                    {adornmentEffect === "follow_part" && <option value="follow_part">Existing Follow Part (set new fittings in Pet Parts)</option>}
                    {ADORNMENT_ITEM_EFFECTS.filter(effect => effect !== "follow_part").map((effect) => (
                      <option key={effect} value={effect}>{ADORNMENT_ITEM_EFFECT_LABELS[effect]}</option>
                    ))}
                  </select>
                  <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-1">
                    Applies wherever this adornment is equipped. Set Follow Part for each regular or evolution fitting in Add/Edit Pet Parts. Don't Move keeps the fitted artwork fixed to the pet canvas.
                  </p>
                </div>
              )}
              {adornmentSlot === "head" && (
                <div
                  className="mt-3 flex items-center justify-between gap-3 rounded-md px-3 py-2"
                  style={{ background: "rgba(0,0,0,.18)", border: "1px solid rgba(212,160,23,.22)" }}
                >
                  <div className="min-w-0">
                    <p className="font-fantasy text-[#d9c291] text-[9px] tracking-wider">Hide Above Head Pet Part</p>
                    <p className="mt-0.5 font-fantasy text-[#6a5840] text-[7px] leading-3 tracking-wide">When equipped, this Head adornment hides the pet part labeled Above Head.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hideAboveHeadPart}
                    data-testid="toggle-head-adornment-hide-above-head"
                    onClick={() => setHideAboveHeadPart((current) => !current)}
                    className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
                    style={{
                      background: hideAboveHeadPart ? "#2d6a4f" : "rgba(90,72,52,.8)",
                      border: `1px solid ${hideAboveHeadPart ? "rgba(127,255,212,.55)" : "rgba(168,152,120,.45)"}`,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 h-4.5 w-4.5 rounded-full transition-all"
                      style={{
                        width: 18,
                        height: 18,
                        left: hideAboveHeadPart ? 21 : 2,
                        background: hideAboveHeadPart ? "#b7f7dc" : "#d1c2a4",
                        boxShadow: "0 1px 4px rgba(0,0,0,.5)",
                      }}
                    />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Pet-specific fields — always shown in pet section */}
          {petOnly && (
            <>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Rarity</label>
                <select
                  data-testid="select-rarity"
                  value={rarity}
                  onChange={(e) => setRarity(e.target.value)}
                  className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                  style={inputStyle}
                >
                  {[1, 2, 3, 4, 5].map((r) => (
                    <option key={r} value={r}>{"★".repeat(r)} ({r} Star{r > 1 ? "s" : ""})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Hatch Time (hours)</label>
                <input
                  data-testid="input-hatch-time"
                  type="number"
                  value={hatchTime}
                  onChange={(e) => setHatchTime(e.target.value)}
                  placeholder="1"
                  min="1"
                  className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                  style={inputStyle}
                />
              </div>
              {/* ── Skill section divider ───────────────────────────────────── */}
              <div className="col-span-full mt-2">
                <div className="border-t border-[#a89878]/30 mb-2" />
                <div className="font-fantasy text-[#d4c2a0] text-xs tracking-widest uppercase mb-2">Skill</div>
              </div>
              <div className="col-span-full">
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Skill Name</label>
                <input
                  data-testid="input-special-skill"
                  type="text"
                  value={specialSkill}
                  onChange={(e) => setSpecialSkill(e.target.value)}
                  placeholder="Display name shown to players..."
                  className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                  style={inputStyle}
                />
              </div>
              {/* Skill Type — what the skill DOES (drives the targeting/effect). */}
              <div className="col-span-full">
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Skill Type</label>
                <select
                  data-testid="select-skill-type"
                  value={skillType}
                  onChange={(e) => handleSkillTypeChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-md font-fantasy text-sm outline-none"
                  style={inputStyle}
                >
                  <option value="">— None —</option>
                  <option value="damage">Damage — one big attack on the target</option>
                  <option value="heal">Heal — restore HP to the target</option>
                  <option value="revive">Revive — bring fainted allies back</option>
                  <option value="poison">Poison — damage over time (3/4/5 turns by rarity)</option>
                  <option value="stun">Stun — enemy can't attack for 5 turns</option>
                </select>
              </div>

              {/* Skill Style — purely the visual look. */}
              <div className="col-span-full">
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Skill Style</label>
                <select
                  data-testid="select-special-skill-type"
                  value={specialSkillType}
                  onChange={(e) => setSpecialSkillType(e.target.value)}
                  className="w-full px-3 py-2 rounded-md font-fantasy text-sm outline-none"
                  style={inputStyle}
                >
                  <option value="">— None —</option>
                  <option value="Lazer">Lazer</option>
                  <option value="Bubble">Bubble</option>
                  <option value="Surrounding Light">Surrounding Light</option>
                  <option value="Large Orb">Large Orb</option>
                  <option value="Missile">Missile</option>
                </select>
                <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">
                  Visual only — what the skill looks like when cast.
                </p>
              </div>

              {/* Affects — who the Skill Type targets. */}
              <div className="col-span-full">
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Affects</label>
                <select
                  data-testid="select-skill-affects"
                  value={skillAffects}
                  onChange={(e) => setSkillAffects(e.target.value)}
                  disabled={!skillType}
                  className="w-full px-3 py-2 rounded-md font-fantasy text-sm outline-none disabled:opacity-50"
                  style={inputStyle}
                >
                  {!skillType && <option value="">Pick a Skill Type first…</option>}
                  {skillType && <option value="">— Choose a target —</option>}
                  {affectsOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>

              {/* Conditional ATK% input — only shown for the types that need a number. */}
              {skillType === "damage" && (
                <div className="col-span-full">
                  <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Attack Power %</label>
                  <input
                    data-testid="input-skill-damage-percent"
                    type="number"
                    value={skillDamagePercent}
                    onChange={(e) => setSkillDamagePercent(e.target.value)}
                    placeholder="e.g. 250 (= 2.5× ATK added to the attack)"
                    min="0"
                    step="0.5"
                    className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                    style={inputStyle}
                  />
                  <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">
                    Percent of the pet's ATK added on top of the regular attack power.
                  </p>
                </div>
              )}
              {skillType === "heal" && (
                <div className="col-span-full">
                  <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Heal Power %</label>
                  <input
                    data-testid="input-skill-heal-percent"
                    type="number"
                    value={skillHealPercent}
                    onChange={(e) => setSkillHealPercent(e.target.value)}
                    placeholder="e.g. 50 (= 50% of ATK restored to allies)"
                    min="0"
                    step="0.5"
                    className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                    style={inputStyle}
                  />
                  <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">
                    Percent of the pet's ATK used to restore HP.
                  </p>
                </div>
              )}
              {skillType === "poison" && (
                <div className="col-span-full">
                  <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Poison Power % (per turn)</label>
                  <input
                    data-testid="input-skill-damage-percent"
                    type="number"
                    value={skillDamagePercent}
                    onChange={(e) => setSkillDamagePercent(e.target.value)}
                    placeholder="e.g. 14 (= 14% of ATK each tick)"
                    min="0"
                    step="0.5"
                    className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                    style={inputStyle}
                  />
                  <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">
                    Percent of ATK applied each turn. Lasts 3 turns (≤3★), 4 turns (4★), or 5 turns (5★).
                  </p>
                </div>
              )}
              {/* ── Facing direction ────────────────────────────────────── */}
              <div className="col-span-full mt-2">
                <div className="border-t border-[#a89878]/30 mb-2" />
                <div className="font-fantasy text-[#d4c2a0] text-xs tracking-widest uppercase mb-2">KC World Facing</div>
                <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mb-2">
                  Which direction the pet sprite naturally faces — used on Keeper's Central to flip the sprite correctly when walking.
                </p>
                <div className="flex gap-2">
                  {[
                    { value: "",      label: "Not set" },
                    { value: "left",  label: "◀ Faces Left" },
                    { value: "right", label: "Faces Right ▶" },
                  ].map(({ value, label }) => (
                    <button
                      key={value}
                      data-testid={`button-facing-${value || "unset"}`}
                      type="button"
                      onClick={() => setFacingDirection(value)}
                      className="flex-1 py-1.5 rounded-md font-fantasy text-[10px] tracking-wider"
                      style={{
                        background: facingDirection === value
                          ? "linear-gradient(135deg, rgba(255,179,71,0.35) 0%, rgba(255,140,0,0.25) 100%)"
                          : "rgba(242,232,208,0.08)",
                        border: facingDirection === value
                          ? "1px solid rgba(255,179,71,0.7)"
                          : "1px solid rgba(138,120,88,0.3)",
                        color: facingDirection === value ? "#ffb347" : "#a89878",
                        cursor: "pointer",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <ImageUpload
                label="Egg Image (PNG or GIF)"
                preview={eggImagePreview}
                onSelect={(d) => { setEggImageData(d); setEggImagePreview(d); }}
                onRemove={() => { setEggImageData(null); setEggImagePreview(null); }}
                inputId="admin-egg-img"
                allowGif
              />
              <ImageUpload
                label="Hatched Pet Image (PNG or GIF)"
                preview={hatchedImagePreview}
                onSelect={(d) => { setHatchedImageData(d); setHatchedImagePreview(d); }}
                onRemove={() => { setHatchedImageData(null); setHatchedImagePreview(null); }}
                inputId="admin-hatched-img"
                allowGif
              />
              <ImageUpload
                label="Evo Image (still PNG, optional)"
                preview={evolutionImagePreview}
                onSelect={(d) => { setEvolutionImageData(d); setEvolutionImagePreview(d); setEvolutionImageChanged(true); }}
                onRemove={() => { setEvolutionImageData(null); setEvolutionImagePreview(null); setEvolutionImageChanged(true); }}
                inputId="admin-evolution-img"
              />
              <p className="font-fantasy text-[#a89878] text-[9px]">
                Still artwork for an evolved pet where animated parts are not used.
                If omitted, the hatched image is used.
              </p>
            </>
          )}

          {/* A refill capability is independent of the item's other effects or artwork. */}
          {!petOnly && effectiveType !== "pet" && <label data-testid="admin-item-refillable-toggle" className="flex cursor-pointer items-center gap-3 rounded-lg border border-[#b59a60]/40 bg-[#173626]/65 p-3 font-fantasy text-xs text-[#e3ca91]">
            <input type="checkbox" aria-label="Refillable" checked={isRefillable}
              onChange={event => setIsRefillable(event.target.checked)} className="h-4 w-4 accent-[#d4b66c]" />
            <span><strong className="block text-sm">Refillable</strong>
              <small className="text-[#b4b095]">Allow supported charged equipment to refill at designated Water Sources. This flag does not grant water by itself.</small></span>
          </label>}

          {/* Item-type-specific fields */}
          {!petOnly && effectiveType === "power_up" && (
            <>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Stat Boost Type</label>
                <select
                  data-testid="select-stat-boost"
                  value={statBoostType}
                  onChange={(e) => setStatBoostType(e.target.value)}
                  className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                  style={inputStyle}
                >
                  <option value="health">Health (+HP)</option>
                  <option value="atk">Attack (+ATK)</option>
                  <option value="def">Defense (+DEF)</option>
                  <option value="lvl">Level (+LVL Points)</option>
                </select>
              </div>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">
                  {statBoostType === "health" ? "HP Added" : statBoostType === "atk" ? "ATK Added" : statBoostType === "def" ? "DEF Added" : "Levels Added"}
                </label>
                <input
                  data-testid="input-stat-boost-amount"
                  type="number"
                  value={statBoostAmount}
                  onChange={(e) => setStatBoostAmount(e.target.value)}
                  placeholder="10"
                  min="1"
                  className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                  style={inputStyle}
                />
                <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">Consumable - disappears after use on a pet</p>
              </div>
            </>
          )}

          {!petOnly && (effectiveType === "decor" || effectiveType === "object") && (
            <p className="font-fantasy text-[#7fbfb0] text-[8px] tracking-wider text-center">
              {effectiveType === "object"
                ? "Objects are home-scene items and do not count toward home decor limits."
                : "Decor items are cosmetic home decorations and count toward home decor limits."}
            </p>
          )}

          {!petOnly && effectiveType === "edibles" && (
            <>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">+Feed Points when fed</label>
                <input
                  data-testid="input-edible-feed-points"
                  type="number"
                  value={edibleLvlPoints}
                  onChange={(e) => setEdibleLvlPoints(e.target.value)}
                  placeholder="5"
                  min="1"
                  className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                  style={inputStyle}
                />
                <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">Feed points added to a pet when this edible is fed to them</p>
              </div>
              <PetExpInput value={petExp} onChange={setPetExp} />
              <p className="font-fantasy text-[#86efac] text-[8px] tracking-wider text-center">Edibles can be fed to pets from the Pet House page</p>
            </>
          )}

          {!petOnly && effectiveType === "gift" && (
            <>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">+Loyalty Points when gifted</label>
                <input
                  data-testid="input-gift-points"
                  type="number"
                  value={giftPoints}
                  onChange={(e) => setGiftPoints(e.target.value)}
                  placeholder="100"
                  min="1"
                  max="1000"
                  className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                  style={inputStyle}
                />
                <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">Loyalty points added to a pet's bar when this gift is given (cap 1000)</p>
              </div>
              <PetExpInput value={petExp} onChange={setPetExp} />
              <p className="font-fantasy text-[#ec4899] text-[8px] tracking-wider text-center">Gifts can only be given on the Pet Care page — they're consumed on use</p>
            </>
          )}

          {!petOnly && effectiveType === "potion" && (
            <>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Health Restored</label>
                <input data-testid="input-health-restored" type="number" value={healthRestored} onChange={(e) => setHealthRestored(e.target.value)} placeholder="0" min="0" className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle} />
                <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">HP healed in battle</p>
              </div>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Mana Restored</label>
                <input data-testid="input-mana-restored" type="number" value={manaRestored} onChange={(e) => setManaRestored(e.target.value)} placeholder="0" min="0" className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle} />
                <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">MP recovered in battle</p>
              </div>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Pets Revived</label>
                <input data-testid="input-pets-revived" type="number" value={petsRevived} onChange={(e) => setPetsRevived(e.target.value)} placeholder="0" min="0" className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle} />
                <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">Number of knocked pets revived (highest stats first)</p>
              </div>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Pets Healed</label>
                <input data-testid="input-pets-healed" type="number" value={petsHealed} onChange={(e) => setPetsHealed(e.target.value)} placeholder="1" min="1" className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle} />
                <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">How many alive pets receive the heal (default 1)</p>
              </div>
              <p className="font-fantasy text-[#ff9999] text-[8px] tracking-wider text-center">Potions are consumables - battle use only</p>
            </>
          )}

          {!petOnly && (effectiveType === "accessory" || effectiveType === "clearing") && (
            <>
              {effectiveType === "clearing" && <>
                <div>
                  <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Armor Slot</label>
                  <select data-testid="select-clearing-slot" value={clearingSlot} onChange={(e) => setClearingSlot(e.target.value as typeof clearingSlot)} className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle}>
                    <option value="helmet">Helm</option><option value="weapon">Weapon</option><option value="armor">Armor</option><option value="boots">Boots</option><option value="charm">Charm</option>
                  </select>
                </div>
                {clearingSlot === "weapon" && <div>
                  <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Attack Style</label>
                  <select data-testid="select-clearing-attack-style" value={clearingAttackStyle} onChange={(e) => setClearingAttackStyle(e.target.value as typeof clearingAttackStyle)} className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle}><option value="sword_slash">Sword Slash</option><option value="staff_orb">Staff Orb</option><option value="default">Other/Default</option></select>
                </div>}
              </>}
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Star Rarity (1–5)</label>
                <select data-testid={effectiveType === "accessory" ? "select-accessory-stars" : "select-clearing-stars"} value={starRarity} onChange={(e) => setStarRarity(e.target.value)} className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle}>
                  {[1, 2, 3, 4, 5].map(stars => <option key={stars} value={stars}>{"★".repeat(stars)} ({stars} Star{stars > 1 ? "s" : ""})</option>)}
                </select>
              </div>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">ATK Boost (when equipped)</label>
                <input data-testid="input-atk-boost" type="number" value={atkBoost} onChange={(e) => setAtkBoost(e.target.value)} placeholder="0" min="0" className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle} />
              </div>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">DEF Boost (when equipped)</label>
                <input data-testid="input-def-boost" type="number" value={defBoost} onChange={(e) => setDefBoost(e.target.value)} placeholder="0" min="0" className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle} />
              </div>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Health Boost (when equipped)</label>
                <input data-testid="input-health-boost" type="number" value={healthBoost} onChange={(e) => setHealthBoost(e.target.value)} placeholder="0" min="0" className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none" style={inputStyle} />
              </div>
              <p className="font-fantasy text-[#7fbfb0] text-[8px] tracking-wider text-center">{effectiveType === "clearing" ? "Armor is worn by the player character. Existing clearing combat bonuses still apply. Attach wearable artwork in Avatar → Equipment." : "Accessories are equippable — stats added when worn, removed when unequipped."}</p>
            </>
          )}

          {!petOnly && effectiveType === "special" && (
            <>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Special Effect</label>
                <select
                  data-testid="select-special-type"
                  value={specialType}
                  onChange={(e) => setSpecialType(e.target.value)}
                  className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                  style={inputStyle}
                >
                  <option value="hatch_time">Reduce Hatching Time</option>
                  <option value="level">Level Up Points</option>
                  <option value="fill_evolution_node">Completely fill a node</option>
                </select>
              </div>
              {specialType === "fill_evolution_node" ? (
                <div
                  data-testid="special-fill-node-note"
                  className="rounded-lg px-3 py-2 text-center"
                  style={{ background: "rgba(52,211,153,.08)", border: "1px solid rgba(52,211,153,.25)" }}
                >
                  <p className="font-fantasy text-[#7fffd4] text-[9px] tracking-wider">
                    Completes exactly the evolution node currently being filled. No amount is required.
                  </p>
                </div>
              ) : (
                <div>
                  <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">
                    {specialType === "hatch_time" ? "Minutes Reduced" : "Level Points Added"}
                  </label>
                  <input
                    data-testid="input-special-amount"
                    type="number"
                    value={specialAmount}
                    onChange={(e) => setSpecialAmount(e.target.value)}
                    placeholder="10"
                    min="1"
                    className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                    style={inputStyle}
                  />
                  <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">
                    {specialType === "hatch_time" ? "1 = 1 minute off hatching time" : "1 = 1 level point towards leveling up"}
                  </p>
                </div>
              )}
              <p className="font-fantasy text-[#f0c040] text-[8px] tracking-wider text-center">Special items do NOT count toward a pet's limited power-up uses</p>
            </>
          )}

          {!petOnly && effectiveType === "fishing" && (
            <>
              <div>
                <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Fishing Item Type</label>
                <select
                  data-testid="select-fishing-type"
                  value={fishingType}
                  onChange={(e) => setFishingType(e.target.value)}
                  className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                  style={inputStyle}
                >
                  <option value="fish">Fish (catchable in ponds)</option>
                  <option value="pole">Fishing Pole</option>
                  <option value="bait">Bait</option>
                </select>
              </div>
              {fishingType === "fish" && (
                <div>
                  <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Star Rarity (1–5)</label>
                  <select
                    data-testid="select-star-rarity"
                    value={starRarity}
                    onChange={(e) => setStarRarity(e.target.value)}
                    className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                    style={inputStyle}
                  >
                    <option value="1">★ (1 Star — Common, 60% weight)</option>
                    <option value="2">★★ (2 Stars — Uncommon, 24% weight)</option>
                    <option value="3">★★★ (3 Stars — Rare, 10% weight)</option>
                    <option value="4">★★★★ (4 Stars — Epic, 4% weight)</option>
                    <option value="5">★★★★★ (5 Stars — Legendary, 2% weight)</option>
                  </select>
                  <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">Higher rarity = harder to catch. Weights: 1★ 60%, 2★ 24%, 3★ 10%, 4★ 4%, 5★ 2%</p>
                </div>
              )}
              {fishingType === "bait" && (
                <div className="flex flex-col gap-3">
                  <div>
                    <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Rarity Boost (%)</label>
                    <input
                      data-testid="input-bait-boost"
                      type="number"
                      value={rarityBoostPercent}
                      onChange={(e) => setRarityBoostPercent(e.target.value)}
                      placeholder="e.g. 40"
                      min="0"
                      max="500"
                      className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Target Star Rarity</label>
                    <select
                      data-testid="select-bait-rarity-star"
                      value={baitRarityBoostStar}
                      onChange={(e) => setBaitRarityBoostStar(e.target.value)}
                      className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                      style={inputStyle}
                    >
                      <option value="2">★★ 2 Stars</option>
                      <option value="3">★★★ 3 Stars</option>
                      <option value="4">★★★★ 4 Stars</option>
                      <option value="5">★★★★★ 5 Stars</option>
                    </select>
                    <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">
                      When this bait is equipped, the selected star rarity fish will appear {rarityBoostPercent || "0"}% more often than other fish.
                    </p>
                  </div>
                </div>
              )}
              {fishingType === "pole" && (
                <div>
                  <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">Max Uses (0 = unlimited)</label>
                  <input
                    data-testid="input-pole-max-uses"
                    type="number"
                    value={poleMaxUses}
                    onChange={(e) => setPoleMaxUses(e.target.value)}
                    placeholder="e.g. 50"
                    min="0"
                    className="w-full px-3 py-2 rounded-md font-sans text-sm outline-none"
                    style={inputStyle}
                  />
                  <p className="font-fantasy text-[#6a5840] text-[8px] tracking-wider mt-0.5">How many catches before this pole breaks. Leave blank for unlimited.</p>
                </div>
              )}
              <p className="font-fantasy text-[#7fd4f0] text-[8px] tracking-wider text-center">
                {fishingType === "fish" ? "Fish are added to pond locations by admins and caught by players." :
                 fishingType === "pole" ? "Poles are sold in shops and equipped by players to go fishing." :
                 "Bait is sold in shops and boosts rare fish catch chance when equipped."}
              </p>
            </>
          )}

          {!hasAnyPhoto && (
            <p className="font-fantasy text-[#a89878] text-[9px] tracking-wider text-center">
              Upload a photo above to enable saving
            </p>
          )}
          <button
            data-testid="button-submit-item"
            onClick={handleSubmit}
            disabled={submitting || !hasAnyPhoto}
            className="w-full py-2.5 rounded-md font-fantasy text-sm tracking-wider transition-transform active:scale-98 disabled:opacity-50"
            style={{ background: accentBg, border: `1px solid ${accentBorder}`, color: accentColor, cursor: hasAnyPhoto ? "pointer" : "not-allowed" }}
          >
            {submitting ? "Saving..." : item ? `Update ${petOnly ? "Pet" : "Item"}` : `Add to Game`}
          </button>
        </div>
      </div>
    </div>
  );
}

function ImageUpload({
  label,
  preview,
  onSelect,
  onRemove,
  inputId,
  allowGif = false,
}: {
  label: string;
  preview: string | null;
  onSelect: (data: string) => void;
  onRemove: () => void;
  inputId: string;
  allowGif?: boolean;
}) {
  const { toast } = useToast();
  const allowedTypes = allowGif ? ["image/png", "image/gif"] : ["image/png"];
  const acceptStr = allowGif ? "image/png,image/gif" : "image/png";
  const formatLabel = allowGif ? "PNG or GIF" : "PNG only";

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // Allow selecting the same file again after Remove.
    if (!file) return;
    if (!allowedTypes.includes(file.type)) {
      toast({ title: "Invalid format", description: formatLabel, variant: "destructive" });
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      toast({ title: "Too large", description: "Max 20MB", variant: "destructive" });
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    onSelect(dataUrl);
  };

  return (
    <div>
      <label className="font-fantasy text-[#a89878] text-[10px] tracking-wider block mb-1">{label}</label>
      <div className="flex items-center gap-2">
        <div
          className="w-16 h-16 rounded-md flex items-center justify-center overflow-hidden flex-shrink-0 cursor-pointer"
          style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(212,160,23,0.3)" }}
          onClick={() => (document.getElementById(inputId) as HTMLInputElement)?.click()}
        >
          {preview ? (
            <img src={preview} alt="" className="w-full h-full object-contain" />
          ) : (
            <span className="text-[#d4a017] text-lg">+</span>
          )}
        </div>
        <input id={inputId} type="file" accept={acceptStr} onChange={handleFile} className="hidden" />
        <div className="flex-1 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => (document.getElementById(inputId) as HTMLInputElement)?.click()}
            className="w-full py-1.5 rounded-md font-fantasy text-[9px] tracking-wider"
            style={{ background: "linear-gradient(135deg, #5c3a1e 0%, #8b5e3c 100%)", border: "1px solid rgba(212,160,23,0.4)", color: "#f0c040", cursor: "pointer" }}
          >
            {preview ? "Change" : "Upload"}
          </button>
          {preview && (
            <button
              type="button"
              onClick={onRemove}
              className="w-full py-1 rounded-md font-fantasy text-[8px] tracking-wider"
              style={{ background: "rgba(139,0,0,0.3)", border: "1px solid rgba(200,50,50,0.3)", color: "#ff9999", cursor: "pointer" }}
            >
              Remove
            </button>
          )}
          <span className="font-fantasy text-[#6a5840] text-[7px] tracking-wider">{formatLabel} - max 20MB</span>
        </div>
      </div>
    </div>
  );
}

export function ItemPickerModal({
  items,
  cards = [],
  homeBundles = [],
  homeDecor = [],
  onSelect,
  onSelectCard,
  onSelectHomeBundle,
  onSelectHomeDecor,
  onClose,
  title = "Select Item",
}: {
  items: ShopItemFull[];
  cards?: CardDefinition[];
  homeBundles?: RewardHouseBundleOption[];
  homeDecor?: RewardHomeDecorOption[];
  onSelect: (item: ShopItemFull) => void;
  onSelectCard?: (card: CardDefinition) => void;
  onSelectHomeBundle?: (bundle: RewardHouseBundleOption) => void;
  onSelectHomeDecor?: (decor: RewardHomeDecorOption) => void;
  onClose: () => void;
  title?: string;
}) {
  const [search, setSearch] = useState("");
  const [activeGroup, setActiveGroup] = useState<"all" | GameItemGroupKey | "cards">("all");
  const [activeCategory, setActiveCategory] = useState<"all" | ItemCategoryKey>("all");
  const cardsEnabled = !!onSelectCard;
  const homeBundlesEnabled = !!onSelectHomeBundle;
  const homeDecorEnabled = !!onSelectHomeDecor;
  const CARD_TAB = { key: "cards" as const, label: "Cards", color: "#f6d365" };
  const HOME_BUNDLE_COLOR = "#86efac";
  const HOME_DECOR_COLOR = "#bef264";
  const groupColors: Record<GameItemGroupKey, string> = {
    pets: "#f9a8d4",
    fish: "#67e8f9",
    home: "#bef264",
    avatars: "#d6bd76",
    items: "#fde68a",
  };

  const normalizedSearch = search.trim().toLowerCase();
  const matchesSearch = (item: ShopItemFull) =>
    !normalizedSearch || item.name.toLowerCase().includes(normalizedSearch);

  const matchesCategory = (item: ShopItemFull) => {
    const category = getItemCategory(item);
    if (activeGroup === "cards") return false;
    if (activeGroup !== "all" && getGameItemGroup(category) !== activeGroup) return false;
    return activeCategory === "all" || category === activeCategory;
  };

  const filtered = items.filter(item => matchesSearch(item) && matchesCategory(item));
  const filteredCards = cardsEnabled && (activeGroup === "all" || activeGroup === "cards")
    ? cards
        .filter(card => !normalizedSearch || card.name.toLowerCase().includes(normalizedSearch))
        .sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name))
    : [];
  const filteredHomeBundles = homeBundlesEnabled
    && (activeGroup === "all" || activeGroup === "home")
    && (activeCategory === "all" || activeCategory === "homes")
    ? homeBundles
        .filter(bundle => !normalizedSearch || bundle.name.toLowerCase().includes(normalizedSearch))
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];
  const filteredHomeDecor = homeDecorEnabled
    && (activeGroup === "all" || activeGroup === "home")
    && (activeCategory === "all" || activeCategory === "decor")
    ? homeDecor
        .filter(decor => !normalizedSearch || decor.name.toLowerCase().includes(normalizedSearch))
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  const sorted = [...filtered].sort((a, b) => {
    const aCat = getItemCategory(a);
    const bCat = getItemCategory(b);
    const ai = GAME_ITEM_CATEGORY_ORDER.indexOf(aCat);
    const bi = GAME_ITEM_CATEGORY_ORDER.indexOf(bCat);
    if (ai !== bi) return ai - bi;
    return a.name.localeCompare(b.name);
  });

  const subcategories = activeGroup !== "all" && activeGroup !== "cards"
    ? gameItemCategoriesForGroup(activeGroup)
    : [];
  const showHeaders = activeCategory === "all";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center" style={{ maxWidth: "768px", margin: "0 auto", left: 0, right: 0 }}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div
        className="relative w-[90%] max-w-sm rounded-lg p-4 animate-slide-up"
        style={{
          background: "linear-gradient(135deg, rgba(20,10,3,0.98) 0%, rgba(45,25,8,0.98) 100%)",
          border: "1px solid rgba(192,132,252,0.5)",
          boxShadow: "0 8px 40px rgba(0,0,0,0.8)",
          maxHeight: "calc(80*var(--vh))",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <button
          onClick={onClose}
          className="absolute -top-3 -right-3 w-8 h-8 rounded-full flex items-center justify-center"
          style={{ background: "linear-gradient(135deg, #5c3a1e 0%, #3a2010 100%)", border: "2px solid rgba(212,160,23,0.6)", color: "#f0c040", cursor: "pointer", fontSize: "14px", fontWeight: "bold" }}
        >
          X
        </button>

        <h4 className="font-fantasy text-[#c084fc] text-xs tracking-wider text-center mb-3">{title}</h4>

        {/* Shared game taxonomy: Pets / Fish / Home / Items, then their subcategories. */}
        <div className="flex flex-wrap gap-1 mb-1" data-testid="item-picker-group-tabs">
          <button
            type="button"
            onClick={() => { setActiveGroup("all"); setActiveCategory("all"); }}
            className="px-2 py-1 rounded-full font-fantasy text-[8px] tracking-wider"
            style={{
              background: activeGroup === "all" ? "rgba(168,152,120,.18)" : "rgba(0,0,0,.25)",
              border: activeGroup === "all" ? "1px solid rgba(168,152,120,.55)" : "1px solid rgba(212,160,23,.12)",
              color: activeGroup === "all" ? "#d6c9ad" : "#6a5840",
            }}
          >
            All
          </button>
          {GAME_ITEM_GROUPS.map(group => {
            const color = groupColors[group.key];
            const active = activeGroup === group.key;
            return (
              <button
                type="button"
                key={group.key}
                data-testid={`button-item-group-${group.key}`}
                onClick={() => { setActiveGroup(group.key); setActiveCategory("all"); }}
                className="px-2 py-1 rounded-full font-fantasy text-[8px] tracking-wider"
                style={{
                  background: active ? `${color}22` : "rgba(0,0,0,.25)",
                  border: active ? `1px solid ${color}88` : "1px solid rgba(212,160,23,.12)",
                  color: active ? color : "#6a5840",
                }}
              >
                {group.label}
              </button>
            );
          })}
          {cardsEnabled && (
            <button
              type="button"
              data-testid="button-item-group-cards"
              onClick={() => { setActiveGroup("cards"); setActiveCategory("all"); }}
              className="px-2 py-1 rounded-full font-fantasy text-[8px] tracking-wider"
              style={{
                background: activeGroup === "cards" ? `${CARD_TAB.color}22` : "rgba(0,0,0,.25)",
                border: activeGroup === "cards" ? `1px solid ${CARD_TAB.color}88` : "1px solid rgba(212,160,23,.12)",
                color: activeGroup === "cards" ? CARD_TAB.color : "#6a5840",
              }}
            >
              Cards
            </button>
          )}
        </div>
        {subcategories.length > 0 && (
          <div className="flex gap-1 overflow-x-auto pb-1 mb-1" data-testid="item-picker-subcategory-tabs">
            <button
              type="button"
              onClick={() => setActiveCategory("all")}
              className="px-2 py-0.5 rounded-full font-fantasy text-[8px] whitespace-nowrap"
              style={{
                border: activeCategory === "all" ? "1px solid rgba(240,192,64,.55)" : "1px solid rgba(212,160,23,.12)",
                color: activeCategory === "all" ? "#f0c040" : "#806e50",
                background: "rgba(0,0,0,.22)",
              }}
            >
              All {GAME_ITEM_GROUPS.find(group => group.key === activeGroup)?.label}
            </button>
            {subcategories.map(category => {
              const meta = ITEM_CATEGORIES.find(entry => entry.key === category);
              const enabled = category !== "homes" || homeBundlesEnabled;
              const decorEnabled = category !== "decor" || homeDecorEnabled || items.some(item => getItemCategory(item) === "decor");
              if (!enabled || !decorEnabled) return null;
              return (
                <button
                  type="button"
                  key={category}
                  data-testid={`button-item-category-${category}`}
                  onClick={() => setActiveCategory(category)}
                  className="px-2 py-0.5 rounded-full font-fantasy text-[8px] whitespace-nowrap"
                  style={{
                    border: activeCategory === category ? `1px solid ${meta?.color ?? "#f0c040"}88` : "1px solid rgba(212,160,23,.12)",
                    color: activeCategory === category ? meta?.color ?? "#f0c040" : "#806e50",
                    background: "rgba(0,0,0,.22)",
                  }}
                >
                  {GAME_ITEM_CATEGORY_LABELS[category]}
                </button>
              );
            })}
          </div>
        )}

        <input
          data-testid="input-item-search"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search..."
          className="w-full px-3 py-2 rounded-md font-sans text-xs outline-none mb-2"
          style={{ background: "rgba(242,232,208,0.9)", border: "1px solid #8b5e3c", color: "#2a1a0a" }}
        />

        <div className="overflow-y-auto flex-1 space-y-1">
          {sorted.length === 0
            && filteredCards.length === 0
            && filteredHomeBundles.length === 0
            && filteredHomeDecor.length === 0 ? (
            <p className="font-fantasy text-[#a89878] text-xs text-center py-4">No rewards found</p>
          ) : (
            <>
              {sorted.length > 0 && (() => {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const elements: any[] = [];
                let lastCat = "";
                sorted.forEach(item => {
                  const cat = getItemCategory(item);
                  const catMeta = ITEM_CATEGORIES.find(c => c.key === cat);
                  if (showHeaders && cat !== lastCat) {
                    lastCat = cat;
                    elements.push(
                      <p
                        key={`hdr-${cat}`}
                        className="font-fantasy text-[8px] tracking-widest uppercase pt-2 pb-0.5 px-1"
                        style={{ color: catMeta?.color ?? "#a89878" }}
                      >
                        {catMeta?.label ?? cat}
                      </p>
                    );
                  }
                  const displayImg = item.type === "pet" && item.eggImageUrl ? item.eggImageUrl : item.imageUrl;
                  const displayFallback = item.type === "pet" && item.eggImageUrl ? (item.imageUrl ?? undefined) : undefined;
                  const catColor = catMeta?.color ?? "#f0c040";
                  const effectText = getItemEffectText(item);
                  elements.push(
                    <button
                      key={item.id}
                      data-testid={`button-pick-item-${item.id}`}
                      onClick={() => onSelect(item)}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-left transition-all active:scale-95"
                      style={{
                        background: "rgba(0,0,0,0.3)",
                        border: `1px solid ${catColor}22`,
                        cursor: "pointer",
                      }}
                    >
                      <div className="w-8 h-8 rounded flex items-center justify-center overflow-hidden flex-shrink-0" style={{ background: "rgba(0,0,0,0.3)" }}>
                        {displayImg
                          ? <img src={displayImg} alt="" className="w-full h-full object-contain" onError={displayFallback ? (e) => { (e.target as HTMLImageElement).src = displayFallback; } : undefined} />
                          : <span className="text-lg">{item.type === "pet" ? "🥚" : "📦"}</span>
                        }
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-fantasy text-[10px] truncate" style={{ color: catColor }}>{item.name}</p>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-fantasy text-[8px]" style={{ color: `${catColor}70` }}>{catMeta?.label ?? item.type}</p>
                          {effectText && (
                            <p className="font-fantasy text-[8px]" style={{ color: `${catColor}cc` }}>· {effectText}</p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                });
                return elements;
              })()}
              {filteredCards.length > 0 && (
                <>
                  {showHeaders && (
                    <p className="font-fantasy text-[8px] tracking-widest uppercase pt-2 pb-0.5 px-1" style={{ color: CARD_TAB.color }}>
                      Cards
                    </p>
                  )}
                  {filteredCards.map(card => (
                    <button
                      key={card.id}
                      data-testid={`button-pick-card-${card.id}`}
                      onClick={() => onSelectCard?.(card)}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-left transition-all active:scale-95"
                      style={{
                        background: "rgba(0,0,0,0.3)",
                        border: `1px solid ${CARD_TAB.color}33`,
                        cursor: "pointer",
                      }}
                    >
                      <div className="w-8 h-8 rounded flex items-center justify-center overflow-hidden flex-shrink-0" style={{ background: "rgba(0,0,0,0.3)" }}>
                        {card.artworkUrl
                          ? <img src={card.artworkUrl} alt="" className="w-full h-full object-cover" />
                          : <span className="text-lg">🃏</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-fantasy text-[10px] truncate" style={{ color: CARD_TAB.color }}>{card.name}</p>
                        <p className="font-fantasy text-[8px]" style={{ color: "#d6b95f" }}>
                          Card · {"★".repeat(card.rarity)}
                        </p>
                      </div>
                    </button>
                  ))}
                </>
              )}
              {filteredHomeBundles.length > 0 && (
                <>
                  {showHeaders && (
                    <p className="font-fantasy text-[8px] tracking-widest uppercase pt-2 pb-0.5 px-1" style={{ color: HOME_BUNDLE_COLOR }}>
                      Home Bundles
                    </p>
                  )}
                  {filteredHomeBundles.map(bundle => {
                    const imageUrl = bundle.shopImageUrl ?? bundle.bgImageUrl ?? null;
                    return (
                      <button
                        key={bundle.id}
                        data-testid={`button-pick-home-bundle-${bundle.id}`}
                        onClick={() => onSelectHomeBundle?.(bundle)}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-left transition-all active:scale-95"
                        style={{
                          background: "rgba(0,0,0,0.3)",
                          border: `1px solid ${HOME_BUNDLE_COLOR}33`,
                          cursor: "pointer",
                        }}
                      >
                        <div className="w-8 h-8 rounded flex items-center justify-center overflow-hidden flex-shrink-0" style={{ background: "rgba(0,0,0,0.3)" }}>
                          {imageUrl
                            ? <img src={imageUrl} alt="" className="w-full h-full object-contain" />
                            : <span className="text-lg">🏡</span>}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-fantasy text-[10px] truncate" style={{ color: HOME_BUNDLE_COLOR }}>{bundle.name}</p>
                          <p className="font-fantasy text-[8px]" style={{ color: HOME_BUNDLE_COLOR }}>Home Bundle</p>
                        </div>
                      </button>
                    );
                  })}
                </>
              )}
              {filteredHomeDecor.length > 0 && (
                <>
                  {showHeaders && (
                    <p className="font-fantasy text-[8px] tracking-widest uppercase pt-2 pb-0.5 px-1" style={{ color: HOME_DECOR_COLOR }}>
                      Home Decor
                    </p>
                  )}
                  {filteredHomeDecor.map(decor => (
                    <button
                      key={decor.id}
                      data-testid={`button-pick-home-decor-${decor.id}`}
                      onClick={() => onSelectHomeDecor?.(decor)}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-left transition-all active:scale-95"
                      style={{
                        background: "rgba(0,0,0,0.3)",
                        border: `1px solid ${HOME_DECOR_COLOR}33`,
                        cursor: "pointer",
                      }}
                    >
                      <div className="w-8 h-8 rounded flex items-center justify-center overflow-hidden flex-shrink-0" style={{ background: "rgba(0,0,0,0.3)" }}>
                        {decor.imageUrl
                          ? <img src={decor.imageUrl} alt="" className="w-full h-full object-contain" />
                          : <span className="text-lg">🪴</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-fantasy text-[10px] truncate" style={{ color: HOME_DECOR_COLOR }}>{decor.name}</p>
                        <p className="font-fantasy text-[8px]" style={{ color: HOME_DECOR_COLOR }}>Decor</p>
                      </div>
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
