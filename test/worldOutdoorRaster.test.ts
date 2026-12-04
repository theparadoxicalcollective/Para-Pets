import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { worldOutdoorRasterBox } from "../client/src/lib/worldOutdoorRaster";
test("world light raster covers the same camera overscan at bounded resolution",()=>{
  const box=worldOutdoorRasterBox(5000,7000,{x:1400,y:2000,width:838,height:1292});
  assert.deepEqual([box.x,box.y,box.width,box.height],[1400,2000,838,1292]);
  assert.ok(box.pixelWidth*box.pixelHeight<=480_000);
  assert.ok(Math.max(box.pixelWidth,box.pixelHeight)<=1024);
  const edge=worldOutdoorRasterBox(500,800,{x:-90,y:700,width:800,height:900});
  assert.deepEqual([edge.x,edge.y,edge.width,edge.height],[0,700,500,100]);
  assert.equal(edge.pixelWidth,500);
});

test("water is not a cutout in the scene-wide darkness mask", () => {
  const source = readFileSync("client/src/components/WorldOutdoorAtmosphere.tsx", "utf8");
  const player = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  assert.doesNotMatch(source, /waterPatches|worldWaterGlowDiamonds/);
  assert.match(player, /waterNightStrength=\{lighting.nightStrength\}/);
});
