import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import express, { type RequestHandler } from "express";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import sharp from "sharp";
import type { db } from "../server/db";
import { prepareTranquilArtwork, registerTranquilRoutes, tranquilOwnerScope } from "../server/routes/tranquil.routes";
import { parseTranquilItems, parseTranquilAreas, tranquilDecorChangesValid, validTranquilDarkness, TRANQUIL_ROOT, TRANQUIL_ITEM_LIMIT } from "../shared/tranquilScene";
import type { WorldSwimArea } from "../shared/worlds/worldSwimAreas";
import { getPlayerRoutePresentation, shouldHideFloatingNav } from "../client/src/lib/playerPagePresentation";
import { shouldUseDocumentLayout } from "../client/src/lib/stage";

const id = randomUUID();
const effect = {id,kind:"effect",name:"Campfire",assetId:null,effectType:"fire",effectColor:null,xPct:.5,yPct:.5,size:84,rotation:0,flipped:false} as const;
const decor = {...effect,kind:"decor",name:"Decor",effectType:null} as const;
const area: WorldSwimArea = {id:randomUUID(),buildingId:null,groundLevel:1,x:.2,y:.2,width:.4,height:.3,fish:[]};

test("private scenes reject invented artwork, duplicate placements, malformed geometry and non-scene swim areas", () => {
  assert.deepEqual(parseTranquilItems([effect]), [effect]);
  for (const bad of [{...effect,xPct:NaN},{...effect,size:1001},{...effect,rotation:-1},{...effect,effectColor:"#ffffff"},{...effect,effectType:"other"}])
    assert.equal(parseTranquilItems([bad]),null);
  assert.equal(parseTranquilItems([effect,effect]),null);
  assert.equal(parseTranquilItems(Array.from({length:TRANQUIL_ITEM_LIMIT+1},()=>({...effect,id:randomUUID()}))),null);
  assert.equal(tranquilDecorChangesValid([], [decor]),false);
  assert.equal(tranquilDecorChangesValid([decor], [{...decor,xPct:.1}]),true);
  assert.equal(tranquilDecorChangesValid([decor], [effect]),false);
  assert.equal(tranquilDecorChangesValid([decor], []),true);
  assert.deepEqual(parseTranquilAreas([area]),[area]);
  assert.equal(parseTranquilAreas([{...area,buildingId:randomUUID()}]),null);
  assert.equal(parseTranquilAreas([{...area,groundLevel:2}]),null);
  assert.equal(validTranquilDarkness(75),true);
  assert.equal(validTranquilDarkness(91),false);
  assert.match(tranquilOwnerScope("%_wildcard"),/^[a-f0-9]{64}$/);
  assert.notEqual(tranquilOwnerScope("admin1"),tranquilOwnerScope("admin2"));
});

test("Tranquil is a fullscreen isolated admin document rather than a player stage route", () => {
  assert.equal(getPlayerRoutePresentation("/admin/tranquil"),"isolated");
  assert.equal(shouldHideFloatingNav("/admin/tranquil"),true);
  assert.equal(shouldUseDocumentLayout("/admin/tranquil",390),true);
  assert.equal(shouldUseDocumentLayout("/admin/tranquil",1366),true);
});

const artwork = async () => "data:image/png;base64,"+ (await sharp({create:{width:320,height:160,channels:4,background:{r:25,g:90,b:100,alpha:.5}}}).png().toBuffer()).toString("base64");

test("artwork is decoded and privately re-encoded with alpha and aspect; fake image payloads are rejected", async () => {
  const image=await prepareTranquilArtwork(await artwork(),true);
  assert.equal(image.aspect,2);
  assert.match(image.data,/^data:image\/webp;base64,/);
  assert.equal((await sharp(Buffer.from(image.data.split(",")[1],"base64")).metadata()).hasAlpha,true);
  await assert.rejects(prepareTranquilArtwork("data:image/png;base64,aGVsbG8=",true));
  await assert.rejects(prepareTranquilArtwork("data:image/svg+xml;base64,PHN2Zy8+",true));
});

test("private scene API authenticates every read, image, edit and removal; saves survive reopening (Postgres)", {
  skip: !process.env.PURCHASE_TEST_DATABASE_URL,
}, async () => {
  // Disposable schema only: no production data and no migrations.
  const schema = "tranquil_" + randomUUID().replaceAll("-","");
  const url = process.env.PURCHASE_TEST_DATABASE_URL!;
  const setup = new pg.Pool({connectionString:url});
  await setup.query(`CREATE SCHEMA "${schema}"`);
  const pool=new pg.Pool({connectionString:url,options:`-c search_path=${schema}`});
  const app=express();
  app.use(express.json({limit:"50mb"}));
  const guard:RequestHandler=(req,res,next)=>{
    const admin=req.header("x-test-admin");
    if(!admin){res.status(401).end();return;}
    if(admin==="player"){res.status(403).end();return;}
    Object.assign(req,{user:{id:admin}});next();
  };
  registerTranquilRoutes(app,{db:drizzle(pool) as unknown as typeof db,isAdmin:guard});
  const server=app.listen(0,"127.0.0.1");
  try {
    await pool.query("CREATE TABLE game_settings (key varchar PRIMARY KEY, value text NOT NULL)");
    await pool.query("CREATE TABLE shop_items (id varchar PRIMARY KEY, name text NOT NULL, type text NOT NULL, fishing_type text, image_url text, facing_direction text, star_rarity int, fish_swim_zone text)");
    const fishId=randomUUID();
    await pool.query("INSERT INTO shop_items VALUES ($1,'Gold Fish','fishing','fish','/gold.png','right',2,'full')",[fishId]);
    await new Promise<void>(resolve=>server.listening?resolve():server.once("listening",resolve));
    const address=server.address();
    assert.ok(address && typeof address!=="string");
    const call=(path="",method="GET",body?:unknown,admin:string|null="owner")=>fetch(`http://127.0.0.1:${address.port}${TRANQUIL_ROOT}${path}`,{
      method,headers:{...(admin?{"x-test-admin":admin}:{}),...(body?{"content-type":"application/json"}:{})},body:body?JSON.stringify(body):undefined,
    });
    assert.equal((await call("","GET",undefined,null)).status,401);
    assert.equal((await call("","POST",{name:"Scene",imageData:await artwork()},"player")).status,403);
    const created=await call("","POST",{name:"My scene",imageData:await artwork()});
    assert.equal(created.status,201);
    const initial=await created.json(),path="/"+initial.id;
    assert.equal(created.headers.get("cache-control"),"private, no-store");
    assert.deepEqual(await (await call("","GET",undefined,"other")).json(),[]);
    for(const [method,suffix,body] of [["GET","",undefined],["GET","/artwork/background",undefined],["PUT","/layout",{revision:0,items:[],darkness:0}],["PUT","/swim-areas",{revision:0,areas:[]}],["DELETE","",undefined]] as const){
      assert.equal((await call(path+suffix,method,body,"player")).status,403);
      assert.equal((await call(path+suffix,method,body,"other")).status,404);
    }
    const bg=await call(path+"/artwork/background");
    assert.equal(bg.status,200);
    assert.equal(bg.headers.get("content-type"),"image/webp");
    assert.equal(bg.headers.get("cache-control"),"private, no-store");
    assert.equal((await call(path+"/layout","PUT",{revision:0,items:[decor],darkness:0})).status,400);
    const first=await call(path+"/layout","PUT",{revision:0,items:[effect],darkness:70});
    assert.equal(first.status,200);
    assert.equal((await call(path+"/layout","PUT",{revision:0,items:[],darkness:0})).status,409);
    const added=await call(path+"/decor","POST",{revision:1,name:"Plant",imageData:await artwork(),xPct:.2,yPct:.3});
    assert.equal(added.status,201);
    const addedScene=await added.json(),decorId=addedScene.items[1].id;
    assert.equal((await call(path+"/artwork/"+decorId)).status,200);
    const swimAreas=[{...area,fish:[{id:randomUUID(),fishId,x:.5,y:.5}]}];
    const fishSaved=await call(path+"/swim-areas","PUT",{revision:2,areas:swimAreas});
    assert.equal(fishSaved.status,200);
    const reopened=await (await call(path)).json();
    assert.equal(reopened.darkness,70);
    assert.equal(reopened.items.length,2);
    assert.deepEqual(reopened.swimAreas,swimAreas);
    assert.equal(reopened.swimFish[0].id,fishId);
    assert.equal((await call(path+"/layout","PUT",{revision:3,items:[effect],darkness:70})).status,200);
    assert.equal((await call(path+"/artwork/"+decorId)).status,404);
    assert.equal((await call(path,"DELETE")).status,204);
    assert.equal((await call(path+"/artwork/background")).status,404);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM game_settings")).rows[0].n,0);
  } finally {
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
    await pool.end();await setup.query(`DROP SCHEMA "${schema}" CASCADE`);await setup.end();
  }
});
