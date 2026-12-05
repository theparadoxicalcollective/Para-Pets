import { defaultHolidayEvent, holidayEventKey, type HolidayEvent } from "../shared/worlds/holidayEvent";
import test from "node:test";
import assert from "node:assert/strict";
import { PgDialect } from "drizzle-orm/pg-core";
import { gameSettings, worldScenePlacements, worldSceneAssets } from "../shared/schema";
import { attractionSceneId, attractionRoamSceneId, parseAttractionSceneId, sceneRootWorldId, isWorldSceneId, worldSceneMaxGroundLevel } from "../shared/worlds/worldAttractions";
import { WORLD_DEFINITION_LIST, isKnownWorldId } from "../shared/worlds/worldRegistry";
import { effectiveWorldLocked, worldLockKey, worldLockedForPlayer } from "../shared/worlds/worldAccess";
import { defaultWorldSceneDraft } from "../shared/worlds/worldSceneDraft";
import { roomButtonKey } from "../shared/worlds/worldRoomButtons";
import { attractionSceneDenial, loadAttractionBuildingIds } from "../server/attractionSceneAccess";
import { registerWorldSceneDraftRoutes } from "../server/routes/worldSceneDraft.routes";
import { registerWorldScenePublicationRoutes } from "../server/routes/worldScenePublication.routes";
import { registerWorldQuestItemRoutes } from "../server/routes/worldQuestItems.routes";
import { registerWorldRoomButtonRoutes } from "../server/routes/worldRoomButtons.routes";

const buildingId = "ab123456-1234-4321-aaaa-abcdef123456";
const otherId = "ab123456-1234-4321-aaaa-abcdef123457";
const sceneId = attractionSceneId("swamp", buildingId)!;
const saved = JSON.stringify({revision:1,buttons:[],roomPurpose:"attraction"});
const parent = {id:buildingId,worldId:"swamp",kind:"building",isShop:false,legacyLocationId:null};

test("attraction ID belongs to one placed building, not its asset or map registry", () => {
  assert.deepEqual(parseAttractionSceneId(sceneId), {sceneId,parentWorldId:"swamp",buildingId});
  assert.equal(sceneRootWorldId(sceneId), "swamp");
  assert.equal(isWorldSceneId(sceneId), true);
  assert.equal(isKnownWorldId(sceneId), false);
  assert.equal(WORLD_DEFINITION_LIST.length, 8);
  assert.notEqual(sceneId, attractionSceneId("swamp",otherId));
  assert.notEqual(sceneId, attractionSceneId("haunted_woods",buildingId));
  for (const bad of ["", "attraction--unknown--"+buildingId, sceneId+"--"+otherId, "attraction--swamp--"+buildingId.toUpperCase(), "attraction--swamp--abc"]) {
    assert.equal(parseAttractionSceneId(bad),null);
    assert.equal(isWorldSceneId(bad),false);
  }
  assert.equal(attractionSceneId(sceneId,otherId),null);
  assert.equal(attractionRoamSceneId(sceneId),sceneId);
  assert.equal(attractionRoamSceneId(sceneId+"-"+otherId),sceneId);
  assert.equal(attractionRoamSceneId(sceneId+"-fake-room"),null);
  assert.deepEqual(defaultWorldSceneDraft(sceneId),{worldId:sceneId,groundLevel:1,groundTheme:"swamp",hasSavedDraft:false,updatedAt:null});
  assert.equal(worldSceneMaxGroundLevel(sceneId),2);
  assert.ok(worldSceneMaxGroundLevel("swamp")>2);
  assert.equal(worldLockKey(sceneId),worldLockKey("swamp"));
  assert.equal(effectiveWorldLocked(sceneId,"true"),true);
  assert.equal(effectiveWorldLocked(sceneId,"false"),false);
  assert.equal(worldLockedForPlayer(sceneId,[{worldId:"swamp",locked:true}]),true);
  assert.equal(worldLockedForPlayer(sceneId,[{worldId:"swamp",locked:false}]),false);
});

function fixture(options: {building?: typeof parent | null; settings?: string; locked?: boolean; event?: HolidayEvent} = {}) {
  const building = options.building === undefined ? parent : options.building;
  const settings = options.settings === undefined ? saved : options.settings;
  const reads: {table: unknown; params: unknown[]}[] = [];
  const dialect = new PgDialect();
  const db = {
    execute:async()=>({rows:[]}),
    select: () => {
      let table: unknown, params: unknown[] = [];
      const query = {
        from(value: unknown) {table=value;return this;},
        where(value: Parameters<PgDialect["sqlToQuery"]>[0]) {params=dialect.sqlToQuery(value).params;return this;},
        limit(){return this;},orderBy(){return this;},
        then(resolve: (rows: unknown[]) => unknown) {
          reads.push({table,params});
          const roomKey = roomButtonKey("swamp",buildingId);
          const rows = table === worldScenePlacements
            ? building && params.includes(building.id) && params.includes(building.worldId) && params.includes(building.kind) ? [building] : []
            : table === gameSettings && params.includes(roomKey) ? [{key:roomKey,value:settings}]
            : table === gameSettings && params.includes(worldLockKey("swamp")) ? [{value:String(!!options.locked)}]
            : table === gameSettings && params.includes(holidayEventKey(sceneId)) && options.event ? [{key:holidayEventKey(sceneId),value:JSON.stringify(options.event)}] : [];
          return Promise.resolve(rows).then(resolve);
        }
      };
      return query;
    }
  };
  return {db:db as any,reads};
}

test("attraction access checks live parent placement and type, then the parent's lock", async () => {
  const {db,reads} = fixture();
  assert.equal(await attractionSceneDenial(db,"swamp",{}),null);
  assert.equal(reads.length,0,"registered world needs no additional parent queries");
  assert.equal(await attractionSceneDenial(db,sceneId,{}),null);
  assert.deepEqual(reads.map(r=>r.table),[worldScenePlacements,gameSettings,gameSettings,gameSettings]);
  assert.deepEqual(await attractionSceneDenial(db,attractionSceneId("haunted_woods",buildingId)!,{}),{status:404,message:"Attraction not found"});
  for (const options of [{building:null},{building:{...parent,isShop:true}},{settings:"{}"},{settings:JSON.stringify({roomPurpose:"mini_game",buttons:[]})},{settings:JSON.stringify({roomPurpose:"attraction",buttons:null})}]) {
    assert.deepEqual(await attractionSceneDenial(fixture(options).db,sceneId,{isAdmin:true}),{status:404,message:"Attraction not found"});
  }
  const locked = fixture({locked:true});
  for (const viewer of [{},{isModerator:true}]) {
    assert.deepEqual(await attractionSceneDenial(locked.db,sceneId,viewer),{status:403,message:"Coming Soon"});
  }
  assert.equal(await attractionSceneDenial(locked.db,sceneId,{isAdmin:true}),null);
  assert.equal(await attractionSceneDenial(locked.db,sceneId,undefined,true),null);
  assert.deepEqual(await loadAttractionBuildingIds(db,"swamp",[parent,{...parent,id:otherId}]),new Set([buildingId]));
});

test("player scene and admin draft routes enforce parent validation and expansion cap before mutations", async () => {
  type Handler = (req:any,res:any)=>Promise<unknown>;
  for (const options of [{building:null},{locked:true}]) {
    const {db,reads} = fixture(options);
    const routes = new Map<string,Handler>();
    const isAdmin=()=>{},isAuthenticated=()=>{};
    const app={get(path:string,_auth:unknown,handler:Handler){routes.set("GET "+path,handler);},put(path:string,_auth:unknown,handler:Handler){routes.set("PUT "+path,handler);}};
    registerWorldScenePublicationRoutes(app as any,{db,isAdmin,isAuthenticated});
    registerWorldSceneDraftRoutes(app as any,{db,isAdmin});
    async function call(method:string,path:string,body?:unknown) {
      let status=200,payload:any;
      const res={status(code:number){status=code;return this;},json(data:unknown){payload=data;},set(){return this;}};
      await routes.get(method+" "+path)!({params:{worldId:sceneId},body,user:{isModerator:true}},res);
      return {status,payload};
    }
    const player=await call("GET","/api/worlds/:worldId/player-scene");
    assert.equal(player.status,options.building===null?404:403);
    assert.equal(reads.some(r=>r.table===worldSceneAssets),false);
    const before=reads.length;
    assert.equal((await call("PUT","/api/admin/world-editor/:worldId/draft",{groundLevel:3,groundTheme:"swamp"})).status,400);
    assert.equal(reads.length,before);
    if(options.building===null) assert.equal((await call("PUT","/api/admin/world-editor/:worldId/draft",{groundLevel:2,groundTheme:"swamp"})).status,404);
    else {
      const draft=await call("GET","/api/admin/world-editor/:worldId/draft");
      assert.equal(draft.status,200);
      assert.equal(draft.payload.worldId,sceneId);
      assert.equal(draft.payload.groundLevel,1);
    }
  }
});


test("pickup mutations refuse missing attractions and nested attractions are rejected", async () => {
  const {db,reads} = fixture({building:null});
  type Handler = (req:any,res:any)=>Promise<unknown>;
  const routes=new Map<string,Handler>();
  const app=Object.fromEntries(["get","post","put","patch","delete"].map(method=>[method,(path:string,_auth:unknown,handler:Handler)=>routes.set(method+" "+path,handler)]));
  const isAdmin=()=>{},isAuthenticated=()=>{};
  registerWorldQuestItemRoutes(app as any,{db,isAdmin,isAuthenticated});
  registerWorldRoomButtonRoutes(app as any,{db,isAdmin,processWorldImage:async()=>""});
  async function call(method:string,path:string,body:unknown) {
    let status=200;
    const res={status(code:number){status=code;return this;},json(){},sendStatus(code:number){status=code;}};
    await routes.get(method+" "+path)!({params:{worldId:sceneId,buildingId:otherId},body},res);
    return status;
  }
  const before=reads.length;
  assert.equal(await call("put","/api/admin/world-editor/:worldId/buildings/:buildingId/buttons",{revision:0,buttons:[],roomPurpose:"attraction"}),400);
  assert.equal(reads.length,before);
  for(const method of ["post","patch","delete"]) {
    assert.equal(await call(method,"/api/admin/world-editor/:worldId/quest-items"+(method==="post"?"":"/:placementId"),{}),404);
  }
  assert.ok(reads.every(r=>r.table===worldScenePlacements),"denied before touching any pickup record");
});

test("holiday attraction gates unstarted and expired events but keeps the admin editor available", async () => {
  const locked = {...defaultHolidayEvent(),enabled:true};
  const now=Date.now();
  const run={id:"ab123456-1234-4321-aaaa-abcdef123459",startedAt:now-1000,endsAt:now+60000};
  for(const [event,message] of [[locked,"This event is not open yet"],[{...locked,run:{...run,endsAt:now-1}},"This event has ended"]] as const){
    const {db}=fixture({event});
    assert.deepEqual(await attractionSceneDenial(db,sceneId,{isModerator:true}),{status:403,message});
    assert.equal(await attractionSceneDenial(db,sceneId,{isAdmin:true}),null);
    assert.equal(await attractionSceneDenial(db,sceneId,undefined,true),null);
  }
  const live=fixture({event:{...locked,run}});
  assert.equal(await attractionSceneDenial(live.db,sceneId,{}),null);
});
