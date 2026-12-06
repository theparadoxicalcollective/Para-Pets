import test from "node:test";
import assert from "node:assert/strict";
import { PgDialect } from "drizzle-orm/pg-core";
import { enemies, enemyParts, gameSettings, worldSceneDrafts } from "../shared/schema";
import { loadWorldEnemyScene, registerWorldEnemyPlacementRoutes } from "../server/routes/worldEnemyPlacements.routes";
import { readWorldEnemyPlacements, worldEnemyKey, worldEnemyPlacementView, validWorldEnemyPlacement } from "../shared/worlds/worldEnemyPlacements";
import { parkGroundSize } from "../shared/petParkGround";
import { readFileSync } from "node:fs";

const enemyId = "96000000-0000-4000-8000-000000000001";
const placementId = "96000000-0000-4000-8000-000000000002";
const enemy = {id:enemyId,name:"Shadow Moth",imageUrl:"/moth.webp",atk:12,health:80,isBoss:false};
const base = {id:placementId,enemyId,xPct:.22,yPct:.65,size:130,flipped:false,groundLevel:1};

test("stored enemy placements preserve world anchors on ground expansion and contain no copied artwork or stats", () => {
  assert.equal(validWorldEnemyPlacement(base),true);
  assert.deepEqual(readWorldEnemyPlacements(JSON.stringify([{...base,imageUrl:"/injected",atk:999}])),[base]);
  assert.deepEqual(readWorldEnemyPlacements(JSON.stringify([base,base])),[]);
  assert.deepEqual(readWorldEnemyPlacements(JSON.stringify([{...base,xPct:1.1}])),[]);
  assert.deepEqual(readWorldEnemyPlacements("not JSON"),[]);
  const expanded = worldEnemyPlacementView(base,"swamp",2);
  const before = parkGroundSize(1), after = parkGroundSize(2);
  assert.ok(Math.abs((expanded.xPct-.5)*after.width-(base.xPct-.5)*before.width)<.000001);
  assert.ok(Math.abs((expanded.yPct-.5)*after.height-(base.yPct-.5)*before.height)<.000001);
  assert.equal(expanded.kind,"enemy");
  assert.equal(expanded.enemyId,enemyId);
  assert.equal(expanded.assetId,null);
  assert.equal(expanded.isShop,false);
});

test("admin routes create, update and remove catalog-linked enemies only in the chosen world", async () => {
  const settings = new Map<string,string>();
  const dialect = new PgDialect();
  const routes = new Map<string, Function>();
  let locks=0;
  let partRows:any[]=[];
  let catalogImage=enemy.imageUrl;
  let facingRaw:string|undefined;
  const db = {
    select() { return { from(table: unknown) { return { where(condition: Parameters<PgDialect["sqlToQuery"]>[0]) {
      const params = dialect.sqlToQuery(condition).params;
      const matched = table === gameSettings
        ? (settings.has(String(params[0])) ? [{value:settings.get(String(params[0]))}] : [])
        : table === worldSceneDrafts ? [{groundLevel:1}]
        : table === enemies && params.includes(enemyId) ? [{...enemy,imageUrl:catalogImage,facingRaw}]
        : table===enemyParts && params.includes(enemyId) ? partRows : [];
      return Object.assign(Promise.resolve(matched),{limit:async()=>matched});
    } }; } }; },
    execute:async()=>{locks++;},
    insert(table: unknown) { assert.equal(table,gameSettings);return { values(row:{key:string,value:string}) {
      return {onConflictDoUpdate:async()=>{settings.set(row.key,row.value);}};
    } }; },
    transaction:async (fn: (tx: unknown)=>Promise<unknown>)=>fn(db),
  };
  const admin = ()=>{};
  const app = Object.fromEntries(["post","patch","delete"].map(method=>[method,(path:string,middleware:unknown,handler:Function)=>{
    assert.equal(middleware,admin);routes.set(method+path,handler);
  }]));
  registerWorldEnemyPlacementRoutes(app as any,{db:db as any,isAdmin:admin as any});
  const root="/api/admin/world-editor/:worldId/enemy-placements";
  const invoke = async (method:string,worldId:string,body:unknown,placementId?:string) => {
    let status=200, output:any;
    const res={status(value:number){status=value;return this;},json(value:unknown){output=value;return this;}};
    await routes.get(method+root+(method==="post"?"":"/:placementId"))!({params:{worldId,placementId},body},res);
    return {status,output};
  };
  const created=await invoke("post","swamp",{enemyId,xPct:.45,yPct:.6,size:130,flipped:false});
  assert.equal(created.status,201);
  const id=created.output.id;
  assert.equal(settings.size,1);
  assert.deepEqual((await loadWorldEnemyScene(db as any,"swamp")).enemies,[enemy]);
  // A parts-only template receives an effective artwork URL and metadata from
  // the same canonical catalog, without changing saved placement transforms.
  catalogImage="/api/enemy-artwork/"+enemyId;
  facingRaw="left";
  partRows=[{id:"body-part",enemyId,partType:"body",posX:0,posY:0,width:400,height:400,zIndex:1,revision:"abc"}];
  const layered=await loadWorldEnemyScene(db as any,"swamp");
  assert.equal(layered.enemies[0].imageUrl,catalogImage);
  assert.equal(layered.enemies[0].naturalFacing,"left");
  assert.deepEqual(layered.enemies[0].parts,[{id:"body-part",partType:"body",posX:0,posY:0,width:400,height:400,zIndex:1,imageUrl:catalogImage+"/parts/body-part?v=abc"}]);
  assert.deepEqual(layered.enemyPlacements,[created.output]);
  const second=await invoke("post","swamp",{enemyId,xPct:.24,yPct:.25,size:90,flipped:true});
  assert.equal(second.status,201);
  assert.equal((await loadWorldEnemyScene(db as any,"swamp")).enemies.length,1);
  await invoke("delete","swamp",null,second.output.id);
  assert.deepEqual((await loadWorldEnemyScene(db as any,"haunted_woods")).enemyPlacements,[]);
  assert.equal((await invoke("patch","haunted_woods",{size:150},id)).status,404);
  assert.equal((await invoke("patch","swamp",{size:0},id)).status,400);
  assert.equal((await invoke("patch","swamp",{enemyId:placementId},id)).status,400);
  assert.equal((await invoke("post","swamp",{enemyId:placementId,xPct:.5,yPct:.5,size:130,flipped:false})).status,400);
  assert.equal((await invoke("patch","swamp",{xPct:.32,size:150,flipped:true},id)).status,200);
  const saved=readWorldEnemyPlacements(settings.get(worldEnemyKey("swamp")));
  assert.deepEqual(saved,[{...created.output,xPct:.32,size:150,flipped:true}]);
  assert.equal((await invoke("delete","haunted_woods",null,id)).status,404);
  assert.equal((await invoke("delete","swamp",null,id)).status,200);
  assert.deepEqual((await loadWorldEnemyScene(db as any,"swamp")).enemyPlacements,[]);
  assert.ok(locks>0);
  settings.set(worldEnemyKey("swamp"),"corrupt layout");
  assert.equal((await invoke("post","swamp",{enemyId,xPct:.45,yPct:.6,size:130,flipped:false})).status,409);
  assert.equal(settings.get(worldEnemyKey("swamp")),"corrupt layout");
});

test("player scene exposes only saved world enemy entries and keeps clearing routes untouched", () => {
  const publication=readFileSync("server/routes/worldScenePublication.routes.ts","utf8");
  assert.match(publication,/const \[decorAssets, swimScene, miniPets, enemyScene, questItems, attractionDimmer, decorRoam\] = await Promise\.all\(\[[\s\S]*?loadWorldEnemyScene\(db, worldId\)/);
  assert.match(publication,/\.\.\.swimScene, miniPets, \.\.\.enemyScene, \.\.\.questItems/);
  const player=readFileSync("client/src/pages/WorldScenePlayerPage.tsx","utf8");
  assert.match(player,/worldEnemyPlacementView\(p, worldId, groundLevel\)/);
  assert.match(player,/data-world-enemy=\{enemy \? p.id : undefined\}/);
  assert.match(player,/<MiniPetArtwork pet=\{miniPet\} scene worldRoam/);
  assert.match(player,/<EnemyPartArtwork parts=\{enemy.parts\} naturalFacing=\{enemy.naturalFacing\} animated=\{visible\}/);
  assert.match(player,/<WorldSceneArtwork imageUrl=\{enemy.imageUrl\}/);
});
