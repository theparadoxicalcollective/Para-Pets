import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../shared/schema";
import { registerWorldHatcheryRoutes } from "../server/routes/worldHatchery.routes";
import { HATCHING_SPOT_PREFIX, HATCHING_SPOT_LABEL } from "../shared/worlds/worldHatchery";
import { roomButtonKey } from "../shared/worlds/worldRoomButtons";
import type { AddressInfo } from "node:net";

// Only an explicitly disposable CI DB, never production.
const connectionString=process.env.PURCHASE_TEST_DATABASE_URL;
test("hatchery ownership, persistent spots, atomic potion consumption, progress retention and hatch", {skip:!connectionString&&"Requires disposable PostgreSQL (PURCHASE_TEST_DATABASE_URL)"},async()=>{
  const root=new pg.Pool({connectionString}),namespace="hatchery_test_"+randomUUID().replaceAll("-","");
  await root.query("CREATE SCHEMA "+namespace);
  const pool=new pg.Pool({connectionString,options:"-c search_path="+namespace,max:8});
  const db=drizzle(pool,{schema});
  const room=randomUUID(),room2=randomUUID(),asset=randomUUID(),egg=randomUUID(),otherEgg=randomUUID(),listed=randomUUID(),petType=randomUUID(),potion=randomUUID(),potionType=randomUUID();
  const spot={id:HATCHING_SPOT_PREFIX+randomUUID().slice(9),label:HATCHING_SPOT_LABEL,x:.2,y:.2,width:.2,height:.1};
  const second={...spot,id:HATCHING_SPOT_PREFIX+randomUUID().slice(9),x:.6};
  const roomConfig={revision:1,buttons:[spot,second],roomPurpose:"hatchery"};
  let server:ReturnType<ReturnType<typeof express>["listen"]>|undefined;
  try{
    await pool.query(`
      CREATE TABLE users(id varchar PRIMARY KEY);
      CREATE TABLE game_settings(key text PRIMARY KEY,value text NOT NULL);
      CREATE TABLE world_scene_placements(id varchar PRIMARY KEY,world_id text,kind text,is_shop boolean,legacy_location_id varchar,asset_id varchar);
      CREATE TABLE world_scene_assets(id varchar PRIMARY KEY,world_id text,interior_image_url text);
      CREATE TABLE shop_items(id varchar PRIMARY KEY,type text,name text,rarity integer,image_url text,egg_image_url text,hatched_image_url text,hatch_time integer,special_type text,special_amount integer);
      CREATE TABLE user_inventory(id varchar PRIMARY KEY,user_id varchar,shop_item_id varchar,is_hatched boolean,pet_level integer,pet_nickname text,hatch_started_at timestamp,quantity integer,is_listed boolean);
      CREATE TABLE clearing_shop_purchases(inventory_id varchar);
      INSERT INTO users VALUES ('a'),('b');
    `);
    await pool.query("INSERT INTO world_scene_assets VALUES ($1,'swamp','/room')",[asset]);
    await pool.query("INSERT INTO world_scene_placements VALUES ($1,'swamp','building',false,NULL,$3),($2,'swamp','building',false,NULL,$3)",[room,room2,asset]);
    await pool.query("INSERT INTO game_settings VALUES ($1,$2),($3,$2),('world-locked:swamp','false')",[roomButtonKey("swamp",room),JSON.stringify(roomConfig),roomButtonKey("swamp",room2)]);
    await pool.query("INSERT INTO shop_items VALUES ($1,'pet','Egg',3,'/item','/egg','/pet',2,NULL,NULL),($2,'special','Potion',1,'/potion',NULL,NULL,NULL,'hatch_time',60)",[petType,potionType]);
    const start=new Date(Date.now()-60000);
    await pool.query("INSERT INTO user_inventory VALUES ($1,'a',$5,false,1,NULL,$7,1,false),($2,'b',$5,false,1,NULL,NULL,1,false),($3,'a',$5,false,1,NULL,NULL,1,true),($4,'a',$6,false,1,NULL,NULL,2,false)",[egg,otherEgg,listed,potion,petType,potionType,start.toISOString()]);
    const app=express();app.use(express.json());
    registerWorldHatcheryRoutes(app,{db:db as any,isAuthenticated:(req,res,next)=>{const id=req.headers["x-test-player"];if(!id)return void res.sendStatus(401);req.user={id} as any;next();}});
    server=app.listen(0);await new Promise<void>(resolve=>server!.once("listening",resolve));
    const base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
    const call=async(id:string,building:string,body?:Record<string,unknown>)=>{const res=await fetch(base+"/api/worlds/swamp/buildings/"+building+"/hatchery",{method:body?"POST":"GET",headers:{"x-test-player":id,"content-type":"application/json"},body:body?JSON.stringify(body):undefined});return {status:res.status,data:await res.json() as any};};
    const place=(inventoryId:string,spotId=spot.id)=>({action:"place",spotId,inventoryId});
    assert.deepEqual((await call("a",room)).data.eggs.map((e:any)=>e.inventoryId),[egg]);
    assert.deepEqual((await call("b",room)).data.eggs.map((e:any)=>e.inventoryId),[otherEgg]);
    assert.equal((await call("a",room,place(otherEgg))).status,409);
    const placed=await call("a",room,place(egg));assert.equal(placed.status,200);
    assert.equal(placed.data.occupied[spot.id].inventoryId,egg);
    assert.ok(Math.abs(Date.parse(placed.data.occupied[spot.id].hatchStartedAt)-start.getTime())<3);
    assert.equal((await call("a",room2,place(egg))).status,409);
    assert.equal((await call("a",room,{action:"hatch",spotId:spot.id,inventoryId:egg})).status,409);
    assert.equal((await call("b",room,{action:"remove",spotId:spot.id,inventoryId:egg})).status,409);
    assert.equal((await call("b",room,place(otherEgg))).status,200);
    const use={action:"potion",spotId:spot.id,inventoryId:egg,potionId:potion};
    const sped=await call("a",room,use);assert.equal(sped.status,200);assert.equal(sped.data.potions[0].quantity,1);
    const reduced=sped.data.occupied[spot.id].hatchStartedAt;
    assert.ok(Math.abs(Date.parse(reduced)-(start.getTime()-3600000))<3);
    const removed=await call("a",room,{action:"remove",spotId:spot.id,inventoryId:egg});
    assert.equal(removed.data.eggs[0].hatchStartedAt,reduced);assert.deepEqual(removed.data.occupied,{});
    assert.equal((await call("a",room2,place(egg,second.id))).status,200);
    const last=await call("a",room2,{...use,spotId:second.id});assert.equal(last.status,200);assert.deepEqual(last.data.potions,[]);
    const hatch={action:"hatch",spotId:second.id,inventoryId:egg};
    const results=await Promise.all([call("a",room2,hatch),call("a",room2,hatch)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    assert.equal(results.find(r=>r.status===200)!.data.hatched.inventoryId,egg);
    assert.deepEqual((await call("a",room2)).data.occupied,{});
    const owned=await pool.query("SELECT is_hatched,quantity FROM user_inventory WHERE id=$1",[egg]);
    assert.deepEqual(owned.rows,[{is_hatched:true,quantity:1}]);
    assert.equal((await call("b",room)).data.occupied[spot.id].inventoryId,otherEgg);
    // Admin can remove a spot without deleting its egg or resetting the timer.
    await pool.query("UPDATE game_settings SET value=$1 WHERE key=$2",[JSON.stringify({...roomConfig,buttons:[second]}),roomButtonKey("swamp",room)]);
    const recovered=await call("b",room);
    assert.deepEqual(recovered.data.occupied,{});
    assert.equal(recovered.data.eggs[0].inventoryId,otherEgg);
    assert.ok(recovered.data.eggs[0].hatchStartedAt);
  }finally{
    if(server)await new Promise<void>((resolve,reject)=>server!.close(err=>err?reject(err):resolve()));
    await pool.end();await root.query("DROP SCHEMA "+namespace+" CASCADE");await root.end();
  }
});
