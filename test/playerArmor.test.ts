import assert from "node:assert/strict";
import test from "node:test";
import { armorArtworkKey, armorArtworkWriteSchema, armorLayerDepth, armorSegment, armorSegmentsForBody,
  emptyArmorArtwork, isArmorItemType, parseArmorArtwork } from "../shared/playerArmor";
import { wardrobeLayers, type PlayerAvatarState } from "../client/src/lib/playerAvatarWardrobe";
import { validateClearingEquipCandidate } from "../server/clearingEquipment";
import { readFileSync } from "node:fs";

const head = armorSegment("piece_1","head","/api/media/helmet");
const boot = armorSegment("piece_1","left_foot","/api/media/boot");
const sword = armorSegment("piece_1","right_arm","/api/media/sword");

test("armor preserves historical catalog types and existing equip slots", () => {
  assert.equal(isArmorItemType("clearing"), true);
  assert.equal(isArmorItemType("clearing_equipment"), true);
  assert.equal(isArmorItemType("accessory"), false);
  assert.equal(validateClearingEquipCandidate({itemType:"clearing_equipment",slot:"helmet"}), "helmet");
  assert.throws(()=>validateClearingEquipCandidate({itemType:"costume",slot:"armor"}));
  assert.equal(armorArtworkKey("original-item"),"avatar-armor-artwork:original-item");
});

test("shared artwork falls back for either body and all fitted pieces retain their animation attachments", () => {
  const artwork={...emptyArmorArtwork(),revision:1,shared:[head],fem:[boot]};
  assert.deepEqual(parseArmorArtwork(JSON.stringify(artwork)),artwork);
  assert.deepEqual(parseArmorArtwork("invalid"),emptyArmorArtwork());
  assert.deepEqual(armorSegmentsForBody(artwork,"Fem"),[boot]);
  assert.deepEqual(armorSegmentsForBody(artwork,"Masc"),[head]);
  assert.equal(head.partType,"head");
  assert.equal(boot.partType,"left_foot");
  assert.equal(boot.canvasAligned,true);
  assert.ok(armorLayerDepth("weapon")>armorLayerDepth("armor"));
});

test("armor artwork writes reject duplicate pieces, non-body attachments and arbitrary URLs", () => {
  const piece={slot:"piece_1",partType:"head",imageData:"data:image/png;base64,AAAA"};
  assert.equal(armorArtworkWriteSchema.safeParse({expectedRevision:0,pieces:[piece]}).success,true);
  assert.equal(armorArtworkWriteSchema.safeParse({expectedRevision:0,pieces:[piece,piece]}).success,false);
  assert.equal(armorArtworkWriteSchema.safeParse({expectedRevision:0,pieces:[{...piece,partType:"wing"}]}).success,false);
  assert.equal(armorArtworkWriteSchema.safeParse({expectedRevision:0,pieces:[{...piece,imageData:"https://example.com"}]}).success,false);
  assert.equal(armorArtworkWriteSchema.safeParse({expectedRevision:0,pieces:[{...piece,imageUrl:"/api/media/unowned"}]}).success,false);
});

test("the saved avatar renders multiple owned armor slots alongside ordinary clothing, without pretending unfitted art exists", () => {
  const avatar: PlayerAvatarState = {
    created:true,base:{id:"base",name:"Fem",publishedAt:"",parts:[]},revision:1,
    equipped:[],ownedClothing:[],unavailableEquipmentSlots:[],
    equippedArmor:[
      {inventoryId:"helmet",shopItemId:"helmet-shop",name:"Helmet",slot:"helmet",artwork:{...emptyArmorArtwork(),shared:[head]}},
      {inventoryId:"sword",shopItemId:"sword-shop",name:"Sword",slot:"weapon",artwork:{...emptyArmorArtwork(),shared:[sword]}},
      {inventoryId:"boots",shopItemId:"boots-shop",name:"Boots",slot:"boots",artwork:emptyArmorArtwork()},
    ],
  };
  const fitted=wardrobeLayers(avatar);
  assert.deepEqual(fitted.map(layer=>layer.armorSlot),["helmet","weapon"]);
  assert.deepEqual(fitted.map(layer=>layer.segments[0].partType),["head","right_arm"]);
  assert.deepEqual(wardrobeLayers(avatar,null,true),[]);
  assert.deepEqual(wardrobeLayers({...avatar,equippedArmor:undefined}),[]);
});

test("catalog artwork is admin-only and reads the actual persisted player loadout", () => {
  const source=readFileSync("server/routes/playerArmor.routes.ts","utf8");
  assert.match(source,/app\.get\("\/api\/admin\/player-character\/armor", isAdmin/);
  assert.match(source,/app\.put\("\/api\/admin\/player-character\/armor\/:id\/:body", isAdmin/);
  assert.match(source,/inArray\(shopItems\.type, \[\.\.\.ARMOR_ITEM_TYPES\]\)/);
  assert.match(source,/getClearingLoadout\(db, userId\)/);
  assert.match(source,/saved\.revision !== input\.data\.expectedRevision/);
});

test("legacy catalog type values use Armor in item, market, prize, and world shop displays", () => {
  for (const path of ["client/src/components/ItemDatabaseSection.tsx","client/src/pages/MarketPage.tsx","client/src/components/world/SlotPrizeAdminDialog.tsx", "client/src/lib/costumeItemType.ts"]) {
    assert.match(readFileSync(path,"utf8"), /type === "clearing" \|\| type === "clearing_equipment"\) return "Armor"/);
  }
  for (const path of ["client/src/components/world/WorldShopOverlay.tsx","client/src/pages/PetWorldPage.tsx"]) {
    assert.match(readFileSync(path,"utf8"), /clearing:"Armor", clearing_equipment:"Armor"/);
  }
});

test("armor artwork sizes persist per attachment with old saves defaulting to full size", () => {
  assert.equal(head.fit.widthPct,100);
  const resized=armorSegment("piece_1","left_foot","/api/media/boot",65);
  assert.equal(resized.fit.widthPct,65);
  assert.equal(resized.partType,"left_foot");
  const artwork={...emptyArmorArtwork(),shared:[resized]};
  assert.deepEqual(parseArmorArtwork(JSON.stringify(artwork)),artwork);
  for (const sizePct of [10,65,150]) assert.equal(armorArtworkWriteSchema.safeParse({
    expectedRevision:0,pieces:[{slot:"piece_1",partType:"left_foot",sizePct}]
  }).success,true);
  for (const sizePct of [0,9,151,Infinity]) assert.equal(armorArtworkWriteSchema.safeParse({
    expectedRevision:0,pieces:[{slot:"piece_1",partType:"left_foot",sizePct}]
  }).success,false);
});
