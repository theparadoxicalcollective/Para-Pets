import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { COSTUME_SLOT_COUNT } from "../shared/costumeFeature";
import { randomUUID } from "node:crypto";
import { costumeButtonsValid, DEFAULT_COSTUME_SHOP, DEFAULT_COSTUME_BAR, COSTUME_BAR_COLORS, COSTUME_BAR_SLOT_RECTS, COSTUME_BAR_ARTWORK_SIZE, DEFAULT_COSTUME_BAR_POSITION, moveCostumeBar, parseCostumeBar, installCostumeButton, isSelectPetButton, parseCostumeShop, SELECT_PET_BUTTON } from "../shared/worlds/worldCostumeShop";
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
  registerWorldRoomButtonRoutes(app as any,{db:db as any,isAdmin:admin as any});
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
  assert.equal((await invoke({...saved,costumeShop:null})).code,200);
  assert.equal(saved.costumeShop,undefined);
  assert.equal(costumeButtonsValid(saved.buttons,false),true);
  assert.deepEqual(installCostumeButton(saved.buttons),[extra,moved],"reenabling preserves authored oval geometry");
});
