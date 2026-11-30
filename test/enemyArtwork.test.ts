import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { ENEMY_PART_TYPES, enemyFacingSchema, enemyFacingKey, readEnemyFacing, enemyFacingScale, DEFAULT_ENEMY_FACING, enemyPartCreateSchema, enemyPartUpdateSchema, enemyPartRect, orderedEnemyArtworkParts, enemyArtworkUrl, enemyPartArtworkUrl, type EnemyArtworkPart } from "../shared/enemyArtwork";
import { cachedEnemyArtwork, composeEnemyArtwork, effectiveEnemyArtworkSql } from "../server/enemyArtwork";
import { registerEnemyAdminRoutes } from "../server/routes/enemyAdmin.routes";

const enemyId="96000000-0000-4000-8000-000000000001";
const png=async(color:string,width=40,height=40)=>"data:image/png;base64,"+(await sharp({create:{width,height,channels:4,background:color}}).png().toBuffer()).toString("base64");
const part=(id:string,partType:string,imageUrl:string,values:Partial<EnemyArtworkPart>={}):EnemyArtworkPart=>({id,partType,imageUrl,posX:100,posY:100,width:200,height:200,zIndex:1,...values});
const sample=async(buf:Buffer,x:number,y:number)=>[...await sharp(buf).extract({left:x,top:y,width:1,height:1}).raw().toBuffer()];

test("saved natural enemy facing is bounded and mirrors travel without altering artwork",()=>{
  assert.equal(DEFAULT_ENEMY_FACING,"right");
  for(const facing of ["left","right"] as const){
    assert.equal(readEnemyFacing(facing),facing);assert.equal(enemyFacingScale(facing,facing),1);
    assert.equal(enemyFacingScale(facing,facing==="left"?"right":"left"),-1);
  }
  for(const bad of [null,undefined,{},"up",true,"scaleX(-1)"])assert.equal(readEnemyFacing(bad),undefined);
  assert.equal(enemyFacingSchema.safeParse("up").success,false);
  assert.equal(enemyFacingKey(enemyId),"enemy-artwork-facing:"+enemyId);
});

test("enemy layers share a viewport-independent canvas, deterministic z-order and strict editable fields", async()=>{
  const body=part("b","body",await png("#ff0000")),head=part("a","head",await png("#0000ff"));
  assert.deepEqual(enemyPartRect(body),{left:"25%",top:"25%",width:"50%",height:"50%"});
  assert.deepEqual(orderedEnemyArtworkParts([body,head]).map(p=>p.id),["a","b"]);
  assert.equal(enemyPartCreateSchema.safeParse({partType:"body",imageData:body.imageUrl}).success,true);
  assert.equal(enemyPartCreateSchema.safeParse({partType:"body",imageData:body.imageUrl,width:801}).success,false);
  assert.equal(enemyPartUpdateSchema.safeParse({id:"other",enemyId:"other"}).success,false);
  assert.equal(enemyPartUpdateSchema.safeParse({imageUrl:"https://example.com"}).success,false);
  assert.equal(enemyPartUpdateSchema.safeParse({zIndex:3,posX:-20}).success,true);
});

test("canonical enemy artwork matches authoring layout, aspect ratio, layer order, clipping and open-eye pose", async()=>{
  const red=await png("#ff0000",80,40),blue=await png("#0000ff"),green=await png("#00ff00");
  const parts=[part("1","body",red),part("2","eyes",blue,{posX:160,posY:160,width:50,height:50,zIndex:2}),
    part("3","closed_eyes",green,{posX:160,posY:160,width:50,height:50,zIndex:3}),
    part("4","tail",green,{posX:-10,posY:0,width:20,height:20,zIndex:0})];
  const result=(await composeEnemyArtwork(parts))!;
  const meta=await sharp(result).metadata();
  assert.equal(meta.width,400);assert.equal(meta.height,400);assert.equal(meta.hasAlpha,true);
  assert.deepEqual(await sample(result,110,110),[0,0,0,0],"wide part is contained, not stretched");
  assert.deepEqual(await sample(result,120,180),[255,0,0,255]);
  assert.deepEqual(await sample(result,180,180),[0,0,255,255],"closed-eye frame not baked into normal art");
  assert.deepEqual(await sample(result,5,5),[0,255,0,255],"negative position is cropped instead of moving the canvas");
  assert.deepEqual(await sample(result,10,5),[0,0,0,0]);
  assert.equal(await composeEnemyArtwork([]),undefined);
});

test("new enemies accept separate mouth frames, retain legacy eye artwork, and composite only the neutral mouth", async () => {
  const closed = await png("#0000ff"), open = await png("#00ff00");
  assert.ok(ENEMY_PART_TYPES.includes("eyes"));
  assert.ok(ENEMY_PART_TYPES.includes("closed_mouth"));
  assert.ok(ENEMY_PART_TYPES.includes("open_mouth"));
  assert.ok(!(ENEMY_PART_TYPES as readonly string[]).includes("closed_eyes"));
  assert.equal(enemyPartCreateSchema.safeParse({ partType: "closed_eyes", imageData: closed }).success, false);
  assert.equal(enemyPartUpdateSchema.safeParse({ partType: "closed_eyes", posX: 30 }).success, true);
  for (const partType of ["closed_mouth", "open_mouth"]) {
    assert.equal(enemyPartCreateSchema.safeParse({ partType, imageData: closed }).success, true);
  }
  const neutral = part("closed", "closed_mouth", closed, { zIndex: 1 });
  const expression = part("open", "open_mouth", open, { zIndex: 2 });
  assert.deepEqual(await sample((await composeEnemyArtwork([neutral, expression]))!, 150, 150), [0,0,255,255]);
  assert.deepEqual(await sample((await composeEnemyArtwork([expression]))!, 150, 150), [0,255,0,255]);
});

test("cached enemy composition refreshes on move, image replacement or removal; SQL retains flat image fallback",async()=>{
  const red=await png("#ff0000"),blue=await png("#0000ff"),parts=[part("1","body",red)];
  const a=(await cachedEnemyArtwork(enemyId,parts))!;
  assert.equal(await cachedEnemyArtwork(enemyId,parts),a);
  const b=(await cachedEnemyArtwork(enemyId,[{...parts[0],posX:0,imageUrl:blue}]))!;
  assert.notDeepEqual(a,b);
  assert.equal(await cachedEnemyArtwork(enemyId,[]),undefined);
  const query=new PgDialect().sqlToQuery(effectiveEnemyArtworkSql(sql`e.id`,sql`e.image_url`)).sql;
  assert.match(query,/EXISTS \(SELECT 1 FROM "enemy_parts"/);
  assert.match(query,/e\.id/);assert.match(query,/ELSE e\.image_url END/);
  assert.equal(enemyArtworkUrl(enemyId),"/api/enemy-artwork/"+enemyId);
  assert.equal(enemyPartArtworkUrl(enemyId,"part"),"/api/enemy-artwork/"+enemyId+"/parts/part");
});

test("admin CRUD validates ownership of part identity and public endpoints serve only image bytes with legacy fallback",async()=>{
  const original=await png("#ff0000"),replacement=await png("#0000ff");
  const parts=new Map<string,EnemyArtworkPart & {enemyId:string}>();
  const routes=new Map<string,Function>(),admin=()=>{};
  const app=Object.fromEntries(["get","post","patch","delete"].map(method=>[method,(path:string,...handlers:Function[])=>{
    if(path.startsWith("/api/admin/"))assert.equal(handlers[0],admin);
    routes.set(method+path,handlers.at(-1)!);
  }]));
  const enemyWrites:unknown[][]=[];
  const storage={
    createEnemy:async(...args:unknown[])=>{enemyWrites.push(args);return {id:enemyId,naturalFacing:args[3]};},
    updateEnemy:async(...args:unknown[])=>{enemyWrites.push(args);return {id:enemyId,naturalFacing:args[4]};},
    getEnemy:async(id:string)=>id===enemyId?{id,imageUrl:original}:undefined,
    getEnemyParts:async(id:string)=>[...parts.values()].filter(p=>p.enemyId===id),
    createEnemyPart:async(value:Omit<EnemyArtworkPart,"id">&{enemyId:string})=>{const p={...value,id:"part"};parts.set(p.id,p);return p;},
    updateEnemyPart:async(id:string,value:Partial<EnemyArtworkPart>)=>{const v=parts.get(id);if(!v)return undefined;const p={...v,...value};parts.set(id,p);return p;},
    deleteEnemyPart:async(id:string)=>{parts.delete(id);},
    getEnemyPart:async(id:string,partId:string)=>{const p=parts.get(partId);return p?.enemyId===id?p:undefined;},
  };
  registerEnemyAdminRoutes(app as any,{storage:storage as any,isAdmin:admin as any});
  const invoke=async(method:string,path:string,params:object,body?:unknown)=>{
    let status=200,value:any,mime="",headers:Record<string,string>={};
    const res={status(n:number){status=n;return this;},json(v:unknown){value=v;return this;},type(v:string){mime=v;return this;},send(v:unknown){value=v;return this;},end(){return this;},setHeader(k:string,v:string){headers[k]=v;return this;}};
    await routes.get(method+path)!({params,body},res);
    return {status,value,mime,headers};
  };
  assert.equal((await invoke("post","/api/admin/enemies",{},{name:"Moth",naturalFacing:"up"})).status,400);
  assert.equal((await invoke("patch","/api/admin/enemies/:id",{id:enemyId},{naturalFacing:"up"})).status,400);
  assert.equal(enemyWrites.length,0);
  assert.equal((await invoke("post","/api/admin/enemies",{},{name:"Moth",naturalFacing:"left"})).value.naturalFacing,"left");
  assert.equal((await invoke("patch","/api/admin/enemies/:id",{id:enemyId},{naturalFacing:"right"})).value.naturalFacing,"right");
  assert.deepEqual(enemyWrites[1],[enemyId,{},undefined,undefined,"right"],"direction-only saves do not set stats, attack styles or drops");
  const adminPath="/api/admin/enemy-parts/:enemyId",partPath="/api/admin/enemy-parts/:partId";
  assert.equal((await invoke("post",adminPath,{enemyId:"missing"},{partType:"body",imageData:original})).status,404);
  const created=await invoke("post",adminPath,{enemyId},{partType:"body",imageData:original});
  assert.equal(created.status,200);assert.equal(created.value.posX,100);assert.equal(created.value.width,200);
  assert.equal((await invoke("patch",partPath,{partId:"part"},{enemyId:"other"})).status,400);
  assert.equal((await invoke("patch",partPath,{partId:"part"},{posX:0,imageData:replacement})).status,200);
  const artwork=await invoke("get","/api/enemy-artwork/:enemyId",{enemyId});
  assert.equal(artwork.mime,"image/png");assert.equal(artwork.headers["Cache-Control"],"public, no-cache");
  assert.deepEqual(await sample(artwork.value,30,140),[0,0,255,255]);
  const path="/api/enemy-artwork/:enemyId/parts/:partId";
  assert.equal((await invoke("get",path,{enemyId:"other",partId:"part"})).status,404);
  assert.equal((await invoke("get",path,{enemyId,partId:"part"})).mime,"image/png");
  await invoke("delete",partPath,{partId:"part"});
  const fallback=await invoke("get","/api/enemy-artwork/:enemyId",{enemyId});
  assert.deepEqual(await sample(fallback.value,5,5),[255,0,0,255]);
});
