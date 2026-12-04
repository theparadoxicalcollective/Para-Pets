import test from "node:test";
import assert from "node:assert/strict";
import { worldOutdoorRasterBox, worldWaterGlowDiamonds } from "../client/src/lib/worldOutdoorRaster";
test("world light raster covers the same camera overscan at bounded resolution",()=>{
  const box=worldOutdoorRasterBox(5000,7000,{x:1400,y:2000,width:838,height:1292});
  assert.deepEqual([box.x,box.y,box.width,box.height],[1400,2000,838,1292]);
  assert.ok(box.pixelWidth*box.pixelHeight<=480_000);
  assert.ok(Math.max(box.pixelWidth,box.pixelHeight)<=1024);
  const edge=worldOutdoorRasterBox(500,800,{x:-90,y:700,width:800,height:900});
  assert.deepEqual([edge.x,edge.y,edge.width,edge.height],[0,700,500,100]);
  assert.equal(edge.pixelWidth,500);
});

test("water light follows authored tiles through camera zoom and includes just-offscreen banks", () => {
  const water = [{ xPct: .25, yPct: .4, size: 80 }, { xPct: .8, yPct: .9, size: 80 }];
  const original = worldWaterGlowDiamonds(water, 1000, 1500, 1, { x: 291, y: 540, width: 50, height: 100 });
  assert.deepEqual(original, [{ x: 250, y: 600, rx: 40, ry: 20 }]);
  const zoomed = worldWaterGlowDiamonds(water, 2000, 3000, 2, { x: 591, y: 1080, width: 50, height: 200 });
  assert.deepEqual(zoomed, [{ x: 500, y: 1200, rx: 80, ry: 40 }]);
  assert.deepEqual(worldWaterGlowDiamonds(water, 1000, 1500, 1, { x: 304, y: 540, width: 50, height: 100 }), []);
});
