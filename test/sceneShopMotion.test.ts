import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { miniPetDefinitions, miniPetParts } from "../shared/schema";
import { sceneShopArtworkMotion, sceneShopItemArt, type SceneShopStockArtwork } from "../shared/sceneShopCatalog";
import { withSceneShopMiniPets } from "../server/sceneMiniPets";
import type { db as database } from "../server/db";

const item = (type: string, overrides: Partial<SceneShopStockArtwork> = {}): SceneShopStockArtwork => ({
  id: type, name: type, type, imageUrl: "/item.webp", eggImageUrl: null, hatchedImageUrl: null, ...overrides,
});

test("placed eggs shake only egg art; ordinary merchandise and hatched-only fallbacks are static", () => {
  for (const type of ["pet", "pet_egg"]) {
    const egg = item(type, { eggImageUrl: "/egg.webp", hatchedImageUrl: "/adult.webp" });
    assert.equal(sceneShopItemArt(egg), "/egg.webp");
    assert.equal(sceneShopArtworkMotion(egg), "egg");
    assert.equal(sceneShopArtworkMotion(item(type)), "egg", "legacy egg thumbnail");
    assert.equal(sceneShopArtworkMotion(item(type, { imageUrl: null, hatchedImageUrl: "/adult.webp" })), "none");
    assert.equal(sceneShopArtworkMotion(item(type, { imageUrl: "/adult.webp", hatchedImageUrl: "/adult.webp" })), "none");
    assert.equal(sceneShopArtworkMotion(item(type, { imageUrl: null })), "none");
  }
  assert.equal(sceneShopArtworkMotion(item("mini_pet")), "mini_pet", "legacy flat thumbnail breathes");
  assert.equal(sceneShopArtworkMotion(item("mini_pet", { imageUrl: null })), "none");
  for (const type of ["potion", "fish", "garden_tool", "clothing", "decor", "item"])
    assert.equal(sceneShopArtworkMotion(item(type, { eggImageUrl: "/egg.webp" })), "none");
});

test("shop stock fetches only its Mini Pet catalog layers, batched; preserves stock order, prices and placements", async () => {
  const reads: { table: unknown; params: unknown[] }[] = [];
  const dialect = new PgDialect();
  const db = {
    select() {
      return { from(table: unknown) {
        const where = async (condition: Parameters<PgDialect["sqlToQuery"]>[0]) => {
          reads.push({ table, params: dialect.sqlToQuery(condition).params });
          if (table === miniPetDefinitions) return [{ shopItemId: "mini-a", name: "Wisp", imageUrl: "/wisp.webp", animationStyle: "float" }];
          assert.equal(table, miniPetParts);
          return [
            { shopItemId: "mini-a", id: "eyes", partType: "eyes", imageUrl: "/open.webp" },
            { shopItemId: "mini-a", id: "closed", partType: "closed_eyes", imageUrl: "/closed.webp" },
            { shopItemId: "mini-a", id: "body", partType: "body", imageUrl: "/body.webp" },
            { shopItemId: "mini-a", id: "invalid", partType: "unknown", imageUrl: "/invalid.webp" },
          ];
        };
        return { where, innerJoin: () => ({ where }) };
      } };
    },
  } as unknown as typeof database;
  const ordinary = [{ id: "potion", type: "potion", price: 4 }];
  assert.equal(await withSceneShopMiniPets(db, ordinary), ordinary);
  assert.equal(reads.length, 0, "shops without Mini Pets do not fetch layers");
  const stock: { id: string; type: string; price: number; placement?: { xPct: number } }[] = [ordinary[0], { id: "mini-a", type: "mini_pet", price: 500, placement: { xPct: .2 } },
    { id: "mini-legacy", type: "mini_pet", price: 50 }];
  const enriched = await withSceneShopMiniPets(db, stock);
  assert.deepEqual(enriched.map(row => row.id), stock.map(row => row.id));
  assert.equal(enriched[0], ordinary[0]);
  assert.equal(enriched[2], stock[2], "missing definition retains preview fallback");
  assert.deepEqual(enriched[1].placement, stock[1].placement);
  assert.equal(enriched[1].price, 500);
  assert.equal(enriched[1].miniPet?.animationStyle, "float", "don't change the authored equipped profile");
  assert.deepEqual(enriched[1].miniPet?.parts.map(part => part.id), ["eyes", "closed", "body"]);
  assert.equal(reads.length, 2, "one catalog query and one parts query");
  assert.equal(reads[0].table, miniPetDefinitions);
  assert.equal(reads[1].table, miniPetParts);
  assert.ok(reads[0].params.includes("mini-a") && reads[0].params.includes("mini-legacy"));
  assert.ok(!reads[0].params.includes("potion"));
  assert.deepEqual(reads[1].params, ["mini-a"]);
  assert.equal(sceneShopArtworkMotion(item("mini_pet", { imageUrl: null, miniPet: enriched[1].miniPet })), "mini_pet");
});

test("only the three entered-room stock readers enrich Mini Pets, not catalog search or equipped APIs", () => {
  for (const path of ["server/worldSceneShop.ts", "server/routes/petParkPlayer.routes.ts", "server/routes/worldSceneContent.routes.ts"])
    assert.match(readFileSync(path, "utf8"), /withSceneShopMiniPets\(db,/);
  for (const path of ["server/sceneShopCatalog.ts", "server/routes/miniPet.routes.ts"])
    assert.doesNotMatch(readFileSync(path, "utf8"), /withSceneShopMiniPets/);
  for (const path of ["client/src/components/PetParkShopShelf.tsx", "client/src/components/PetParkShopShelf.player.tsx", "client/src/components/world-editor/WorldShopShelf.tsx"])
    assert.match(readFileSync(path, "utf8"), /<ShopMerchandiseArtwork item=\{item\}/);
});
