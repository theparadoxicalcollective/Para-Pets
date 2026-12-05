import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { PARK_TERRAIN_DETAIL_OPTIONS, isParkConnectedPath, isParkGrassPath, isParkSoftPath, isParkStonePath, isParkWaterPath, PARK_WATER_PATH_TYPES } from "../shared/petParkTerrainDetails";
import { PARK_LAND_APPEARANCE, PARK_LAND_TEXTURE_SIZE } from "../client/src/lib/petParkPathAppearance";
import PetParkTerrainDetail from "../client/src/components/PetParkTerrainDetail";

test("natural paths have eleven distinct, lightweight, seamless opaque textures; previews use the same artwork", async () => {
  const types = PARK_TERRAIN_DETAIL_OPTIONS.map(option => option.type).filter(type => isParkSoftPath(type) || isParkStonePath(type));
  assert.equal(types.length, 11);
  assert.deepEqual(Object.keys(PARK_LAND_APPEARANCE).sort(), [...types].sort());
  const hashes = new Set<string>();
  let totalBytes = 0;
  for (const type of types) {
    if (!isParkSoftPath(type) && !isParkStonePath(type)) throw new Error("Not a land material");
    const { textureUrl, base } = PARK_LAND_APPEARANCE[type];
    const file = readFileSync("client/public" + textureUrl);
    assert.ok(file.length < 40 * 1024, `${type} stays lightweight`);
    totalBytes += file.length;
    hashes.add(createHash("sha256").update(file).digest("hex"));
    const { data, info: { width, height, channels } } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual({ width, height, channels }, { ...PARK_LAND_TEXTURE_SIZE, channels: 3 });
    const px = (x: number, y: number, c: number) => data[(y * width + x) * channels + c];
    let xSeam = 0, ySeam = 0, xWithin = 0, yWithin = 0;
    const sum = [0, 0, 0];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
      const value = px(x,y,c);
      sum[c] += value;
      if (x === 0) xSeam += Math.abs(value - px(width-1,y,c));
      if (y === 0) ySeam += Math.abs(value - px(x,height-1,c));
      if (x > 0) xWithin += Math.abs(value - px(x-1,y,c));
      if (y > 0) yWithin += Math.abs(value - px(x,y-1,c));
    }
    // True repeating natural texture: the border should not introduce a
    // stronger visible discontinuity than typical adjacent surface pixels.
    assert.ok(xSeam/(height*3) <= 1.8*xWithin/(height*(width-1)*3)+2, type + " horizontal seam");
    assert.ok(ySeam/(width*3) <= 1.8*yWithin/(width*(height-1)*3)+2, type + " vertical seam");
    if (isParkGrassPath(type)) assert.ok(sum[1] > sum[0] && sum[1] > sum[2], "grass remains naturally green");
    const swatch = renderToStaticMarkup(createElement(PetParkTerrainDetail, { type }));
    assert.ok(swatch.includes(textureUrl), type + " actual brush sample uses game texture");
    assert.ok(swatch.includes(base), "color fallback exists");
    assert.match(swatch, /Q120 0/);
    assert.match(swatch, /clipPath/);
  }
  assert.equal(hashes.size, types.length);
  assert.ok(totalBytes < 300 * 1024);
});

test("grass is a connected, walkable land brush, not water, garden soil or legacy decorations", () => {
  for (const type of ["grass_path_meadow", "grass_path_moss", "grass_path_pebbles"]) {
    assert.equal(isParkGrassPath(type), true);
    assert.equal(isParkSoftPath(type), true);
    assert.equal(isParkConnectedPath(type), true);
    assert.equal(isParkWaterPath(type), false);
    assert.equal(isParkStonePath(type), false);
  }
  assert.equal(isParkConnectedPath("wild_grass"), false);
  assert.equal(isParkConnectedPath("garden_plot"), false);
  assert.deepEqual(PARK_WATER_PATH_TYPES, ["water_path", "water_path_blue", "water_path_emerald", "water_path_violet"]);
  for (const file of ["pages/PetParkPage.tsx","pages/WorldSceneEditorPage.tsx","pages/WorldScenePlayerPage.tsx","components/HomeBundleTerrainLayer.tsx"]) {
    const source = readFileSync("client/src/" + file,"utf8");
    assert.match(source, /isParkSoftPath\((?:item|p|tile)\.effectType\)/, "renders new grass in " + file);
  }
  const painter = readFileSync("client/src/components/PetParkTerrain.tsx","utf8");
  assert.match(painter, /previous\.landTexture !== landTexture/, "late image decoding invalidates cached land rasters");
  assert.match(painter, /parkLandPathImage\(kind\)/);
  assert.match(painter, /ctx\.createPattern\(landTexture, "repeat"\)/);
});
