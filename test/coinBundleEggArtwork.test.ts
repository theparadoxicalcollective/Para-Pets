import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COIN_PACKAGES, coinPackageById } from "../server/payments/config";
import { coinPackDisplay, type CoinRewardCatalogItem } from "../server/payments/coinPackDisplay";

const fifty = coinPackageById("pack_v2_20000")!;
const hundred = coinPackageById("pack_v2_50000")!;
const pet = (id: string, name: string, eggImageUrl: string | null, imageUrl: string | null = null): CoinRewardCatalogItem =>
  ({ id, name, type: "pet", eggImageUrl, imageUrl });
const juggler = pet("juggler", "Midnight Juggler", "/api/media/new-juggler", "/api/media/old-juggler");
const paradox = pet(hundred.eggBonus!.shopItemId!, "The Paradox", "/api/media/new-paradox");

test("both limited packages show current catalog egg art while preserving paid reward identity and prices", () => {
  const result = coinPackDisplay(fifty, [juggler, paradox]);
  assert.deepEqual(coinPackDisplay(fifty,[{...juggler,rarity:4}]).eggBonus, {...fifty.eggBonus,catalogItemId:juggler.id,itemImageUrl:juggler.eggImageUrl,rarity:4});
  assert.deepEqual(result, { ...fifty, eggBonus: { ...fifty.eggBonus, catalogItemId: juggler.id, itemImageUrl: juggler.eggImageUrl } });
  assert.deepEqual(coinPackDisplay(hundred, [juggler, paradox]), { ...hundred, eggBonus: { ...hundred.eggBonus, catalogItemId: paradox.id, itemImageUrl: paradox.eggImageUrl } });
  assert.deepEqual(coinPackDisplay(fifty, [{ ...juggler, eggImageUrl: "/api/media/updated" }]).eggBonus?.itemImageUrl, "/api/media/updated");
  assert.equal(hundred.eggBonus?.itemImageUrl, "/api/media/e5019d66-d5a1-4f56-a7e6-e4f9bae5baee", "display must never mutate fulfillment config");
  assert.equal(coinPackDisplay(COIN_PACKAGES[0], [juggler]), COIN_PACKAGES[0]);
});

test("art lookup uses the same immutable ID precedence and unique exact-name recovery as fulfillment", () => {
  const replacement = pet("recreated", "The Paradox", "/api/media/current");
  assert.equal(coinPackDisplay(hundred, [paradox, replacement]).eggBonus?.itemImageUrl, paradox.eggImageUrl);
  assert.equal(coinPackDisplay(hundred, [replacement]).eggBonus?.itemImageUrl, replacement.eggImageUrl);
  assert.equal(coinPackDisplay(hundred, [replacement, { ...replacement, id: "duplicate" }]).eggBonus?.itemImageUrl, null);
  assert.equal(coinPackDisplay(fifty, [{ ...juggler, type: "item" }]).eggBonus?.itemImageUrl, null);
  assert.equal(coinPackDisplay(fifty, [{ ...juggler, name: "midnight juggler" }]).eggBonus?.itemImageUrl, null);
  assert.equal(coinPackDisplay(fifty, [{ ...juggler, eggImageUrl: null }]).eggBonus?.itemImageUrl, juggler.imageUrl);
  assert.equal(coinPackDisplay(hundred, []).eggBonus?.itemImageUrl, null, "no stale fixed art for unresolved reward");
});

test("public packs refresh their catalog art; only admins can edit through the existing protected artwork endpoint", () => {
  const page = readFileSync("client/src/pages/CoinShopPage.tsx", "utf8");
  const editor = readFileSync("client/src/components/CoinBundleEggArtworkEditor.tsx", "utf8");
  const routes = readFileSync("server/routes.ts", "utf8");
  const itemEditor = readFileSync("client/src/components/ItemDatabaseSection.tsx", "utf8");
  assert.match(routes, /packs: await loadCoinPackDisplays\(db\)/);
  assert.match(routes, /app\.patch\("\/api\/admin\/shop\/:itemId", isAdmin/);
  assert.match(page, /staleTime: 0,[\s\S]*refetchOnMount: "always",[\s\S]*refetchOnWindowFocus: true/);
  assert.match(page, /const canEditEgg = !!currentUser\?\.isAdmin && !!bonus/);
  assert.match(page, /canEditEgg && <>[\s\S]*onClick=\{\(\) => setEditingEggPackId\(pack.id\)\}/);
  assert.match(page, /currentUser\?\.isAdmin && editingEggPack\?\.eggBonus/);
  assert.match(editor, /apiRequest\("PATCH", `\/api\/admin\/shop\/\$\{encodeURIComponent\(catalogItemId\)\}`, \{\s*eggImageData, imageData: eggImageData,\s*\}\)/);
  assert.match(editor, /<ViewportModalPortal>/);
  assert.match(editor, /invalidateQueries\(\{ queryKey: \["\/api\/coins\/packs"\] \}\)/);
  assert.match(itemEditor, /invalidateQueries\(\{ queryKey: \["\/api\/coins\/packs"\] \}\)/);
  assert.doesNotMatch(editor, /coins\/checkout|priceUsd|rewardItemId:/);
});
