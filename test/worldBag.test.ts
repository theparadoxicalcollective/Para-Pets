import test from "node:test";
import assert from "node:assert/strict";
import { worldBagItems, type WorldDrop } from "../shared/worlds/worldBag";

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
