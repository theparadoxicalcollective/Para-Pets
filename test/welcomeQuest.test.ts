import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isWelcomeStarter, parseWelcomeStarterIds, parseWelcomeQuestProgress, resumeWelcomeQuest,
  type WelcomeQuestProgress } from "../shared/welcomeQuest";

test("starter slots require three distinct valid IDs and hatchable pets",()=>{
  const ids=[randomUUID(),randomUUID(),randomUUID()];
  assert.deepEqual(parseWelcomeStarterIds(ids),ids);
  assert.equal(parseWelcomeStarterIds([ids[0],ids[0],ids[1]]),null);
  assert.equal(parseWelcomeStarterIds(ids.slice(0,2)),null);
  assert.equal(parseWelcomeStarterIds(["egg",ids[1],ids[2]]),null);
  const pet={id:ids[0],name:"Pet",type:"pet",eggImageUrl:"/egg.png",hatchedImageUrl:"/pet.png",imageUrl:null,rarity:3,hatchTime:4};
  assert.equal(isWelcomeStarter(pet),true);
  assert.equal(isWelcomeStarter({...pet,type:"npc"}),false);
  assert.equal(isWelcomeStarter({...pet,hatchTime:0}),false);
  assert.equal(isWelcomeStarter({...pet,hatchedImageUrl:null}),false);
});
test("account progress advances only from saved avatar, hatch and roster facts",()=>{
  const initial:WelcomeQuestProgress={stage:"avatar",starterInventoryId:randomUUID(),avatarRevision:4};
  const facts={avatarRevision:4,hatched:false,equipped:false};
  assert.equal(resumeWelcomeQuest(initial,facts),initial);
  assert.equal(resumeWelcomeQuest(initial,{...facts,avatarRevision:5}).stage,"travel");
  const hatching:WelcomeQuestProgress={...initial,stage:"hatchery"};
  assert.equal(resumeWelcomeQuest(hatching,{...facts,equipped:true}),hatching);
  const equipped=resumeWelcomeQuest(hatching,{...facts,hatched:true});
  assert.equal(equipped.stage,"equip");
  assert.equal(resumeWelcomeQuest(equipped,{...facts,hatched:true,equipped:true}).stage,"farewell");
  assert.equal(parseWelcomeQuestProgress({...initial,stage:"complete",starterInventoryId:null}),null);
  assert.deepEqual(parseWelcomeQuestProgress(initial),initial);
  const complete:WelcomeQuestProgress={...initial,stage:"complete"};
  assert.equal(resumeWelcomeQuest(complete,{...facts,hatched:true,equipped:true}),complete);
});
