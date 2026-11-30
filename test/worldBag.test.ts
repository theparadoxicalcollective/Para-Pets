import test from "node:test";
import assert from "node:assert/strict";
import { sampleWorldRewardTrail, worldBagItems, type WorldDrop } from "../shared/worlds/worldBag";

test("world pickups stack currency and matching consumables, and preserve individual collectibles",()=>{
  const drop=(kind:WorldDrop["kind"],assetId:string,quantity:number):WorldDrop=>({kind,assetId,quantity,name:assetId,imageUrl:"/"+assetId});
  const first=[drop("coin","gold",5),drop("potion","red",2),drop("essence","blue",4)];
  const second=[drop("coin","gold",3),drop("potion","red",1),drop("potion","green",1),drop("essence","blue",2),
    ...(["egg","miniPet","adornment","clothing"] as const).map(kind=>drop(kind,kind,2))];
  const rows=worldBagItems([{id:"a",drops:first},{id:"b",drops:second}]);
  assert.deepEqual(rows.slice(0,4).map(item=>[item.assetId,item.quantity]),[["gold",8],["red",3],["blue",6],["green",1]]);
  assert.equal(rows.length,12);
  assert.ok(rows.slice(4).every(item=>item.quantity===1));
  assert.equal(new Set(rows.map(item=>item.key)).size,rows.length);
});


test("new rewards immediately reuse the walk taken before collection", () => {
  const world = { width: 1000, height: 1000 };
  const path: Array<{ x: number; y: number }> = [];
  for (let x = 0; x <= 120; x += 10)
    assert.deepEqual(sampleWorldRewardTrail(path, { x: x / 1000, y: .1 }, world, 0), []);
  const followers = sampleWorldRewardTrail(path, { x: .12, y: .1 }, world, 4);
  assert.ok(Math.abs(followers[0]!.x - .082) < 1e-9);
  assert.ok(Math.abs(followers[1]!.x - .044) < 1e-9);
  assert.ok(Math.abs(followers[2]!.x - .006) < 1e-9);
  assert.equal(followers[3], null);
});

test("followers take the same turns and remain in place while standing still", () => {
  const world = { width: 1000, height: 1000 };
  const path: Array<{ x: number; y: number }> = [];
  for (let x = 0; x <= 100; x += 10)
    sampleWorldRewardTrail(path, { x: x / 1000, y: 0 }, world, 2);
  for (let y = 10; y <= 60; y += 10)
    sampleWorldRewardTrail(path, { x: .1, y: y / 1000 }, world, 2);
  const current = { x: .1, y: .06 };
  const [first, second] = sampleWorldRewardTrail(path, current, world, 2);
  assert.ok(Math.abs(first!.x - .1) < 1e-9 && Math.abs(first!.y - .022) < 1e-9);
  assert.ok(Math.abs(second!.x - .084) < 1e-9 && Math.abs(second!.y) < 1e-9);
  assert.deepEqual(sampleWorldRewardTrail(path, current, world, 2), [first, second]);
  assert.deepEqual(sampleWorldRewardTrail(path, { x: .7, y: .7 }, world, 2), [null, null],
    "a recovery jump must not connect distant ground");
});

test("empty reward trails retain bounded movement history", () => {
  const world = { width: 1000, height: 1000 };
  const path: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 1000; i++) sampleWorldRewardTrail(path, { x: i % 2 ? .1 : .11, y: .1 }, world, 0);
  assert.ok(path.length <= 256);
});
