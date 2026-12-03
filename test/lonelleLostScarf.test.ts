import assert from "node:assert/strict";
import test from "node:test";
import { isLonelleScarf, lonelleShopAccess, lonelleShopId, lonelleProgressSchema } from "../shared/worlds/lonelleQuest";

test("Lost Scarf gate only grants entry during handover or after it; names select only Lonelle's shop",()=>{
  assert.equal(lonelleShopAccess("available",true),false);
  assert.equal(lonelleShopAccess("finding",false),false);
  assert.equal(lonelleShopAccess("finding",true),true);
  for(const stage of ["reward","tour","equipped","complete"] as const)assert.equal(lonelleShopAccess(stage,false),true);
  assert.equal(lonelleShopId([{id:"other",name:"Tailor"},{id:"bayou",name:"Adornment Shop"}]),"bayou");
  assert.equal(lonelleShopId([{id:"other",name:"Other Adornment Shop"},{id:"bayou",name:"Adornment Shop",ownerName:"Lonelle"}]),"bayou");
  assert.equal(lonelleShopId([{id:"other",name:"Tailor"}]),null);
  assert.equal(isLonelleScarf("Lonelle’s Scarf"),true);
  assert.equal(isLonelleScarf("Another Scarf"),false);
  assert.equal(lonelleProgressSchema.safeParse({stage:"complete"}).success,false);
});

