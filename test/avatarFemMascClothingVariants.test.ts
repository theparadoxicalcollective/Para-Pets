import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { saveUniversalClothingItemSchema } from "../shared/playerClothingAdmin";
import {
  clothingSegmentsForBody, playerClothingBodyVariantsSchema, clothingImageForFacing,
  isUniversalClothingCategory,
  playerClothingDefinitionSchema, type PlayerClothingSegment,
} from "../shared/playerCharacterClothing";

const imageData = "data:image/png;base64,aGVsbG8=";
const fit = { xPct: 50, yPct: 50, widthPct: 100,
  pivotXPct: 50, pivotYPct: 50, rotationDeg: 0, zIndex: 1 };
const makeSegment = (kind: string): PlayerClothingSegment => ({
  partType: "top", slot: "piece_1", canvasAligned: true, renderPlane: "with_part",
  imageUrl: `/api/media/${kind}`, fit,
});
const fem = [makeSegment("fem-art")];
const masc = [makeSegment("masc-art")];
const request = {
  name: "Royal Tunic", category: "top", price: 0, images: [], keep: [],
  bodyVariants: {
    fem: { images: [{ slot: "piece_1", partType: "top", imageData }], keep: [] },
    masc: { images: [{ slot: "piece_1", partType: "top", imageData }], keep: [] },
  },
};

test("one clothing SKU holds two complete independent body artworks", () => {
  assert.equal(saveUniversalClothingItemSchema.safeParse(request).success, true);
  assert.equal(playerClothingBodyVariantsSchema.safeParse({ fem, masc }).success, true);
  assert.equal(playerClothingDefinitionSchema.safeParse({
    name: request.name, category: request.category, segments: fem,
  }).success, true);
  assert.equal(clothingSegmentsForBody(fem, { fem, masc }, " Fem "), fem);
  assert.equal(clothingSegmentsForBody(fem, { fem, masc }, "MASC"), masc);
  assert.notEqual(
    clothingSegmentsForBody(fem, { fem, masc }, "Fem")[0].imageUrl,
    clothingSegmentsForBody(fem, { fem, masc }, "Masc")[0].imageUrl,
  );
  assert.equal(clothingSegmentsForBody(fem, null, "Masc"), fem,
    "Old shared items remain usable on both bases");
});

test("fitted clothing needs both body versions; Hair, Face, Back, Accessories are universal", () => {
  assert.equal(saveUniversalClothingItemSchema.safeParse({
    ...request, bodyVariants: { ...request.bodyVariants,
      masc: { images: [], keep: [] } },
  }).success, false);
  const faceParts = ["face_open_eyes", "face_closed_eyes", "face_mouth", "face_open_mouth"]
    .map(slot => ({ slot, partType: "head", imageData }));
  const face = { ...request, category: "face", bodyVariants: undefined,
    images: faceParts, keep: [] };
  assert.equal(isUniversalClothingCategory("face"), true);
  assert.equal(saveUniversalClothingItemSchema.safeParse(face).success, true);
  assert.equal(saveUniversalClothingItemSchema.safeParse({
    ...face, images: faceParts.slice(0, 2),
  }).success, false);
  for (const category of ["hair", "back", "accessories"] as const) {
    assert.equal(isUniversalClothingCategory(category), true);
    assert.equal(saveUniversalClothingItemSchema.safeParse({
      ...request, category, bodyVariants: undefined,
      images: [{ slot: "piece_1", partType: "top", imageData }],
    }).success, true);
    assert.equal(saveUniversalClothingItemSchema.safeParse({
      ...request, category,
    }).success, false, "Universal categories reject separate body artwork");
  }
  for (const category of ["top", "bottom", "shoes"] as const)
    assert.equal(isUniversalClothingCategory(category), false);
});

test("admin and client preserve one ownership item, switch only artwork", () => {
  const admin = readFileSync("client/src/components/PlayerClothingAdminPanel.tsx", "utf8");
  const api = readFileSync("server/routes/playerAvatar.routes.ts", "utf8");
  const wardrobe = readFileSync("client/src/lib/playerAvatarWardrobe.ts", "utf8");
  const migration = readFileSync("server/startup/migrations/ensurePlayerClothingStorage.ts", "utf8");
  assert.match(admin, /data-testid="avatar-clothing-variant-status"/);
  assert.match(admin, /data-testid="avatar-clothing-universal-artwork"/);
  assert.match(admin, /bodyVariants: \{ fem: partUploads\("fem"\), masc: partUploads\("masc"\) \}/);
  assert.match(admin, /universalArtwork \? partUploads\("fem"\)/);
  assert.match(api, /bodyVariants: playerClothingDrafts.publishedBodyVariants/);
  assert.match(wardrobe, /clothingSegmentsForBody/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS published_body_variants jsonb/);
  assert.match(api, /shopItemId: item.shopItemId/);
});

test("optional back clothing is stored per body, keeps legacy art and hides faces and front-only hair", () => {
  const femBack={...fem[0],backImageUrl:"/api/media/fem-back"};
  const mascBack={...masc[0],backImageUrl:"/api/media/masc-back"};
  const variants=playerClothingBodyVariantsSchema.parse({fem:[femBack],masc:[mascBack]});
  assert.equal(clothingImageForFacing("top",variants.fem[0],true),femBack.backImageUrl);
  assert.equal(clothingImageForFacing("top",variants.masc[0],true),mascBack.backImageUrl);
  assert.equal(clothingImageForFacing("top",femBack,false),femBack.imageUrl);
  assert.equal(clothingImageForFacing("top",fem[0],true),fem[0].imageUrl);
  assert.equal(clothingImageForFacing("face",femBack,true),null);
  assert.equal(clothingImageForFacing("hair",fem[0],true),null);
  assert.equal(clothingImageForFacing("hair",{...fem[0],renderPlane:"behind_character"},true),fem[0].imageUrl);
  assert.equal(clothingImageForFacing("hair",femBack,true),femBack.backImageUrl);
  assert.equal(playerClothingBodyVariantsSchema.safeParse({fem:[{...femBack,backImageUrl:"https://invalid.example/back"}],masc}).success,false);
});

test("rear upload can be added to new or retained pieces, replaced or removed, without accepting arbitrary URLs", () => {
  const front=request.bodyVariants.fem.images[0];
  const rearUpload={...front,backImageData:imageData};
  assert.equal(saveUniversalClothingItemSchema.safeParse({...request,bodyVariants:{
    fem:{images:[rearUpload],keep:[]},masc:request.bodyVariants.masc,
  }}).success,true);
  const keep={previousSlot:"piece_1",slot:"piece_1",partType:"top"};
  const edit={...request,id:"00000000-0000-4000-8000-000000000012",expectedRevision:2};
  for(const change of [{backImageData:imageData},{removeBackImage:true},{}]){
    assert.equal(saveUniversalClothingItemSchema.safeParse({...edit,bodyVariants:{
      fem:{images:[],keep:[{...keep,...change}]},masc:request.bodyVariants.masc,
    }}).success,true);
  }
  for(const change of [{backImageUrl:"/api/media/other"},{backImageData:imageData,removeBackImage:true}]){
    assert.equal(saveUniversalClothingItemSchema.safeParse({...edit,bodyVariants:{
      fem:{images:[],keep:[{...keep,...change}]},masc:request.bodyVariants.masc,
    }}).success,false);
  }
  const faceImages=["face_open_eyes","face_closed_eyes","face_mouth","face_open_mouth"].map(slot=>({slot,partType:"head",imageData,backImageData:imageData}));
  assert.equal(saveUniversalClothingItemSchema.safeParse({...request,category:"face",bodyVariants:undefined,images:faceImages}).success,false);
});
