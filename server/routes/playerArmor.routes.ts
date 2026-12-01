import type { Express, RequestHandler } from "express";
import { eq, inArray } from "drizzle-orm";
import { gameSettings, shopItems } from "@shared/schema";
import { ARMOR_ITEM_TYPES, armorArtworkKey, armorArtworkWriteSchema, armorBodySchema, armorSegment,
  emptyArmorArtwork, isArmorItemType, parseArmorArtwork, type EquippedAvatarArmor } from "@shared/playerArmor";
import type { PlayerClothingSegment } from "@shared/playerCharacterClothing";
import type { db as database } from "../db";
import { getClearingLoadout } from "../clearingEquipment";
import { ARMOR_SLOTS } from "@shared/playerArmor";

type Db = typeof database;

async function readArtwork(db: Pick<Db, "select">, itemIds: string[]) {
  if (!itemIds.length) return new Map<string, string>();
  const settings = await db.select({ key: gameSettings.key, value: gameSettings.value })
    .from(gameSettings).where(inArray(gameSettings.key, itemIds.map(armorArtworkKey)));
  return new Map(settings.map(row => [row.key, row.value]));
}

/** Authoritative player loadout: no catalog grants or writes on avatar GET.
 * Read only artwork belonging to inventory that the clearing system considers
 * equipped by this account. Missing artwork is not a fake fitted image. */
export async function readEquippedAvatarArmor(db: Db, userId: string): Promise<EquippedAvatarArmor[]> {
  const loadout = await getClearingLoadout(db, userId);
  const items = ARMOR_SLOTS.flatMap(slot => loadout[slot] ? [loadout[slot]!] : []);
  const settings = await readArtwork(db, items.map(item => item.shopItemId));
  return items.map(item => ({
    inventoryId: item.inventoryId, shopItemId: item.shopItemId, name: item.name, slot: item.slot,
    artwork: parseArmorArtwork(settings.get(armorArtworkKey(item.shopItemId))),
  }));
}

export function registerPlayerArmorRoutes(app: Express, { db, isAdmin, processImage }: {
  db: Db; isAdmin: RequestHandler; processImage: (imageData: string, size: number) => Promise<string>;
}) {
  app.get("/api/admin/player-character/armor", isAdmin, async (_req, res) => {
    try {
      // Source of truth is the live catalog, including legacy/uploaded armor.
      const items = await db.select({ id: shopItems.id, name: shopItems.name, imageUrl: shopItems.imageUrl,
        slot: shopItems.clearingSlot }).from(shopItems).where(inArray(shopItems.type, [...ARMOR_ITEM_TYPES]));
      const settings = await readArtwork(db, items.map(item => item.id));
      res.set("Cache-Control", "private, no-store");
      return res.json(items.sort((a,b) => a.name.localeCompare(b.name)).map(item => ({
        ...item, artwork: parseArmorArtwork(settings.get(armorArtworkKey(item.id))),
      })));
    } catch (error) {
      console.error("[avatar armor] list failed", error);
      return res.status(500).json({ message: "Could not load armor items" });
    }
  });

  app.put("/api/admin/player-character/armor/:id/:body", isAdmin, async (req, res) => {
    const id = String(req.params.id), body = armorBodySchema.safeParse(req.params.body);
    const input = armorArtworkWriteSchema.safeParse(req.body);
    if (!body.success || !input.success) return res.status(400).json({ message: "Choose valid PNG/WebP armor pieces and attachments." });
    try {
      const [item] = await db.select({ type: shopItems.type }).from(shopItems).where(eq(shopItems.id,id)).limit(1);
      if (!item || !isArmorItemType(item.type)) return res.status(404).json({ message: "Armor item not found" });
      const key = armorArtworkKey(id);
      const [old] = await db.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key,key));
      const previous = old ? parseArmorArtwork(old.value) : emptyArmorArtwork();
      if (previous.revision !== input.data.expectedRevision)
        return res.status(409).json({ message: "Armor artwork changed. Reload it before saving." });
      const pieces: PlayerClothingSegment[] = [];
      for (const piece of input.data.pieces) {
        const retained = previous[body.data].find(saved => saved.slot === piece.slot);
        if (!piece.imageData && !retained)
          return res.status(400).json({ message: "Upload an image for every new armor piece." });
        const imageUrl = piece.imageData ? await processImage(piece.imageData,1000) : retained!.imageUrl;
        const backImageUrl = piece.removeBackImage ? undefined : piece.backImageData
          ? await processImage(piece.backImageData,1000) : retained?.backImageUrl;
        pieces.push(armorSegment(piece.slot, piece.partType, imageUrl, piece.sizePct ?? retained?.fit.widthPct ?? 100, backImageUrl));
      }
      const result = await db.transaction(async tx => {
        // Lock the existing catalog item to serialize even the initial save.
        const [currentItem] = await tx.select({ type: shopItems.type }).from(shopItems).where(eq(shopItems.id,id)).for("update");
        if (!currentItem || !isArmorItemType(currentItem.type)) return { status: 404 as const };
        const [current] = await tx.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key,key));
        const saved = parseArmorArtwork(current?.value);
        if (saved.revision !== input.data.expectedRevision) return { status: 409 as const };
        const artwork = { ...saved, [body.data]: pieces, revision: saved.revision + 1 };
        const value = JSON.stringify(artwork);
        await tx.insert(gameSettings).values({ key,value }).onConflictDoUpdate({ target: gameSettings.key, set: { value } });
        return { status: 200 as const, artwork };
      });
      if (result.status !== 200) return res.status(result.status).json({ message: result.status === 409 ? "Armor artwork changed. Reload before saving." : "Armor item not found" });
      return res.json(result.artwork);
    } catch (error) {
      console.error("[avatar armor] save failed", error);
      return res.status(500).json({ message: "Could not save armor artwork" });
    }
  });
}
