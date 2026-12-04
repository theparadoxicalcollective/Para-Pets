import assert from "node:assert/strict";
import test from "node:test";
import { worldNpcsAvailableAt, worldNpcQuestAvailableAt } from "../shared/worlds/worldNpcAvailability";
import { isNightInteriorArtworkActive } from "../client/src/lib/homeOutdoorLighting";

test("NPC schedule matches the existing night artwork boundary, not animal sleep or gradual lighting", () => {
  for (const [iso, day] of [
    ["2026-11-27T05:59:59Z", false],
    ["2026-11-27T06:00:00Z", true],
    ["2026-11-27T18:59:59Z", true],
    ["2026-11-27T19:00:00Z", false],
    ["2026-11-27T23:59:59Z", false],
  ] as const) {
    const now=new Date(iso);
    assert.equal(worldNpcsAvailableAt(now,"UTC"),day);
    assert.equal(isNightInteriorArtworkActive("auto",now,"UTC"),!day);
  }
});

test("NPC quest actions follow the same saved player timezone, including DST; old accounts use device timezone",()=>{
  for (const iso of ["2026-12-03T00:30:00Z", "2026-07-03T23:30:00Z"]) {
    const now=new Date(iso);
    assert.equal(worldNpcQuestAvailableAt(now,"America/New_York","America/Los_Angeles"),false,"saved zone wins");
    assert.equal(worldNpcQuestAvailableAt(now,"America/Los_Angeles","America/New_York"),true);
    assert.equal(worldNpcQuestAvailableAt(now,null,"America/Los_Angeles"),true);
    assert.equal(worldNpcQuestAvailableAt(now,"invalid","invalid"), worldNpcsAvailableAt(now,"UTC"));
  }
});

test("Lost Scarf rejects all nighttime NPC actions before touching quest or inventory state", async()=>{
  const { registerLonelleLostScarfRoutes } = await import("../server/routes/lonelleLostScarf.routes");
  const nightZone = ["UTC","America/Los_Angeles","Asia/Tokyo","Pacific/Auckland","Europe/London","America/New_York","Asia/Kolkata"]
    .find(zone=>!worldNpcsAvailableAt(new Date(),zone))!;
  assert.ok(nightZone);
  let post: Function | undefined;
  const app = {get(){},post(_path:string,_auth:Function,handler:Function){post=handler;}};
  const db = new Proxy({}, {get(){throw new Error("Nighttime action must not reach database");}});
  registerLonelleLostScarfRoutes(app as any,{db:db as any,isAuthenticated:(()=>{}) as any});
  for(const action of ["start","give","continue","equip","finish"]){
    const reply={code:200,body:null as any,status(code:number){this.code=code;return this;},json(body:unknown){this.body=body;return this;}};
    await post!({params:{action},user:{id:"player",timeZone:nightZone},body:{npcTimeZone:"UTC"}},reply);
    assert.equal(reply.code,409,action);
    assert.match(reply.body.message,/6:00 AM/);
  }
});
