import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { COSTUME_SLOT_COUNT } from "../shared/costumeFeature";
import { randomUUID } from "node:crypto";
import { costumeButtonsValid, DEFAULT_COSTUME_SHOP, DEFAULT_COSTUME_BAR, COSTUME_BAR_COLORS, COSTUME_BAR_SLOT_RECTS, COSTUME_BAR_ARTWORK_SIZE, DEFAULT_COSTUME_BAR_POSITION, DEFAULT_COSTUME_BED_POSITION, parseCostumeBed, moveCostumeBar, parseCostumeBar, installCostumeButton, isSelectPetButton, parseCostumeShop, SELECT_PET_BUTTON } from "../shared/worlds/worldCostumeShop";
import { positionRoomButton, resizeRoomButton, ROOM_BUTTON_LIMIT, type RoomButtonScene } from "../shared/worlds/worldRoomButtons";
import { registerWorldRoomButtonRoutes } from "../server/routes/worldRoomButtons.routes";
import { gameSettings, shopItems, worldBanks, worldScenePlacements } from "../shared/schema";
import { BANK_BUTTONS } from "../shared/worlds/worldBanks";

test("costume shop adopts authored Select Pet geometry and preserves unrelated room buttons", () => {
  const existing = {...SELECT_PET_BUTTON,id:randomUUID(),label:"select pet",x:.2,y:.4,width:.23,height:.13};
  const extra = {...existing,id:randomUUID(),label:"Welcome"};
  const buttons = installCostumeButton([existing,extra])!;
  assert.deepEqual(buttons,[extra,{...existing,id:SELECT_PET_BUTTON.id,label:"Select Pet"}]);
  assert.deepEqual(installCostumeButton(buttons),buttons);
  assert.equal(costumeButtonsValid(buttons,true),true);
  assert.equal(costumeButtonsValid(buttons,false),false);
  assert.equal(costumeButtonsValid([{...SELECT_PET_BUTTON,label:"Renamed"}],true),false);
  assert.equal(isSelectPetButton(existing.id),false);
  const moved = positionRoomButton(buttons[1],.65,.75);
  const resized = resizeRoomButton(moved,.9,.9);
  assert.equal(costumeButtonsValid([resized],true),true);
  assert.ok(resized.x + resized.width <= 1 && resized.y + resized.height <= 1);
  const full=Array.from({length:ROOM_BUTTON_LIMIT},()=>({...extra,id:randomUUID()}));
  assert.equal(installCostumeButton(full),null);
});

test("shop owner uses existing banker position validation and a catalog identity", () => {
  assert.deepEqual(parseCostumeShop(DEFAULT_COSTUME_SHOP),DEFAULT_COSTUME_SHOP);
  const id=randomUUID(), ownerPosition={xPct:.2,yPct:.45,size:220,flipped:true};
  assert.deepEqual(parseCostumeShop({ownerNpcId:id,ownerPosition}),{ownerNpcId:id,ownerPosition,bar:DEFAULT_COSTUME_BAR});
  for(const bad of [{ownerNpcId:"invalid"},{ownerPosition:{...ownerPosition,size:900}},{ownerPosition:{...ownerPosition,xPct:-1}},{ownerPosition:{...ownerPosition,flipped:"true"}}])
    assert.equal(parseCostumeShop({...DEFAULT_COSTUME_SHOP,...bad}),null);
});

test("costume bar defaults older rooms, accepts the four supplied colors, and bounds size", () => {
  assert.deepEqual(parseCostumeBar(undefined), DEFAULT_COSTUME_BAR);
  for (const color of COSTUME_BAR_COLORS) {
    for (const size of [60,85,100]) assert.deepEqual(parseCostumeBar({color,size}), {color,size});
  }
  for (const invalid of [null, {}, {color:"pink",size:90}, {color:"blue",size:59}, {color:"red",size:101}, {color:"green",size:"95"}, {color:"purple",size:NaN}]) {
    assert.equal(parseCostumeBar(invalid),null);
    assert.equal(parseCostumeShop({...DEFAULT_COSTUME_SHOP,bar:invalid}),null);
  }
});

test("bed artwork is optional in legacy rooms and only accepts stored media plus bounded placement", () => {
  const bed={imageUrl:"/api/media/"+randomUUID(),position:DEFAULT_COSTUME_BED_POSITION};
  assert.deepEqual(parseCostumeBed(bed),bed);
  assert.deepEqual(parseCostumeShop({...DEFAULT_COSTUME_SHOP,bed}),{...DEFAULT_COSTUME_SHOP,bed});
  assert.equal(parseCostumeShop(DEFAULT_COSTUME_SHOP)?.bed,undefined);
  for(const invalid of [null,{}, {...bed,imageUrl:"https://example.com/bed.png"}, {...bed,imageUrl:"data:image/png;base64,AAAA"}, {...bed,imageUrl:bed.imageUrl+"/world-v1/256"}, {...bed,position:{...bed.position,size:501}}, {...bed,position:{...bed.position,xPct:1.1}}]) {
    assert.equal(parseCostumeBed(invalid),null);
    assert.equal(parseCostumeShop({...DEFAULT_COSTUME_SHOP,bed:invalid}),null);
  }
});

test("bar drag anchors stay inside available viewport space and preserve older room defaults", () => {
  assert.deepEqual(DEFAULT_COSTUME_BAR_POSITION,{xPct:.5,yPct:1});
  const p=moveCostumeBar(DEFAULT_COSTUME_BAR_POSITION,0,-100,30,400);
  assert.deepEqual(p,{xPct:.5,yPct:.75});
  assert.deepEqual(moveCostumeBar(p,300,-2000,30,400),{xPct:1,yPct:0});
  assert.deepEqual(moveCostumeBar(p,100,100,0,0),p);
  const config={...DEFAULT_COSTUME_BAR,position:p};
  assert.deepEqual(parseCostumeBar(config),config);
  for(const position of [null,{}, {xPct:-.01,yPct:0}, {xPct:.5,yPct:1.01}, {xPct:.2,yPct:NaN}, {xPct:"0.2",yPct:1}]) {
    assert.equal(parseCostumeBar({...DEFAULT_COSTUME_BAR,position}),null);
  }
});

test("all five costume bar hit areas stay inside the measured artwork dividers for every color", async () => {
  assert.equal(COSTUME_BAR_SLOT_RECTS.length,COSTUME_SLOT_COUNT);
  for(const color of COSTUME_BAR_COLORS) {
    const path = `attached_assets/uploads/${color[0].toUpperCase()}${color.slice(1)}CostumeBar.png`;
    const {data,info} = await sharp(path).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    assert.equal(info.width,COSTUME_BAR_ARTWORK_SIZE.width);
    assert.equal(info.height,COSTUME_BAR_ARTWORK_SIZE.height);
    const pixel = (x:number,y:number) => data.subarray((y*info.width+x)*4,(y*info.width+x)*4+4);
    const gold = (x:number,y:number) => { const [r,g,b,a] = pixel(x,y); return a>230 && r>125 && g>75 && r>g && g>b*1.45; };
    for (const [i,rect] of COSTUME_BAR_SLOT_RECTS.entries()) {
      // At least one gold pixel just outside each straight vertical/horizontal edge.
      const scan = (x:number,y:number,dx:number,dy:number) => Array.from({length:20},(_,offset)=>gold(x+offset*dx,y+offset*dy)).some(Boolean);
      assert.ok(scan(rect.x-1,190,-1,0),color+" left divider "+i);
      assert.ok(scan(rect.x+rect.width,190,1,0),color+" right divider "+i);
      assert.ok(scan(rect.x+Math.floor(rect.width/2),rect.y-1,0,-1),color+" top border "+i);
      assert.ok(scan(rect.x+Math.floor(rect.width/2),rect.y+rect.height,0,1),color+" bottom border "+i);
      if (i) assert.ok(COSTUME_BAR_SLOT_RECTS[i-1].x + COSTUME_BAR_SLOT_RECTS[i-1].width < rect.x);
    }
  }
});

test("room settings route installs, moves, and protects Select Pet with optimistic locking", async () => {
  const buildingId=randomUUID(), ownerId=randomUUID(), extra={...SELECT_PET_BUTTON,id:randomUUID(),label:"Welcome"};
  let saved:RoomButtonScene={revision:0,buttons:[extra]};
  let building={id:buildingId,isShop:false,legacyLocationId:null as string|null};
  let bank=false, ownerExists=true;
  const routes=new Map<string,Function[]>();
  const admin=()=>{};
  const app={get:(path:string,...handlers:Function[])=>routes.set("GET "+path,handlers),put:(path:string,...handlers:Function[])=>routes.set("PUT "+path,handlers)};
  const db={
    select(){return {from(table:unknown){return {where(){
      const result=table===worldScenePlacements?[building]:table===gameSettings?[{value:JSON.stringify(saved)}]:
        table===worldBanks?(bank?[{id:"bank"}]:[]):table===shopItems&&ownerExists?[{id:ownerId,name:"Owner",imageUrl:"/npc.png"}]:[];
      return Object.assign(Promise.resolve(result),{for:async()=>result});
    }}}}},
    insert(){return {values({value}:{value:string}){return {onConflictDoUpdate:async()=>{saved=JSON.parse(value);}};}};},
    transaction(fn:(tx:unknown)=>Promise<unknown>){return fn(db);},
  };
  const uploadedUrl="/api/media/"+randomUUID();
  let uploads=0;
  registerWorldRoomButtonRoutes(app as any,{db:db as any,isAdmin:admin as any,processWorldImage:async(data,size)=>{
    assert.ok(data.startsWith("data:image/png;base64,")); assert.equal(size,2000); uploads++; return uploadedUrl;
  }});
  const put=routes.get("PUT /api/admin/world-editor/:worldId/buildings/:buildingId/buttons")!;
  assert.equal(put[0],admin);
  const invoke=async(body:unknown)=>{
    const reply={code:200,body:undefined as any,setHeader(){},status(code:number){this.code=code;return this;},sendStatus(code:number){this.code=code;return this;},json(value:unknown){this.body=value;return this;}};
    await put[1]({body,params:{worldId:"swamp",buildingId}},reply);
    return reply;
  };
  building.isShop=true;
  assert.equal((await invoke({...saved,costumeShop:DEFAULT_COSTUME_SHOP})).code,409);
  building.isShop=false; bank=true;
  assert.equal((await invoke({...saved,costumeShop:DEFAULT_COSTUME_SHOP})).code,409);
  bank=false; building.legacyLocationId=randomUUID();
  assert.equal((await invoke({...saved,costumeShop:DEFAULT_COSTUME_SHOP})).code,409);
  building.legacyLocationId=null;
  assert.equal((await invoke({...saved,costumeShop:DEFAULT_COSTUME_SHOP})).code,200);
  assert.equal(saved.revision,1);
  assert.deepEqual(saved.buttons,[extra,SELECT_PET_BUTTON]);
  const moved=positionRoomButton(SELECT_PET_BUTTON,.1,.2);
  assert.equal((await invoke({revision:0,buttons:[extra,moved]})).code,409);
  assert.equal((await invoke({revision:1,buttons:[extra]})).code,400);
  assert.equal((await invoke({revision:1,buttons:[extra,{...moved,label:"Changed"}]})).code,400);
  assert.equal((await invoke({revision:1,buttons:[extra,...BANK_BUTTONS,moved]})).code,400);
  assert.equal((await invoke({revision:1,buttons:[extra,moved]})).code,200);
  assert.equal(saved.costumeShop?.ownerNpcId,null);
  const config={...DEFAULT_COSTUME_SHOP,ownerNpcId:ownerId,ownerPosition:{xPct:.8,yPct:.5,size:250,flipped:true},bar:{color:"purple" as const,size:80,position:{xPct:.4,yPct:.8}}};
  ownerExists=false;
  assert.equal((await invoke({...saved,costumeShop:config})).code,400);
  ownerExists=true;
  assert.equal((await invoke({...saved,costumeShop:config})).code,200);
  assert.deepEqual(saved.costumeShop,config);
  assert.equal((await invoke({...saved,costumeShop:{...config,bar:{color:"blue",size:101}}})).code,400);
  assert.deepEqual(saved.costumeShop,config);
  assert.equal((await invoke({revision:saved.revision,buttons:[extra,moved]})).code,200);
  assert.deepEqual(saved.costumeShop,config,"moving Select Pet keeps bar and NPC settings");
  assert.deepEqual(saved.buttons,[extra,moved]);
  const barMoved={...config,bar:{...config.bar,position:{xPct:.6,yPct:.64}}};
  assert.equal((await invoke({...saved,costumeShop:barMoved})).code,200);
  assert.deepEqual(saved.costumeShop,barMoved);
  assert.deepEqual(saved.buttons,[extra,moved]);
  const bed={imageUrl:uploadedUrl,position:DEFAULT_COSTUME_BED_POSITION};
  assert.equal((await invoke({...saved,costumeShop:{...barMoved,bed}})).code,400,"unuploaded URL rejected");
  const imageData="data:image/png;base64,"+(await sharp({create:{width:2,height:2,channels:4,background:"transparent"}}).png().toBuffer()).toString("base64");
  const upload={...saved,bedImageData:imageData,bedPosition:DEFAULT_COSTUME_BED_POSITION};
  assert.equal((await invoke({...upload,bedImageData:"invalid"})).code,400);
  assert.equal((await invoke({...upload,revision:saved.revision-1})).code,409);
  assert.equal(uploads,0);
  assert.equal((await invoke(upload)).code,200);
  assert.equal(uploads,1);
  assert.deepEqual(saved.costumeShop,{...barMoved,bed});
  const movedBed={...bed,position:{...bed.position,xPct:.35,size:190}};
  assert.equal((await invoke({...saved,costumeShop:{...barMoved,bed:movedBed}})).code,200);
  assert.deepEqual(saved.costumeShop,{...barMoved,bed:movedBed});
  assert.equal((await invoke({revision:saved.revision,buttons:[extra,moved]})).code,200);
  assert.deepEqual(saved.costumeShop,{...barMoved,bed:movedBed},"moving Select Pet preserves uploaded bed and placement");
  assert.equal(uploads,1,"moving and resizing never upload the image again");
  assert.equal((await invoke({...saved,costumeShop:null})).code,200);
  assert.equal(saved.costumeShop,undefined);
  assert.equal(costumeButtonsValid(saved.buttons,false),true);
  assert.deepEqual(installCostumeButton(saved.buttons),[extra,moved],"reenabling preserves authored oval geometry");
  const hatcheryNpc={npcId:ownerId,position:config.ownerPosition};
  const update=(fields:object)=>invoke({revision:saved.revision,buttons:saved.buttons,...fields});
  assert.equal((await update({hatcheryNpc})).code,400,"cannot assign hatchery NPC outside a hatchery");
  assert.equal((await update({roomPurpose:"hatchery"})).code,200);
  ownerExists=false;
  assert.equal((await update({hatcheryNpc})).code,400,"only an active catalog NPC can be assigned");
  ownerExists=true;
  assert.equal((await update({hatcheryNpc})).code,200);
  assert.deepEqual(saved.hatcheryNpc,hatcheryNpc);
  assert.equal((await update({hatcheryNpc:null,revision:saved.revision-1})).code,409);
  assert.deepEqual(saved.hatcheryNpc,hatcheryNpc,"stale writes cannot remove the NPC");
  const spot={id:"a9170000-"+randomUUID().slice(9),label:"Hatching Spot",x:.4,y:.4,width:.1,height:.1};
  assert.equal((await update({buttons:[...saved.buttons,spot]})).code,200);
  assert.deepEqual(saved.hatcheryNpc,hatcheryNpc,"hatching spot edits preserve NPC");
  assert.equal((await update({hatcheryNpc:null})).code,200);
  assert.equal(saved.hatcheryNpc,undefined);
  assert.ok(saved.buttons.some(b=>b.id===spot.id),"removing NPC preserves spots");
  assert.equal((await update({hatcheryNpc})).code,200);
  assert.equal((await update({roomPurpose:"attraction"})).code,200);
  assert.equal(saved.hatcheryNpc,undefined,"changing building type clears its NPC");
  assert.ok(!saved.buttons.some(b=>b.id===spot.id));

});
