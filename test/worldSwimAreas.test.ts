import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { containsSwimPoint, containsSwimAreaPoint, reshapeSwimArea, swimAreaCorners, swimAreaFishPoint, swimShapePoint, readSwimAreas, swimAreaBounds, validSwimAreas, swimAreaKey, swimFishSizePercent, type WorldSwimArea } from "../shared/worlds/worldSwimAreas";
import { loadWorldSwimScene, registerWorldSwimAreasRoutes } from "../server/routes/worldSwimAreas.routes";
import { gameSettings, shopItems, worldScenePlacements } from "../shared/schema";

const fishId = randomUUID(), buildingId = randomUUID();
const fish = {id: randomUUID(), fishId, x: .5, y: .4};
const area: WorldSwimArea = {id: randomUUID(), buildingId: null, groundLevel: 1, x: .2, y: .3, width: .4, height: .1, fish: [fish]};
test("swim layouts reject invalid geometry, duplicated IDs, and excessive animations", () => {
  assert.ok(validSwimAreas([area]));
  for (const bad of [
    [{...area, x: -.1}], [{...area, height: .001}], [{...area, width: .9}],
    [{...area, groundLevel: 5}], [{...area, fish: [{...fish,y: 1.01}]}],
    [{...area, fish: [fish,fish]}], [area,area], [{...area, buildingId: "bad"}],
    [{...area, fish: Array.from({length: 13}, () => ({...fish,id: randomUUID()}))}],
    Array.from({length: 41}, () => ({...area,id: randomUUID(),fish: []})),
  ]) assert.equal(validSwimAreas(bad),false);
  assert.deepEqual(readSwimAreas("true"),[]);
  assert.deepEqual(readSwimAreas("invalid"),[]);
  assert.deepEqual(readSwimAreas(JSON.stringify([area])),[area]);
});
test("legacy and explicitly resized fish validate and round-trip, invalid size fields do not", () => {
  assert.equal(swimFishSizePercent(fish),100);
  for(const sizePercent of [50,75,100,125,200]) {
    const resized={...fish,sizePercent};
    const layout=[{...area,fish:[resized]}];
    assert.equal(swimFishSizePercent(resized),sizePercent);
    assert.ok(validSwimAreas(layout));
    assert.deepEqual(readSwimAreas(JSON.stringify(layout)),layout);
  }
  for(const sizePercent of [0,49,201,125.5,NaN,Infinity,"125",null]) {
    assert.equal(validSwimAreas([{...area,fish:[{...fish,sizePercent}]}]),false);
  }
});
test("expanded ground preserves swim areas in world units; room shapes never change", () => {
  const b = swimAreaBounds(area, 2);
  assert.ok(Math.abs(b.x - .3) < 1e-9);
  assert.ok(Math.abs(b.width * 2700 - area.width * 1800) < 1e-9);
  assert.ok(containsSwimPoint(b, {x: b.x + b.width / 2, y: b.y + b.height / 2}));
  assert.equal(containsSwimPoint(b, {x: 0, y: 0}),false);
  const room = {...area, buildingId}; assert.deepEqual(swimAreaBounds(room,4), room);
});
test("quadrilateral corners reshape independently, preserve fish, and reject crossed or collapsed geometry", () => {
  const shaped = reshapeSwimArea(area,area,0,{x:.28,y:.33})!;
  assert.ok(shaped.corners);
  assert.ok(validSwimAreas([shaped]));
  assert.deepEqual(shaped.fish,area.fish);
  const corners=swimAreaCorners(shaped,shaped);
  assert.ok(Math.abs(corners[0].x-.28)<1e-9);
  assert.ok(Math.abs(corners[0].y-.33)<1e-9);
  for(let i=1;i<4;i++) assert.ok(Math.hypot(corners[i].x-swimAreaCorners(area,area)[i].x,corners[i].y-swimAreaCorners(area,area)[i].y)<1e-9);
  assert.equal(containsSwimAreaPoint(shaped,shaped,{x:.21,y:.31}),false);
  for(const u of [0,.1,.5,.9,1]) for(const v of [0,.2,.5,.8,1]) {
    const q=swimShapePoint(corners,{x:u,y:v});
    const inverse=swimAreaFishPoint(shaped,shaped,q);
    assert.ok(Math.hypot(inverse.x-u,inverse.y-v)<1e-6);
  }
  assert.equal(reshapeSwimArea(shaped,shaped,0,{x:.6,y:.4}),null);
  assert.equal(validSwimAreas([{...shaped,corners:[corners[0],corners[2],corners[1],corners[3]]}]),false);
  assert.deepEqual(readSwimAreas(JSON.stringify([shaped])),[shaped]);
  const expanded=swimAreaBounds(shaped,2), moved=reshapeSwimArea(shaped,expanded,1,{x:expanded.x+expanded.width*.85,y:expanded.y},2)!;
  assert.equal(moved.groundLevel,2);assert.deepEqual(moved.fish,area.fish);
  assert.ok(validSwimAreas([moved]));
});
test("scene reads retain only known building IDs and referenced fish artwork", async () => {
  const room = {...area,id: randomUUID(),buildingId,fish:[{...fish,id:randomUUID()}]};
  const missing = {...area,id: randomUUID(),buildingId: randomUUID(),fish:[]};
  const deleted = {...area,id: randomUUID(),fish:[{...fish,id:randomUUID(),fishId:randomUUID()}]};
  const catalog = [{id:fishId,name:"Gold Fish",imageUrl:"/fish.png",facingDirection:"left",starRarity:3,fishSwimZone:"bottom"}];
  const queried: unknown[] = [];
  const db = {select: (fields: Record<string,unknown>) => ({from(table: unknown) {
    if (table === shopItems) {
      assert.equal(fields.facingDirection,shopItems.facingDirection);
      assert.equal(fields.starRarity,shopItems.starRarity);
      assert.equal(fields.fishSwimZone,shopItems.fishSwimZone);
    }
    queried.push(table);
    const rows = table === gameSettings ? [{value: JSON.stringify([area,room,missing,deleted])}] : catalog;
    return {where: () => ({limit: async () => rows, then: (resolve: (r: unknown[]) => unknown) => Promise.resolve(rows).then(resolve)})};
  }})};
  const result = await loadWorldSwimScene(db as any,"swamp",[{id:buildingId,kind:"building"}]);
  assert.deepEqual(result.swimAreas,[area,room,{...deleted,fish:[]}]);
  assert.deepEqual(result.swimFish,catalog);
  assert.deepEqual(queried,[gameSettings,shopItems]);
});
test("only admin endpoints store world-local references, never inventory or arbitrary payloads", async () => {
  let matchedBuildings: unknown[] = [{id:buildingId}], catalog: unknown[] = [{id:fishId,name:"Gold Fish",imageUrl:"/fish.png"}];
  const writes: unknown[] = [];
  const routes = new Map<string,Function>();
  const admin = () => {};
  const app = {get: (path: string, guard: unknown, handler: Function) => {assert.equal(guard,admin);routes.set(path,handler);},
    put: (path: string, guard: unknown, handler: Function) => {assert.equal(guard,admin);routes.set(path,handler);}};
  const db = {
    select: () => ({from: (table: unknown) => ({where: async () => table === worldScenePlacements ? matchedBuildings : catalog})}),
    insert: (table: unknown) => {assert.equal(table,gameSettings);return {values: (row: unknown) => ({onConflictDoUpdate: async () => {writes.push(row);}})};},
  };
  registerWorldSwimAreasRoutes(app as any,{db:db as any,isAdmin:admin});
  const handler = routes.get("/api/admin/world-editor/:worldId/swim-areas")!;
  async function put(areas: unknown, worldId="swamp") {
    let status = 200, body: any;
    const res = {status(n: number){status=n;return this;},json(b: unknown){body=b;return this;}};
    await handler({params:{worldId},body:{areas}},res); return {status,body};
  }
  const room = {...reshapeSwimArea(area,area,0,{x:.28,y:.32})!,buildingId,fish:[{...fish,sizePercent:150}]};
  const resized = await put([{...room, imageUrl:"not stored",fish:[{...room.fish[0],imageUrl:"not stored"}]}]);
  assert.equal(resized.status,200);
  assert.deepEqual(resized.body.swimAreas,[room]);
  assert.equal((await put([{...room,fish:[{...fish,sizePercent:201}]}])).status,400);
  assert.equal(writes.length,1);
  const written = writes[0] as {key: string; value: string};
  assert.equal(written.key,swimAreaKey("swamp"));
  assert.deepEqual(JSON.parse(written.value),[room]);
  matchedBuildings = []; assert.equal((await put([room])).status,400);
  catalog = []; assert.equal((await put([area])).status,400);
  assert.equal((await put([area],"invalid")).status,404);
  assert.equal((await put([{...area,width:2}])).status,400);
  assert.equal(writes.length,1);
});
