import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import express, { type RequestHandler } from "express";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import sharp from "sharp";
import type { db } from "../server/db";
import { registerAnimatedPlantRoutes, registerAnimatedInsectRoutes, registerAnimatedBirdRoutes } from "../server/routes/animatedPlants.routes";
import { ANIMATED_PLANT_ROOT, initialPlantPlacement, parsePlantLayers, parsePlantPlacement, ANIMATED_PLANT_LAYER_LIMIT } from "../shared/animatedPlants";
import { ANIMATED_BIRD_ROOT, BIRD_FRONT_PARTS, BIRD_SIDE_PARTS, initialBirdAttachment, ANIMATED_INSECT_ROOT, INSECT_PARTS, GROUND_INSECT_FRONT_PARTS, GROUND_INSECT_SIDE_PARTS, FLYING_INSECT_FRONT_PARTS, FLYING_INSECT_SIDE_PARTS, parseInsectPlacement, parseSceneryLayers, initialInsectAttachment } from "../shared/animatedInsects";
import { registerSceneRoamRoutes } from "../server/routes/sceneRoam.routes";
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
  await assert.rejects(prepareTranquilArtwork("data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",false,true));
});

test("plant layers preserve back-to-front order, reject duplicate/invented geometry, and keep source aspect",()=>{
  const back={id:randomUUID(),...initialPlantPlacement(2,1)},front={id:randomUUID(),...initialPlantPlacement(2,2)};
  assert.deepEqual(back,{id:back.id,x:.5,y:.5,width:.5,height:1});
  assert.deepEqual(parsePlantLayers([back,front]),[back,front]);
  assert.deepEqual(parsePlantLayers([front,back]),[front,back]);
  assert.equal(parsePlantLayers([back,back]),null);
  assert.equal(parsePlantPlacement({...back,width:NaN}),null);
  assert.equal(parsePlantPlacement({...back,x:-1}),null);
  assert.equal(parsePlantLayers(Array.from({length:ANIMATED_PLANT_LAYER_LIMIT+1},()=>({...back,id:randomUUID()}))),null);
});

test("insect parts are unique, ordered, bounded and have validated editable joint pivots",()=>{
  const placement=initialPlantPlacement(1,1);
  const parts=INSECT_PARTS.map(part=>({id:randomUUID(),...placement,...initialInsectAttachment(part,placement)}));
  assert.equal(parts.length,6);
  assert.deepEqual(parseSceneryLayers("insect",parts),parts);
  assert.deepEqual(parseSceneryLayers("insect",parts.slice().reverse()),parts.slice().reverse());
  assert.equal(parseSceneryLayers("insect",[parts[0],{...parts[0],id:randomUUID()}]),null);
  assert.equal(parseSceneryLayers("insect",[parts[0],{...parts[1],id:parts[0].id}]),null);
  assert.equal(parseInsectPlacement({...parts[0],part:"other"}),null);
  assert.equal(parseInsectPlacement({...parts[0],pivotX:1.1}),null);
  assert.equal(parseInsectPlacement({...parts[0],pivotY:NaN}),null);
  assert.equal(parseInsectPlacement(placement),null);
  assert.equal(initialInsectAttachment("leftWing",{...placement,width:.5}).pivotX,1);
  assert.equal(initialInsectAttachment("rightWing",{...placement,width:.5}).pivotX,0);
  assert.deepEqual(parseSceneryLayers("plant",[{id:parts[0].id,...placement}]),[{id:parts[0].id,...placement}]);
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
  registerAnimatedPlantRoutes(app,{db:drizzle(pool) as unknown as typeof db,isAdmin:guard});
  registerAnimatedInsectRoutes(app,{db:drizzle(pool) as unknown as typeof db,isAdmin:guard});
  registerAnimatedBirdRoutes(app,{db:drizzle(pool) as unknown as typeof db,isAdmin:guard});
  registerSceneRoamRoutes(app,{db:drizzle(pool) as unknown as typeof db,isAdmin:guard,isAuthenticated:guard});
  const server=app.listen(0,"127.0.0.1");
  try {
    await pool.query("CREATE TABLE game_settings (key varchar PRIMARY KEY, value text NOT NULL)");
    await pool.query("CREATE TABLE shop_items (id varchar PRIMARY KEY, name text NOT NULL, type text NOT NULL, fishing_type text, image_url text, facing_direction text, star_rarity int, fish_swim_zone text, is_sea_animal boolean DEFAULT false)");
    const fishId=randomUUID();
    await pool.query("CREATE TABLE fish_template_parts (id varchar PRIMARY KEY, fish_item_id varchar NOT NULL)");
    await pool.query("INSERT INTO shop_items (id,name,type,fishing_type,image_url,facing_direction,star_rarity,fish_swim_zone) VALUES ($1,'Gold Fish','fishing','fish','/gold.png','right',2,'full')",[fishId]);
    await pool.query("INSERT INTO fish_template_parts VALUES ($1,$2)",[randomUUID(),fishId]);
    await new Promise<void>(resolve=>server.listening?resolve():server.once("listening",resolve));
    const address=server.address();
    assert.ok(address && typeof address!=="string");
    const call=(path="",method="GET",body?:unknown,admin:string|null="owner",root=TRANQUIL_ROOT)=>fetch(`http://127.0.0.1:${address.port}${root}${path}`,{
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
    const swimAreas=[{...area,fish:[{id:randomUUID(),fishId,x:.5,y:.5,sizePercent:150}]}];
    const fishSaved=await call(path+"/swim-areas","PUT",{revision:2,areas:swimAreas});
    assert.equal(fishSaved.status,200);
    const reopened=await (await call(path)).json();
    assert.equal(reopened.darkness,70);
    assert.equal(reopened.items.length,2);
    assert.deepEqual(reopened.swimAreas,swimAreas);
    assert.equal(reopened.swimFish[0].id,fishId);
    assert.equal(reopened.swimFish[0].hasParts,true);
    assert.equal((await call(path+"/background","PUT",{revision:2,imageData:await artwork()})).status,409);
    assert.equal((await call(path+"/background","PUT",{revision:3,imageData:"bad"})).status,400);
    assert.equal((await call(path+"/background","PUT",{revision:3,imageData:await artwork()},"other")).status,404);
    assert.equal((await call(path+"/background","PUT",{revision:3,imageData:await artwork()},"player")).status,403);
    assert.deepEqual((await (await call(path)).json()).swimAreas,swimAreas);
    const reset=await call(path+"/background","PUT",{revision:3,imageData:await artwork()});
    assert.equal(reset.status,200);
    const cleared=await reset.json();
    assert.deepEqual([cleared.items,cleared.swimAreas,cleared.swimFish,cleared.miniPets,cleared.darkness],[[],[],[],[],0]);
    assert.equal((await call(path+"/artwork/"+decorId)).status,404);
    assert.equal((await call(path+"/artwork/background")).status,200);
    assert.equal((await call(path,"DELETE")).status,204);
    assert.equal((await call(path+"/artwork/background")).status,404);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM game_settings")).rows[0].n,0);
    const plants=(path="",method="GET",body?:unknown,admin:string|null="owner")=>call(path,method,body,admin,ANIMATED_PLANT_ROOT);
    assert.equal((await plants("","GET",undefined,"player")).status,403);
    assert.equal((await plants("","GET",undefined,null)).status,401);
    const plant=await plants("","POST",{name:"Willow",imageData:await artwork()});assert.equal(plant.status,201);
    const p=await plant.json(),plantPath="/"+p.id;
    const placement=initialPlantPlacement(2,2);
    assert.equal((await plants(plantPath+"/artwork/still","GET",undefined,"player")).status,403);
    assert.equal((await plants(plantPath+"/layers","POST",{revision:0,placement,imageData:await artwork()},"player")).status,403);
    const l1=await plants(plantPath+"/layers","POST",{revision:0,placement,imageData:await artwork()});assert.equal(l1.status,201);
    const firstPlant=await l1.json(),back=firstPlant.layers[0];
    const l2=await plants(plantPath+"/layers","POST",{revision:1,placement,imageData:await artwork()});assert.equal(l2.status,201);
    const secondPlant=await l2.json(),front=secondPlant.layers[1];
    assert.deepEqual(secondPlant.layers,[back,front]);
    assert.equal((await plants(plantPath+"/layers","PUT",{revision:2,layers:[{...front,id:randomUUID()}]})).status,400);
    assert.equal((await plants(plantPath+"/layers","PUT",{revision:1,layers:[front,back]})).status,409);
    assert.equal((await plants(plantPath+"/layers","PUT",{revision:2,layers:[front,back]})).status,200);
    assert.deepEqual((await (await plants(plantPath)).json()).layers,[front,back]);
    const art=await plants(plantPath+"/artwork/"+front.id);
    assert.equal(art.status,200);assert.equal(art.headers.get("cache-control"),"private, no-store");
    assert.equal((await plants(plantPath+"/layers","PUT",{revision:3,layers:[back]})).status,200);
    assert.equal((await plants(plantPath+"/artwork/"+front.id)).status,404);
    const insects=(path="",method="GET",body?:unknown,admin:string|null="owner")=>call(path,method,body,admin,ANIMATED_INSECT_ROOT);
    assert.equal((await insects("","GET",undefined,null)).status,401);
    assert.equal((await insects("","POST",{name:"Moth",imageData:await artwork()},"player")).status,403);
    assert.deepEqual(await (await insects()).json(),[]);
    assert.equal((await insects(plantPath)).status,404);
    const createdInsect=await insects("","POST",{name:"Moth",imageData:await artwork()});
    assert.equal(createdInsect.status,201);
    let insect=await createdInsect.json();
    const insectPath="/"+insect.id;
    const imageData=await artwork();
    const firstPart={...placement,...initialInsectAttachment("leftWing",placement)};
    for(const [method,suffix,body] of [
      ["GET","",undefined],["GET","/artwork/still",undefined],
      ["POST","/layers",{revision:0,placement:firstPart,imageData}],
      ["PUT","/layers",{revision:0,layers:[]}],["DELETE","",undefined],
    ] as const)assert.equal((await insects(insectPath+suffix,method,body,"player")).status,403);
    assert.equal((await plants(insectPath)).status,404);
    for(const part of INSECT_PARTS){
      const partPlacement={...placement,...initialInsectAttachment(part,placement)};
      const added=await insects(insectPath+"/layers","POST",{revision:insect.revision,placement:partPlacement,imageData});
      assert.equal(added.status,201);insect=await added.json();
      assert.equal((await insects(insectPath+"/layers","POST",{revision:insect.revision,placement:partPlacement,imageData})).status,409);
    }
    assert.deepEqual(insect.layers.map((layer:{part:string})=>layer.part),INSECT_PARTS);
    const adjusted=insect.layers.slice().reverse();
    adjusted[0]={...adjusted[0],pivotX:.42,pivotY:.83};
    assert.equal((await insects(insectPath+"/layers","PUT",{revision:0,layers:adjusted})).status,409);
    const moved=await insects(insectPath+"/layers","PUT",{revision:insect.revision,layers:adjusted});
    assert.equal(moved.status,200);insect=await moved.json();
    assert.deepEqual((await (await insects(insectPath)).json()).layers,adjusted);
    const roleSwap=adjusted.map((layer:{part:string},i:number)=>i===0?{...layer,part:adjusted[1].part}:i===1?{...layer,part:adjusted[0].part}:layer);
    assert.equal((await insects(insectPath+"/layers","PUT",{revision:insect.revision,layers:roleSwap})).status,400);
    assert.equal((await insects(insectPath+"/artwork/"+adjusted[0].id)).headers.get("content-type"),"image/webp");
    assert.equal((await insects(insectPath+"/layers","PUT",{revision:insect.revision,layers:adjusted.slice(1)})).status,200);
    assert.equal((await insects(insectPath+"/artwork/"+adjusted[0].id)).status,404);
    assert.equal((await insects(insectPath,"DELETE")).status,204);
    assert.equal((await insects("","POST",{name:"Invalid",variant:"hovering",imageData})).status,400);
    const groundResponse=await insects("","POST",{name:"Ground Beetle",variant:"ground",imageData});
    assert.equal(groundResponse.status,201);
    let ground=await groundResponse.json();
    assert.equal(ground.variant,"ground");
    assert.equal((await insects("/"+ground.id+"/layers","POST",{revision:0,placement:{...placement,...initialInsectAttachment("leftWing",placement)},imageData})).status,400);
    for(const view of ["front","side"] as const){
      for(const part of view==="front"?GROUND_INSECT_FRONT_PARTS:GROUND_INSECT_SIDE_PARTS){
        const layer={...placement,...initialInsectAttachment(part,placement,view)};
        const added=await insects("/"+ground.id+"/layers","POST",{revision:ground.revision,placement:layer,imageData});
        assert.equal(added.status,201);ground=await added.json();
        assert.equal((await insects("/"+ground.id+"/layers","POST",{revision:ground.revision,placement:layer,imageData})).status,409);
      }
    }
    assert.equal(ground.layers.length,GROUND_INSECT_FRONT_PARTS.length+GROUND_INSECT_SIDE_PARTS.length);
    assert.equal((await insects("/"+ground.id+"/layers","PUT",{revision:ground.revision,layers:ground.layers.map((l:{id:string;view?:string})=>l.id===ground.layers[0].id?{...l,view:"side"}:l)})).status,400);
    assert.equal((await insects("/"+ground.id+"/layers","PUT",{revision:ground.revision,layers:ground.layers.slice().reverse()})).status,200);
    assert.equal((await insects("/"+ground.id,"DELETE")).status,204);
    const flyerResponse=await insects("","POST",{name:"Flying Moth",variant:"flying",imageData});
    assert.equal(flyerResponse.status,201);
    let flyer=await flyerResponse.json();
    for(const view of ["front","side"] as const){
      for(const part of view==="front"?FLYING_INSECT_FRONT_PARTS:FLYING_INSECT_SIDE_PARTS){
        const layer={...placement,...initialInsectAttachment(part,placement,view)};
        const added=await insects("/"+flyer.id+"/layers","POST",{revision:flyer.revision,placement:layer,imageData});
        assert.equal(added.status,201);flyer=await added.json();
      }
    }
    assert.equal(flyer.layers.length,FLYING_INSECT_FRONT_PARTS.length+FLYING_INSECT_SIDE_PARTS.length);
    assert.equal((await insects("/"+flyer.id+"/layers","POST",{revision:flyer.revision,placement:{...placement,...initialInsectAttachment("backWing",placement,"side")},imageData})).status,409);
    assert.equal((await insects("/"+flyer.id,"DELETE")).status,204);
    assert.equal((await plants(plantPath)).status,200);
    assert.equal((await plants(plantPath,"DELETE")).status,204);
    const birds=(suffix="",method="GET",body?:unknown,admin:string|null="owner")=>call(suffix,method,body,admin,ANIMATED_BIRD_ROOT);
    assert.equal((await birds("","GET",undefined,null)).status,401);
    assert.equal((await birds("","POST",{name:"Heron",imageData:await artwork()},"player")).status,403);
    const createdBird=await birds("","POST",{name:"Heron",imageData:await artwork()});
    assert.equal(createdBird.status,201);
    let bird=await createdBird.json();
    assert.equal((await birds("/"+bird.id+"/layers","POST",{revision:bird.revision,placement:{...placement,...initialBirdAttachment("closedEyes",placement,"front")},imageData})).status,400);
    for(const part of BIRD_FRONT_PARTS){
      const partPlacement={...placement,...initialBirdAttachment(part,placement,"front")};
      const added=await birds("/"+bird.id+"/layers","POST",{revision:bird.revision,placement:partPlacement,imageData});
      assert.equal(added.status,201);bird=await added.json();
      assert.equal((await birds("/"+bird.id+"/layers","POST",{revision:bird.revision,placement:partPlacement,imageData})).status,409);
    }
    assert.deepEqual(bird.layers.map((l:{part:string})=>l.part),BIRD_FRONT_PARTS);
    for(const part of BIRD_SIDE_PARTS){
      const partPlacement={...placement,...initialBirdAttachment(part,placement,"side")};
      const added=await birds("/"+bird.id+"/layers","POST",{revision:bird.revision,placement:partPlacement,imageData});
      assert.equal(added.status,201);bird=await added.json();
      assert.equal((await birds("/"+bird.id+"/layers","POST",{revision:bird.revision,placement:partPlacement,imageData})).status,409);
    }
    assert.equal(bird.layers.length,BIRD_FRONT_PARTS.length+BIRD_SIDE_PARTS.length);
    const eyes=bird.layers.filter((l:{part:string})=>l.part==="openEyes");
    assert.deepEqual(eyes.map((l:{view:string})=>l.view),["front","side"]);
    assert.notEqual(eyes[0].id,eyes[1].id);
    assert.equal((await birds("/"+bird.id+"/layers","POST",{revision:bird.revision,placement:{...placement,...initialBirdAttachment("closedEyes",placement,"side")},imageData})).status,400);
    const original=bird.layers[0];
    assert.equal((await birds("/"+bird.id+"/layers","PUT",{revision:bird.revision,layers:bird.layers.map((l:{id:string;view:string})=>l.id===original.id?{...l,view:"side"}:l)})).status,400);
    const sample={id:randomUUID(),kind:"bird",assetId:bird.id,size:21,speed:1.2,perch:{x:.23,y:.8},perchOnly:true};
    const roamArea={id:randomUUID(),x:.1,y:.2,width:.7,height:.6,creatures:[sample]};
    const roaming=(scope:string,id:string,method="GET",body?:unknown,admin:string|null="owner",publicView=false)=>
      call("/"+scope+"/"+id,method,body,admin,publicView?"/api/scene-roam":"/api/admin/scene-roam");
    assert.equal((await roaming("world","elysian","PUT",{revision:0,areas:[roamArea]},null)).status,401);
    assert.equal((await roaming("world","elysian","PUT",{revision:0,areas:[roamArea]},"player")).status,403);
    assert.equal((await roaming("world","elysian","PUT",{revision:1,areas:[roamArea]})).status,409);
    assert.equal((await roaming("world","elysian","PUT",{revision:0,areas:[{...roamArea,width:1}]})).status,400);
    assert.equal((await roaming("world","elysian","PUT",{revision:0,areas:[{...roamArea,creatures:[{...sample,perch:{x:2,y:.5}}]}]})).status,400);
    const savedRoam=await roaming("world","elysian","PUT",{revision:0,areas:[roamArea]});
    assert.equal(savedRoam.status,200);
    assert.deepEqual((await savedRoam.json()).areas,[roamArea]);
    const fromPlayer=await roaming("world","elysian","GET",undefined,"owner",true);
    assert.equal(fromPlayer.status,200);
    const playerRoam=await fromPlayer.json();
    assert.equal(playerRoam.catalog["bird:"+bird.id].name,"Heron");
    assert.deepEqual(playerRoam.areas,[roamArea],"player view receives the exact same saved perch");
    const publicImage=await fetch("http://127.0.0.1:"+address.port+"/api/scene-roam/artwork/bird/"+bird.id+"/still",{
      headers:{"x-test-admin":"owner"}
    });
    assert.equal(publicImage.status,200);
    assert.equal(publicImage.headers.get("content-type"),"image/webp");
    assert.equal((await roaming("world","elysian","PUT",{revision:1,areas:[{...roamArea,creatures:[{...sample,assetId:randomUUID()}]}]})).status,400);
    assert.equal((await roaming("world","elysian","PUT",{revision:0,areas:[]})).status,409);
    assert.equal((await roaming("world","elysian","PUT",{revision:1,areas:[]})).status,200);
    assert.equal((await roaming("world","elysian")).status,200);
    const privateSceneResponse=await call("","POST",{name:"Bird sanctuary",imageData:await artwork()});
    assert.equal(privateSceneResponse.status,201);
    const privateScene=await privateSceneResponse.json();
    const privateDecorResponse=await call("/"+privateScene.id+"/decor","POST",{revision:0,name:"Hollow",imageData:await artwork(),xPct:.5,yPct:.5});
    assert.equal(privateDecorResponse.status,201);
    const privateDecor=await privateDecorResponse.json();
    const privateId=privateScene.id+"_"+privateDecor.items[0].id;
    assert.equal((await roaming("decor-tranquil",privateId,"PUT",{revision:0,areas:[roamArea]},"other")).status,404);
    assert.equal((await roaming("decor-tranquil",privateId,"PUT",{revision:0,areas:[roamArea]})).status,200);
    assert.equal((await roaming("decor-tranquil",privateId,"GET",undefined,"other")).status,404);
    assert.equal((await roaming("decor-tranquil",privateId,"GET",undefined,"owner",true)).status,404);
    assert.equal((await call("/"+privateScene.id+"/background","PUT",{revision:1,imageData:await artwork()})).status,200);
    assert.equal((await roaming("decor-tranquil",privateId)).status,404);
    assert.equal((await call("/"+privateScene.id,"DELETE")).status,204);
    assert.equal((await birds("/"+bird.id,"DELETE")).status,204);
    await pool.query("DELETE FROM game_settings WHERE key=$1",["scene-roam:world:elysian"]);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM game_settings")).rows[0].n,0);
  } finally {
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
    await pool.end();await setup.query(`DROP SCHEMA "${schema}" CASCADE`);await setup.end();
  }
});
