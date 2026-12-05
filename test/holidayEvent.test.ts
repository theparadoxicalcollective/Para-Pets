import { parseAttractionDimmer } from "../shared/worlds/worldAttractions";
import { applyAttractionDimmer } from "../client/src/lib/homeOutdoorLighting";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { defaultHolidayEvent, holidayEventDraftSchema, holidayEventSchema, holidayEventStatus, startHolidayEvent, holidayEntrance, entranceStatus, HOLIDAY_DAY_MS } from "../shared/worlds/holidayEvent";
import { holidayBalanceKey, parseHolidayEvent } from "../server/holidayEvent";
import { isWorldDrop, worldBagItems, canDropWorldPickup } from "../shared/worlds/worldBag";

test("holiday event starts only when configured, expires at the exact deadline and can run again",()=>{
  const initial=defaultHolidayEvent();
  assert.equal(initial.rewards.length,12);
  assert.equal(holidayEventStatus(initial,1000),null);
  const locked={...initial,enabled:true};
  assert.equal(holidayEventStatus(locked,1000),"locked");
  assert.throws(()=>startHolidayEvent(locked,randomUUID(),1000));
  const configured={...locked,days:3,npcId:"guide",currencyImage:"/currency.png",shopImage:"/shop.png",
    rewards:locked.rewards.map((_,i)=>i===11?{itemId:"reward",source:"home_decor" as const,price:25}:null)};
  const run=startHolidayEvent(configured,randomUUID(),1000);
  assert.equal(run.run?.endsAt,1000+3*HOLIDAY_DAY_MS);
  assert.equal(holidayEventStatus(run,run.run!.endsAt-1),"live");
  assert.equal(holidayEventStatus(run,run.run!.endsAt),"ended");
  assert.equal(entranceStatus(holidayEntrance(run,1000),run.run!.endsAt),"ended");
  assert.throws(()=>startHolidayEvent(run,randomUUID(),1001));
  const second=startHolidayEvent(run,randomUUID(),run.run!.endsAt+1);
  assert.notEqual(second.run?.id,run.run?.id);
  assert.equal(second.revision,2);
  assert.deepEqual(parseHolidayEvent(JSON.stringify(second)),second);
  assert.notEqual(holidayBalanceKey("scene",run.run!.id,"player"),holidayBalanceKey("scene",second.run!.id,"player"));
  assert.notEqual(holidayBalanceKey("scene",run.run!.id,"player"),holidayBalanceKey("scene",run.run!.id,"other"));
});
test("admin draft rejects invalid days, client-supplied run state, nonpositive prices and overfilled rewards",()=>{
  const draft={enabled:true,days:1,npcId:null,rewards:defaultHolidayEvent().rewards};
  assert.ok(holidayEventDraftSchema.safeParse(draft).success);
  for(const invalid of [{...draft,days:0},{...draft,days:1.5},{...draft,days:366},{...draft,run:{id:randomUUID()}},
    {...draft,rewards:[...draft.rewards,null]},{...draft,rewards:[{itemId:"a",source:"shop",price:0},...draft.rewards.slice(1)]}]){
    assert.equal(holidayEventDraftSchema.safeParse(invalid).success,false);
  }
  assert.equal(holidayEventSchema.safeParse({...defaultHolidayEvent(),run:{id:"bad",startedAt:0,endsAt:100}}).success,false);
});
test("event currency is independent of ordinary coins, stacks in the visit bag and cannot be dropped",()=>{
  const drop={kind:"eventCurrency" as const,assetId:randomUUID(),name:"Event Currency",imageUrl:"/event.png",quantity:100};
  const pickups=[{id:"1",drops:[drop]},{id:"2",drops:[{...drop,quantity:25}]},{id:"3",drops:[{...drop,kind:"coin" as const,assetId:"coin"}]}];
  assert.ok(isWorldDrop(drop));
  assert.equal(worldBagItems(pickups).length,2);
  assert.equal(worldBagItems(pickups).find(x=>x.kind==="eventCurrency")?.quantity,125);
  assert.equal(canDropWorldPickup({...pickups[0],owned:{id:"ignored",table:"inventory"}}),false);
});

test("attraction dimmer accepts only bounded integers; event lighting is fixed across the day/night cycle",()=>{
  for(const value of [-1,101,2.5,"50",null,NaN])assert.equal(parseAttractionDimmer(value),null);
  assert.equal(parseAttractionDimmer(0),0);assert.equal(parseAttractionDimmer(100),100);
  const day={nightStrength:0,daylightStrength:1,darkness:0,lampStrength:0,fireflyStrength:0,nightInteriorArtworkActive:false,animalsSleeping:false,transitionMs:1200};
  const night={nightStrength:1,daylightStrength:0,darkness:78,lampStrength:1,fireflyStrength:1,nightInteriorArtworkActive:true,animalsSleeping:true,transitionMs:1200};
  for(const level of [0,36,100]){
    assert.deepEqual(applyAttractionDimmer(day,level,true),applyAttractionDimmer(night,level,true));
    const fixed=applyAttractionDimmer(night,level,true);
    assert.equal(fixed.nightStrength,level/100);
    assert.equal(fixed.animalsSleeping,false);
    assert.equal(fixed.nightInteriorArtworkActive,false);
  }
  assert.equal(applyAttractionDimmer(day,65,false).nightStrength,.65);
  assert.equal(applyAttractionDimmer(night,65,false).nightStrength,1);
  assert.equal(applyAttractionDimmer(night,0,false),night);
});
