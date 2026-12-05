import { test } from "node:test";
import assert from "node:assert/strict";
import { eggRarityPresentation } from "../client/src/lib/eggRarityPresentation";

test("egg rarity displays only the actual authored star count and bounded grains",()=>{
  assert.deepEqual([1,2,3,4,5].map(eggRarityPresentation),[
    {stars:1,grains:0},{stars:2,grains:2},{stars:3,grains:4},{stars:4,grains:7},{stars:5,grains:10},
  ]);
  for(const rarity of [null,undefined,0,-1,6,3.4,NaN,Infinity]){
    assert.deepEqual(eggRarityPresentation(rarity),{stars:0,grains:0});
  }
});
