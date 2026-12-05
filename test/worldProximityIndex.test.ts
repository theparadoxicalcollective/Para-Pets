import assert from "node:assert/strict";
import test from "node:test";
import { worldProximityBounds, worldProximityIndex } from "../client/src/lib/worldProximityIndex";
import { worldDoorEntered, type WorldDoorArea } from "../shared/worlds/worldDoors";
import { nearestWorldPickup, WORLD_PICKUP_RADIUS, type WorldQuestItemView } from "../shared/worlds/worldQuestItems";
import { worldEnemyFeet, worldPartyNearEnemies, WORLD_PARTY_EXIT_RADIUS } from "../shared/worlds/worldExplorationCombat";

test("indexed door checks match the complete scan, including rotated and overlapping entrances", () => {
  const world = {width:3600,height:5400};
  const doors: WorldDoorArea[] = Array.from({length:240}, (_,i) => {
    const x=(i%16+.5)/16, y=(Math.floor(i/16)+.5)/15;
    return {id:String(i),buildingId:String(i),left:x-.015,right:x+.015,top:y-.01,bottom:y+.01};
  });
  const first = doors[0];
  doors.unshift({...first,id:"overlapping-first"});
  const center={x:.3,y:.42}, half=40, cos=Math.cos(.6), sin=Math.sin(.6), extent=half*(cos+sin);
  doors.push({id:"rotated",buildingId:"rotated",left:center.x-extent/world.width,right:center.x+extent/world.width,
    top:center.y-extent/world.height,bottom:center.y+extent/world.height,attached:{center,half,cos,sin,world}});
  const nearby = worldProximityIndex(doors,world,door=>door);
  for (const door of doors) {
    const to={x:(door.left+door.right)/2,y:(door.top+door.bottom)/2};
    for (const from of [to,{x:to.x-.03,y:to.y},{x:to.x,y:to.y+.03}])
      assert.equal(worldDoorEntered(nearby(to),from,to),worldDoorEntered(doors,from,to));
  }
  assert.ok(nearby(center).length < doors.length / 10);
});

test("nearby enemy broad phase preserves exact proximity and hysteresis across a dense world", () => {
  const world={width:7200,height:10800};
  const all=Array.from({length:1000},(_,i)=>({xPct:(i%40+.5)/40,yPct:(Math.floor(i/40)+.5)/25,size:60+i%340}));
  const nearby=worldProximityIndex(all,world,p=>worldProximityBounds(worldEnemyFeet(p,world),WORLD_PARTY_EXIT_RADIUS+Math.min(80,p.size*.25),world));
  let examined=0;
  for(let i=0;i<1000;i++){
    const position={x:(i%40)/40,y:Math.floor(i/40)/25};
    const candidates=nearby(position);
    examined+=candidates.length;
    for(const wasNearby of [true,false])
      assert.equal(worldPartyNearEnemies(position,candidates,world,wasNearby),worldPartyNearEnemies(position,all,world,wasNearby));
  }
  assert.ok(examined < all.length*1000/10, "dense fixture examines fewer than 10% of the full-list candidates");
});

test("proximity candidates retain input order and include points exactly at cell boundaries", () => {
  const world={width:1536,height:1536};
  const items=[{id:"first",x:.25,y:.25},{id:"second",x:.25,y:.25}];
  const nearby=worldProximityIndex(items,world,p=>worldProximityBounds(p,80,world));
  assert.deepEqual(nearby({x:.25,y:.25}),items);
  assert.deepEqual(nearby({x:.25+80/world.width,y:.25}),items);
  assert.deepEqual(nearby({x:.9,y:.9}),[]);
});

test("pickup broad phase keeps the same collectible, nearest and tied choices", () => {
  const world={width:1800,height:2700};
  const items=[
    {id:"unavailable",xPct:.25,yPct:.25,size:100,collectible:false},
    {id:"first",xPct:.26,yPct:.25,size:100,collectible:true},
    {id:"second",xPct:.26,yPct:.25,size:100,collectible:true},
    {id:"distant",xPct:.9,yPct:.7,size:200,collectible:true},
  ] as WorldQuestItemView[];
  const nearby=worldProximityIndex(items.filter(p=>p.collectible),world,p=>
    worldProximityBounds({x:p.xPct,y:p.yPct},WORLD_PICKUP_RADIUS+Math.min(60,p.size*.25),world));
  for(const position of [{x:.25,y:.25},{x:.9,y:.7},{x:.1,y:.1},{x:.26+(WORLD_PICKUP_RADIUS+25)/world.width,y:.25}])
    assert.equal(nearestWorldPickup(position,nearby(position),world),nearestWorldPickup(position,items,world));
});
