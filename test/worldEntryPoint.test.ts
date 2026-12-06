import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { registerWorldSceneDraftRoutes } from "../server/routes/worldSceneDraft.routes";
import { WORLD_DEFINITION_LIST } from "../shared/worlds/worldRegistry";
import { DEFAULT_WORLD_ENTRY_POINT, parseWorldEntryPoint, savedWorldEntryPoint, worldEntryPointKey } from "../shared/worlds/worldEntryPoint";
import { worldWalkCollision, worldWalkSpawn } from "../client/src/lib/worldSceneWalk";

test("world entry point defaults safely and retains its ground offset across expansion", () => {
  const point = { xPct: .2, yPct: .7 };
  assert.deepEqual(parseWorldEntryPoint(point), point);
  for (const input of [undefined, null, [], {}, {xPct:"0.2",yPct:.3}, {xPct:NaN,yPct:.5}, {xPct:1.1,yPct:.5}])
    assert.equal(parseWorldEntryPoint(input), null);
  assert.deepEqual(savedWorldEntryPoint(undefined, 1), DEFAULT_WORLD_ENTRY_POINT);
  assert.deepEqual(savedWorldEntryPoint("invalid", 1), DEFAULT_WORLD_ENTRY_POINT);
  assert.deepEqual(savedWorldEntryPoint(JSON.stringify({ ...point, groundLevel: 1 }), 1), point);
  const expanded = savedWorldEntryPoint(JSON.stringify({ ...point, groundLevel: 1 }), 2);
  assert.ok(Math.abs(expanded.xPct-.3)<1e-10 && Math.abs(expanded.yPct-(.5+.2*2/3))<1e-10);
  assert.equal(new Set(WORLD_DEFINITION_LIST.map(world => worldEntryPointKey(world.id))).size, WORLD_DEFINITION_LIST.length);
  const world = {width:1800,height:2700}, collision = worldWalkCollision([],world,()=>undefined);
  assert.deepEqual(worldWalkSpawn(world,collision,{x:.2,y:.7}),{x:.2,y:.7});
  assert.equal(collision(worldWalkSpawn(world,collision,{x:0,y:0})),false);
});

test("actual admin route validates point, world ID and displayed ground size; only upserts this world's key", async () => {
  let handler: ((req:any,res:any)=>Promise<unknown>) | undefined;
  const hasAdmin = () => {};
  const rows = new Map<string,string>();
  let pending: {key:string;value:string};
  const app = {get(){},put(path:string,auth:unknown,fn:typeof handler){
    if (path.endsWith("/entry-point")) { assert.equal(auth,hasAdmin); handler=fn; }
  }};
  const db = { select:()=>({from(){return this},where(){return this},limit(){return Promise.resolve([{groundLevel:1}])}}),
    insert:()=>({values(value:typeof pending){pending=value;return this},onConflictDoUpdate(){rows.set(pending.key,pending.value);return Promise.resolve()}}) };
  registerWorldSceneDraftRoutes(app as any,{db:db as any,isAdmin:hasAdmin});
  const request = async (worldId:string,body:unknown)=>{
    let code=200,payload:unknown;
    await handler!({params:{worldId},body},{status(value:number){code=value;return this},json(value:unknown){payload=value;return this}});
    return [code,payload];
  };
  assert.equal((await request("pet_park",{xPct:.3,yPct:.4,groundLevel:1}))[0],404);
  assert.equal((await request("swamp",{xPct:1.2,yPct:.4,groundLevel:1}))[0],400);
  assert.equal((await request("swamp",{xPct:.3,yPct:.4,groundLevel:2}))[0],409);
  assert.equal(rows.size,0);
  assert.deepEqual(await request("swamp",{xPct:.3,yPct:.4,groundLevel:1}),[200,{entryPoint:{xPct:.3,yPct:.4}}]);
  await request("haunted_woods",{xPct:.8,yPct:.2,groundLevel:1});
  await request("swamp",{xPct:.6,yPct:.4,groundLevel:1});
  assert.equal(rows.size,2);
  assert.deepEqual(savedWorldEntryPoint(rows.get(worldEntryPointKey("swamp")),1),{xPct:.6,yPct:.4});
  assert.deepEqual(savedWorldEntryPoint(rows.get(worldEntryPointKey("haunted_woods")),1),{xPct:.8,yPct:.2});
});

test("player API returns the saved entry, player collision resolves it once, and marker is admin-only", () => {
  const api = readFileSync("server/routes/worldScenePublication.routes.ts","utf8");
  const admin = readFileSync("client/src/pages/WorldSceneEditorPage.tsx","utf8");
  const player = readFileSync("client/src/pages/WorldScenePlayerPage.tsx","utf8");
  assert.match(api,/entryPoint: savedWorldEntryPoint\(entry\.find\(row => row\.key === worldEntryPointKey\(worldId\)\)\?\.value, ground.groundLevel\)/);
  assert.match(admin,/<WorldEntryMarker key=\{worldId\}/);
  assert.match(player,/worldWalkSpawn\(worldSize, blocked, entry \? \{ x: entry.xPct, y: entry.yPct \}/);
  assert.doesNotMatch(player,/WorldEntryMarker|world-entry-point-marker/);
});
