import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import sharp from "sharp";

const moduleId = "/__world-costume-bar-fixture.tsx";
const fixture = `
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClientProvider} from "@tanstack/react-query";
import {queryClient} from "@/lib/queryClient";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import WorldSceneEditorPage from "@/pages/WorldSceneEditorPage";
import {TooltipProvider} from "@/components/ui/tooltip";
import "@/index.css";
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><TooltipProvider>
  {location.pathname==="/admin-costume" ? <WorldSceneEditorPage worldId="swamp"/> : <WorldScenePlayerPage worldId="swamp" userId="qa"/>}
</TooltipProvider></QueryClientProvider>);
`;
const server = await createServer({ server: { host: "127.0.0.1", port: 4207, strictPort: true },
  plugins: [{ name: "world-costume-bar-fixture", resolveId: id => id === moduleId ? id : null, load: id => id === moduleId ? fixture : null,
    configureServer(server) { server.middlewares.use(async (req, res, next) => {
      if (!req.headers.accept?.includes("text/html")) return next();
      res.setHeader("Content-Type", "text/html");
      res.end(await server.transformIndexHtml(req.url, '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:absolute;inset:0"><div id="root" style="position:absolute;inset:0"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div></div><script type="module" src="' + moduleId + '"></script></body></html>'));
    }); } }] });
const image = (w,h,color) => "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`).toString("base64");
const art=image(200,200,"#b6a36c"), widePetArt=image(200,100,"#b6a36c"), room=image(700,1100,"#273c25"), crown=image(80,80,"#f1d57c"), wings=image(80,80,"#dc71b2");
// A short, padded fallback sprite must stand on the same point as the layered pet.
const paddedPet="data:image/svg+xml;base64,"+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect x="20" y="30" width="160" height="80" fill="#a2ce7c"/></svg>').toString("base64");
const bedPng=await sharp({create:{width:200,height:100,channels:4,background:"#af7959"}}).png().toBuffer();
const bedUrl="/api/media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const worldId="swamp", button={id:"c0000000-0000-4000-8000-000000000001",label:"Select Pet",x:.35,y:.42,width:.30,height:.12};
const building={id:"building",worldId,kind:"building",assetId:"art",npcId:null,effectType:null,effectColor:null,terrainKey:null,
  interiorDarkness:35,interiorNightDarkness:null,xPct:.5,yPct:.5,size:200,flipped:false,layer:0,decorEffects:[],
  isWaterSource:false,decorSurface:"barrier",isShop:false,isBank:false,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
const owner={id:"shop-owner",name:"Shop Owner",imageUrl:art,type:"npc",worldId:"__npc_catalog__"};
const decor={id:"room-decor",worldId,buildingId:building.id,kind:"decor",assetId:"decor-art",xPct:.24,yPct:.22,size:100,flipped:false,rotation:0};
const scene={worldId,groundLevel:1,groundTheme:"swamp",assets:[{id:"art",worldId,kind:"building",name:"Costume Shop",imageUrl:art,interiorImageUrl:room,nightInteriorImageUrl:null,tapImageUrl:null},{id:"decor-art",worldId,kind:"decor",name:"Decor",imageUrl:art}],
  placements:[building],interiorItems:[decor],linkedPages:[],npcs:[]};
const inventory=[
  {inventoryId:"pet-a",name:"Pet A",rarity:5,petLevel:20,petTemplateId:"pet-a-template",type:"pet",isHatched:true,hatchedImageUrl:art},
  {inventoryId:"pet-b",name:"Pet B",rarity:4,petLevel:5,type:"pet",isHatched:true,hatchedImageUrl:paddedPet},
  {inventoryId:"pet-c",name:"Pet C",rarity:5,petLevel:40,type:"pet",isHatched:true,hatchedImageUrl:art},
  {inventoryId:"egg",name:"Mystery Egg",rarity:5,type:"pet",isHatched:false,hatchedImageUrl:art},
  {inventoryId:"listed",name:"Listed Pet",rarity:5,type:"pet",isHatched:true,isListed:true,hatchedImageUrl:art},
  {inventoryId:"crown",shopItemId:"crown-shop",name:"Gold Crown",type:"costume",adornmentSlot:"head",imageUrl:crown,quantity:2,isListed:false},
  {inventoryId:"wings",shopItemId:"wings-shop",name:"Fairy Wings",type:"costume",adornmentSlot:"wings",imageUrl:wings,quantity:1,isListed:false},
];
inventory.push({inventoryId:"stat-charm",shopItemId:"stat-charm-shop",name:"Guard Charm",type:"accessory",imageUrl:crown,quantity:1,isListed:false,defBoost:3});
const fittedShopItemIds=["crown-shop","wings-shop"];
const costume=(slot,id,name,imageUrl,item)=>({slot,id,name,imageUrl,costumeInventoryId:item,copyIndex:0,adornmentEffect:"dont_move",placements:[{view:"front",anchorPart:"independent",depth:"front",dontMove:true,posX:350,posY:150,width:200,height:200,pivotX:50,pivotY:50}]});
const url="http://127.0.0.1:4207";
await server.listen();
let browser;
try {
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
  for(const [width,height,color] of [[320,568,"red"],[390,844,"purple"],[834,1194,"blue"]]) {
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce",timezoneId:"UTC"});
    const page=await context.newPage();
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
    page.setDefaultTimeout(20000);
    const errors=[],writes=[];
    page.on("pageerror",error=>errors.push(error.message));
    let saved={revision:1,buttons:[button],costumeShop:{ownerNpcId:owner.id,ownerPosition:{xPct:.7,yPct:.38,size:180,flipped:false},bar:{color:"green",size:95}}};
    // These values represent the same per-pet state originally bought/equipped in the Closet.
    const pets={
      "pet-a":{extraSlots:2,equipped:[costume(1,"a-crown","Gold Crown",crown,"crown"),costume(4,"a-wings","Fairy Wings",wings,"wings")],fittedShopItemIds},
      "pet-b":{extraSlots:0,equipped:[],fittedShopItemIds},
    };
    let coins=20000, barWrites=0, placedDecor={...decor};
    const miniWrites=[];
    const accessoryWrites=[];
    const accessories={"pet-a":{extraSlots:2,equipped:[{id:"legacy-stat",slot:0,accessoryInventoryId:"stat-charm",name:"Guard Charm",imageUrl:crown,defBoost:3}]},"pet-b":{extraSlots:0,equipped:[]}};
    const makeMini=(id,name,rarity)=>({inventoryId:id,shopItemId:id+"-shop",name,imageUrl:art,rarity,atkBoost:0,healthBoost:0,defBoost:0,animationStyle:"breath",parts:[],isListed:false});
    const minis=[makeMini("mini","Mini Companion",3),makeMini("mini-b","Woodland Friend",5),makeMini("mini-c","Fairy Friend",2),{...makeMini("mini-listed","Listed Companion",4),isListed:true}];
    const miniEquipped={"pet-a":minis[0],"pet-b":null};
    await page.route("**/api/**",async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/api/worlds/swamp/player-scene") return route.fulfill({json:{...scene,placements:[{...building,costumeShop:{button:saved.buttons[0],owner,ownerPosition:saved.costumeShop.ownerPosition,bar:saved.costumeShop.bar,bed:saved.costumeShop.bed}}]}});
      if(path==="/api/admin/world-editor/swamp/draft") return route.fulfill({json:{worldId,groundLevel:1,groundTheme:"swamp",hasSavedDraft:true,updatedAt:null}});
      if(path==="/api/admin/world-editor/swamp/scene") return route.fulfill({json:{...scene,interiorItems:[placedDecor]}});
      if(path==="/api/shop/__npc_catalog__") return route.fulfill({json:[owner]});
      if(path==="/api/admin/world-editor/swamp/interior-items/room-decor"&&req.method()==="PATCH"){
        placedDecor={...placedDecor,...req.postDataJSON()}; return route.fulfill({json:placedDecor});
      }
      if(path==="/api/admin/world-editor/swamp/buildings/building/bank") return route.fulfill({json:null});
      if(path==="/api/admin/world-editor/swamp/buildings/building/buttons") {
        if(req.method()==="PUT") {
          const body=req.postDataJSON();
          assert.equal(body.revision,saved.revision);
          assert.equal(body.buttons[0].id,button.id);
          assert.equal(body.costumeShop.ownerNpcId,owner.id);
          const {bedImageData,bedPosition,...next}=body;
          saved={...next,revision:saved.revision+1}; barWrites++;
          if(bedImageData) {
            assert.ok(bedImageData.startsWith("data:image/png;base64,"));
            saved.costumeShop.bed={imageUrl:bedUrl,position:bedPosition};
          }
        }
        return route.fulfill({json:saved});
      }
      if(path==="/api/auth/me") return route.fulfill({json:{id:"qa",username:"QA",coins,essence:1000}});
      if(path.includes("/api/player-character")||path.includes("/api/player-avatar")) return route.fulfill({json:{created:false,base:null,equipped:[],ownedClothing:[],unavailableEquipmentSlots:[]}});
      if(path==="/api/inventory") return route.fulfill({json:inventory});
      if(path==="/api/pet-template-parts/pet-a-template") return route.fulfill({json:{facing:"front",canFly:false,parts:[{id:"body",templateId:"pet-a-template",partType:"body",view:"front",imageUrl:widePetArt,posX:0,posY:200,width:1000,height:500,zIndex:30,pivotX:50,pivotY:50,rotation:0}]}});
      if(path.startsWith(bedUrl)) return route.fulfill({contentType:"image/png",body:bedPng});
      if(path==="/api/mini-pets/inventory") return route.fulfill({json:minis.map(m=>({...m,isEquipped:Object.values(miniEquipped).some(p=>p?.inventoryId===m.inventoryId)}))});
      const miniMatch=path.match(/^\/api\/pet\/(pet-[abc])\/mini-pet(?:\/(equip))?$/);
      if(miniMatch) {
        const [,id,action]=miniMatch;
        if(action || req.method()==="DELETE") {
          assert.equal(id,"pet-b","the bed equips only the selected pet");
          if(action) {
            const {miniPetInventoryId}=req.postDataJSON();
            assert.equal(miniPetInventoryId,miniWrites.length===0?"mini-b":"mini-c");
            miniEquipped[id]=minis.find(m=>m.inventoryId===miniPetInventoryId);
          } else miniEquipped[id]=null;
          miniWrites.push(action||"unequip");
        }
        return route.fulfill({json:{equipped:miniEquipped[id]??null}});
      }
      if(path==="/api/user/equipped-accessory-ids")return route.fulfill({json:Object.values(accessories).flatMap(a=>a.equipped.map(e=>e.accessoryInventoryId))});
      const stat=path.match(/^\/api\/pet\/(pet-[ab])\/(accessories|equip|unequip|unlock-accessory-slot)$/);
      if(stat){
        const [,id,action]=stat;
        if(action==="accessories")return route.fulfill({json:accessories[id]});
        accessoryWrites.push({id,action});
        if(action==="unequip"){assert.equal(req.postDataJSON().accessoryInventoryId,"stat-charm");accessories[id].equipped=[];}
        if(action==="equip"){assert.equal(req.postDataJSON().accessoryInventoryId,"stat-charm");accessories[id].equipped=[{id:"stat-new",slot:0,accessoryInventoryId:"stat-charm",name:"Guard Charm",imageUrl:crown,defBoost:3}];}
        return route.fulfill({json:{success:true}});
      }
      if(path==="/api/user/equipped-costume-counts") return route.fulfill({json:Object.values(pets).flatMap(p=>p.equipped).reduce((acc,c)=>(acc[c.costumeInventoryId]=(acc[c.costumeInventoryId]??0)+1,acc),{})});
      const match=path.match(/^\/api\/pet\/(pet-[ab])\/costumes(?:\/(equip|unequip|unlock))?$/);
      if(match) {
        const [,id,action]=match,pet=pets[id];
        if(!action) return route.fulfill({json:pet});
        writes.push({id,action,body:req.postDataJSON()});
        assert.equal(id,"pet-b","the selected pet, never the active or previous pet, is mutated");
        if(action==="equip") {
          assert.deepEqual(req.postDataJSON(),{costumeInventoryId:"crown",slot:1});
          pet.equipped=[costume(1,"b-crown","Gold Crown",crown,"crown")];
        } else if(action==="unequip") {
          assert.deepEqual(req.postDataJSON(),{equippedCostumeId:"b-crown"});
          pet.equipped=[];
        } else {
          coins-=pet.extraSlots===0?5000:10000; pet.extraSlots++;
          return route.fulfill({json:{extraSlots:pet.extraSlots,coins}});
        }
        return route.fulfill({json:pet});
      }
      return route.fulfill({json:[]});
    });
    await page.goto(url+"/admin-costume");
    await page.getByTestId("world-scene-placement-building").focus();
    await page.getByTestId("world-scene-placement-building").press("Enter");
    await page.getByRole("button",{name:"Enter Building",exact:true}).tap();
    await page.getByRole("button",{name:"Costume Bar",exact:true}).tap();
    const preview=page.getByRole("dialog",{name:"Costume Bar",exact:true}).getByTestId("world-costume-bar");
    assert.equal(await preview.getAttribute("data-color"),"green");
    const initialWidth=(await preview.boundingBox()).width;
    await page.getByRole("button",{name:new RegExp("^"+color+"$","i")}).tap();
    await page.getByRole("button",{name:"Decrease costume bar size"}).tap();
    await page.getByRole("button",{name:"Decrease costume bar size"}).tap();
    await page.getByRole("button",{name:"Increase costume bar size"}).tap();
    assert.equal(await preview.getAttribute("data-size"),"90");
    assert.ok((await preview.boundingBox()).width<initialWidth);
    await page.getByRole("button",{name:"Save Costume Bar"}).tap();
    await page.getByRole("button",{name:"Save Costume Bar"}).waitFor({state:"hidden"});
    assert.deepEqual(saved.costumeShop.bar,{color,size:90});
    assert.equal(barWrites,1);
    await page.getByRole("button",{name:"Costume Bar",exact:true}).tap();
    assert.equal(await preview.getAttribute("data-color"),color);
    assert.equal(await preview.getAttribute("data-size"),"90");
    await page.getByRole("button",{name:"Close bank panel"}).tap();
    await page.getByRole("button",{name:"Hide room tools"}).tap();
    const hud=page.getByTestId("world-costume-bar-hud"), circle=page.getByTestId("world-editor-costume-circle");
    await hud.waitFor();
    assert.equal(await page.getByTestId("world-scene-controls").count(),0);
    const drag=async (locator,dx,dy)=>{
      await locator.waitFor({state:"visible"});
      const id=await locator.getAttribute("data-testid");
      // The route counter increments before the PUT response reaches React.
      // Wait for the real target to regain pointer ownership after that save.
      try {
        await page.waitForFunction(testId=>{
          const el=document.querySelector(`[data-testid="${CSS.escape(testId)}"]`);
          if(!el)return false;
          const r=el.getBoundingClientRect(), target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          return !!target&&el.contains(target);
        },id,{timeout:5000});
      } catch(error) {
        const hit=await locator.evaluate(el=>{
          const r=el.getBoundingClientRect(), target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          return {expected:el.getAttribute("data-testid"), actual:target?.closest("[data-testid]")?.getAttribute("data-testid"),pointerEvents:getComputedStyle(el).pointerEvents};
        });
        throw new Error(`drag target never became interactive: ${JSON.stringify(hit)}`,{cause:error});
      }
      const b=await locator.boundingBox(); assert.ok(b);
      await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();
      await page.mouse.move(b.x+b.width/2+dx,b.y+b.height/2+dy,{steps:5});await page.mouse.up();
    };
    await drag(circle,12,-15);
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-editor-costume-circle"]').style.left!=="35%");
    // Wait until the revision-checked save has completed before another drag.
    for(let i=0;i<40&&barWrites!==2;i++)await page.waitForTimeout(50);
    assert.equal(barWrites,2); assert.ok(saved.buttons[0].x>button.x && saved.buttons[0].y<button.y);
    const ownerArt=page.getByTestId("world-editor-banker-artwork");
    await ownerArt.locator("img").evaluate(img=>img.decode());
    await drag(ownerArt,-15,15);
    for(let i=0;i<40&&barWrites!==3;i++)await page.waitForTimeout(50);
    assert.equal(barWrites,3); assert.ok(saved.costumeShop.ownerPosition.xPct<.7);
    const placed=page.getByTestId("world-interior-item-room-decor");
    await placed.locator("img").evaluate(img=>img.decode());
    await drag(placed,12,12);
    for(let i=0;i<40&&placedDecor.xPct===decor.xPct;i++)await page.waitForTimeout(50);
    assert.ok(placedDecor.xPct>decor.xPct,"an unselected decor object moves immediately with tools hidden");
    const beforeHud=await hud.boundingBox();
    // Place the bed before repositioning the floating bar: on short phones
    // the raised bar could cover the default bed's center and own its drag.
    await page.getByRole("button",{name:"Show room tools",exact:true}).tap();
    await page.getByTestId("world-scene-controls").waitFor({state:"visible"});
    assert.equal(await page.getByTestId("world-scene-selected-controls").count(),0,
      "hidden-tools dragging must not select decor and replace the room toolbar");
    await page.getByRole("button",{name:"Upload Bed",exact:true}).tap();
    await page.getByLabel("Upload bed artwork").setInputFiles({name:"bed.png",mimeType:"image/png",buffer:bedPng});
    await page.getByAltText("Mini Pet bed preview").waitFor();
    await page.getByRole("button",{name:"Increase bed size"}).tap();
    await page.getByRole("button",{name:"Save Bed",exact:true}).tap();
    await page.getByRole("dialog",{name:"Mini Pet Bed"}).waitFor({state:"hidden"});
    assert.equal(saved.costumeShop.bed.imageUrl,bedUrl);
    assert.deepEqual(saved.costumeShop.bed.position,{xPct:.23,yPct:.72,size:180,flipped:false});
    assert.equal(barWrites,4);
    const barBeforeBedDrag=structuredClone(saved.costumeShop.bar);
    await page.getByRole("button",{name:"Hide room tools"}).tap();
    const adminBed=page.getByTestId("world-editor-costume-bed");
    await adminBed.locator("img").evaluate(img=>img.decode());
    await drag(adminBed,8,-30);
    for(let i=0;i<40&&barWrites!==5;i++)await page.waitForTimeout(50);
    assert.equal(barWrites,5);
    assert.ok(saved.costumeShop.bed.position.xPct>.23 && saved.costumeShop.bed.position.yPct<.72,
      `bed must move up and right: ${JSON.stringify(saved.costumeShop.bed.position)}`);
    assert.deepEqual(saved.costumeShop.bar,barBeforeBedDrag,"bed drag does not move the bar");
    const bedBeforeBarDrag=structuredClone(saved.costumeShop.bed);
    await drag(hud,0,-35);
    for(let i=0;i<40&&barWrites!==6;i++)await page.waitForTimeout(50);
    assert.equal(barWrites,6); assert.ok(saved.costumeShop.bar.position.yPct<1);
    assert.deepEqual(saved.costumeShop.bed,bedBeforeBarDrag,"bar drag does not move the bed");
    const adminHud=await hud.boundingBox();assert.ok(adminHud.y<beforeHud.y-20);
    console.log(`PASS costume shop admin editing and bed movement ${width}x${height}`);
    await page.goto(url+"/world/swamp");
    // The walking smoke covers native building taps. Open via the button's
    // keyboard action so outdoor gesture timing can't block the shop checks.
    const entrance=page.getByTestId("player-new-world-object-building");
    await entrance.waitFor({state:"visible"});
    await entrance.press("Enter");
    const bar=page.getByTestId("world-costume-bar"), oval=page.getByTestId("world-costume-select-pet");
    await bar.waitFor();
    const shopOwner=page.getByTestId("world-player-banker-artwork");
    await shopOwner.waitFor();
    const clock=async iso=>{await page.clock.setFixedTime(new Date(iso));await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));};
    await clock("2026-11-27T19:00:00Z");
    await shopOwner.waitFor({state:"detached"});assert.equal(await oval.count(),1);
    await clock("2026-11-28T06:00:00Z");await shopOwner.waitFor();
    const playerHud=await page.getByTestId("world-costume-bar-hud").boundingBox();
    assert.ok(Math.abs(adminHud.y-playerHud.y)<2,"admin preview and player bar use the same position");
    assert.equal(await oval.getByTestId("world-select-pet-circle").count(),1);
    assert.equal(await bar.getAttribute("data-color"),color);
    assert.equal(await bar.getAttribute("data-size"),"90");
    await bar.locator("img").evaluate(img=>img.decode());
    assert.ok((await bar.locator("img").getAttribute("src")).includes(color[0].toUpperCase()+color.slice(1)+"CostumeBar"));
    assert.equal(await page.getByTestId("slot-costume-1").count(),0,"no pet selected");
    const playerBed=page.getByTestId("world-costume-bed");
    await playerBed.waitFor();
    assert.equal(await playerBed.isDisabled(),true,"bed is inactive without a selected pet");
    assert.equal(await page.getByTestId("world-costume-mini-pet-picker").count(),0);
    assert.equal(await playerBed.getByTestId("equipped-mini-pet").count(),0);
    const choose=async name=>{await oval.tap();await page.getByRole("button",{name,exact:true}).tap();};
    await oval.tap();
    const list=page.getByTestId("world-costume-pet-list");
    await list.waitFor();
    assert.equal(await page.getByRole("dialog",{name:"Select Pet"}).getByRole("searchbox").count(),0,"only the rarity filter is shown");
    assert.deepEqual(await list.locator("button").evaluateAll(items=>items.map(el=>el.getAttribute("aria-label"))),["Pet C","Pet A","Pet B"]);
    assert.equal(await list.getByRole("img",{name:"5 of 5 rarity stars"}).count(),2);
    assert.ok(await list.evaluate(el=>el.scrollWidth>el.clientWidth),"gallery is horizontally scrollable");
    const touch=await context.newCDPSession(page);
    const swipe=async (target,direction=-1)=>{
      const {x,y,width,height}=await target.boundingBox();
      const xAt=fraction=>Math.round(x+width*fraction), center=Math.round(y+height*.45);
      const start=direction<0?.85:.15;
      await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:xAt(start),y:center}]});
      for(let i=1;i<=8;i++){
        await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:xAt(start+direction*.7*i/8),y:center}]});
        await page.waitForTimeout(20);
      }
      await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    };
    const picker=page.getByRole("dialog",{name:"Select Pet"});
    assert.equal(await picker.getByText("Swipe to browse",{exact:true}).count(),0);
    assert.equal(await picker.getByText(/\d+ of \d+ pets/i).count(),0);
    assert.equal(await picker.getByRole("button",{name:"Previous pets"}).count(),0);
    assert.equal(await picker.getByRole("button",{name:"Next pets"}).count(),0);
    await swipe(list);
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-costume-pet-list"]').scrollLeft>10);
    await swipe(list,1);
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-costume-pet-list"]').scrollLeft<2);
    const portrait=list.getByTestId("world-costume-pet-pet-a");
    await portrait.getByTestId("adornment-fixed-a-crown-1").waitFor();
    await portrait.getByTestId("equipped-mini-pet").waitFor();
    const unboxed=target=>target.evaluate(el=>{const s=getComputedStyle(el);return s.backgroundColor==="rgba(0, 0, 0, 0)" && s.borderTopWidth==="0px" && s.textShadow!=="none";});
    assert.ok(await unboxed(portrait),"gallery portrait is unboxed with legible text shadow");
    assert.ok(await portrait.getByTestId("pet-park-pet-portrait").evaluate(el=>getComputedStyle(el).filter!=="none"));
    console.log(`PASS costume shop swipe gallery with adorned pet and companion ${width}x${height}`);
    await page.getByRole("combobox",{name:"Filter by rarity"}).selectOption("4");
    assert.deepEqual(await list.locator("button").evaluateAll(items=>items.map(el=>el.getAttribute("aria-label"))),["Pet B"]);
    await page.getByRole("combobox",{name:"Filter by rarity"}).selectOption("0");
    await list.getByRole("button",{name:"Pet A",exact:true}).tap();
    const slot=n=>page.getByTestId("slot-costume-"+n);
    await slot(1).getByAltText("Gold Crown").waitFor();
    await slot(4).getByAltText("Fairy Wings").waitFor();
    const display=oval.getByTestId("world-costume-display-pet");
    const companion=playerBed.getByTestId("equipped-mini-pet");
    const assertCentered=async()=> {
      const a=await oval.boundingBox(), b=await display.boundingBox();
      assert.ok(a&&b);
      assert.ok(Math.abs((a.x+a.width/2)-(b.x+b.width/2))<1,"pet is horizontally centered on oval");
      assert.ok(Math.abs(a.y+a.height/2-(b.y+b.height))<1,"pet stands in the middle rather than above the oval");
    };
    await display.getByTestId("pet-animator-with-costumes").waitFor();
    await assertCentered();
    await companion.waitFor();
    assert.equal(await companion.getAttribute("aria-label"),"Mini Companion");
    assert.equal(await oval.getByTestId("equipped-mini-pet").count(),0,"room pet no longer has a second companion portrait");
    const bedBounds=await playerBed.boundingBox(), miniBounds=await companion.boundingBox();
    assert.ok(bedBounds&&miniBounds);
    assert.ok(Math.abs((bedBounds.x+bedBounds.width/2)-(miniBounds.x+miniBounds.width/2))<1);
    assert.ok(Math.abs(bedBounds.y+bedBounds.height*.55-(miniBounds.y+miniBounds.height))<1);
    assert.equal(await slot(5).getAttribute("aria-label"),"Choose adornment for Back");
    assert.equal(await slot(4).getByTestId("costume-slot-price-4").count(),0);
    assert.equal(await slot(5).getByTestId("costume-slot-price-5").count(),0);
    assert.deepEqual(writes,[],"previously bought slots incur no charge or write");
    assert.equal(coins,20000);
    await page.getByTestId("world-pet-accessories").tap();
    const accessoriesPanel=page.getByTestId("world-pet-accessory-panel");
    await accessoriesPanel.getByText("Pet A · 1/5 equipped",{exact:true}).waitFor();
    await accessoriesPanel.getByTestId("world-accessory-remove-stat-charm").tap();
    await accessoriesPanel.getByRole("button",{name:"Confirm",exact:true}).tap();
    await accessoriesPanel.getByTestId("world-accessory-equip-stat-charm").waitFor();
    await accessoriesPanel.getByTestId("world-accessory-equip-stat-charm").tap();
    await accessoriesPanel.getByTestId("world-accessory-remove-stat-charm").waitFor();
    await page.getByRole("button",{name:"Close accessories"}).tap();
    assert.deepEqual(accessoryWrites,[{id:"pet-a",action:"unequip"},{id:"pet-a",action:"equip"}]);
    assert.equal(accessories["pet-a"].extraSlots,2);
    assert.equal(coins,20000);
    const bounds=await bar.boundingBox();
    const roomBounds=await page.getByTestId("player-new-world-room-viewport").boundingBox();
    assert.ok(Math.abs(bounds.width/roomBounds.width-.90)<.01);
    for(const [i,[x,y,w,h]] of [[80,160,390,380],[500,160,384,380],[912,160,351,380],[1293,160,380,380],[1705,160,382,380]].entries()) {
      const target=await slot(i+1).boundingBox();
      assert.ok(Math.abs(target.x-bounds.x-bounds.width*x/2172)<1);
      assert.ok(Math.abs(target.y-bounds.y-bounds.height*y/724)<1);
      assert.ok(Math.abs(target.width-bounds.width*w/2172)<1);
      assert.ok(Math.abs(target.height-bounds.height*h/724)<1);
    }
    await choose("Pet B");
    await companion.waitFor({state:"detached"});
    await display.locator("img").waitFor();
    await assertCentered();
    // The fallback art must fit its visible pixels, not its transparent canvas.
    await page.waitForFunction(()=>{const img=document.querySelector('[data-testid="world-costume-display-pet"] img');return img?.style.position==="absolute";});
    const fallbackBounds=await display.locator("img").boundingBox(), standBounds=await display.boundingBox();
    assert.ok(Math.abs(fallbackBounds.y+fallbackBounds.height*.55-(standBounds.y+standBounds.height))<standBounds.height*.04);
    assert.equal(await playerBed.isEnabled(),true);
    await playerBed.tap();
    const miniList=page.getByTestId("world-costume-mini-pet-list");
    await miniList.waitFor();
    assert.equal(await page.getByRole("dialog",{name:"Mini Pet Companions"}).getByRole("searchbox").count(),0);
    assert.ok(await unboxed(miniList.getByRole("button",{name:"Woodland Friend",exact:true})));
    await page.getByRole("combobox",{name:"Filter Mini Pets by rarity"}).selectOption("5");
    assert.deepEqual(await miniList.locator("button").evaluateAll(items=>items.map(el=>el.getAttribute("aria-label"))),["Woodland Friend"]);
    await page.getByRole("combobox",{name:"Filter Mini Pets by rarity"}).selectOption("0");
    assert.ok(await miniList.evaluate(el=>el.scrollWidth>el.clientWidth),"Mini Pets are horizontally scrollable");
    const miniPicker=page.getByRole("dialog",{name:"Mini Pet Companions"});
    assert.equal(await miniPicker.getByText("Swipe to browse",{exact:true}).count(),0);
    assert.equal(await miniPicker.getByText(/\d+ of \d+ Mini Pets/i).count(),0);
    await swipe(miniList);
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-costume-mini-pet-list"]').scrollLeft>10);
    await swipe(miniList,1);
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-costume-mini-pet-list"]').scrollLeft<2);
    assert.deepEqual(miniWrites,[],"swiping companions does not equip a pet");
    assert.equal(await miniList.getByRole("button",{name:"Mini Companion",exact:true}).isDisabled(),true,"pet A's companion cannot be taken");
    assert.equal(await miniList.getByRole("button",{name:"Listed Companion",exact:true}).isDisabled(),true);
    await miniList.getByRole("button",{name:"Woodland Friend",exact:true}).tap();
    await miniPicker.waitFor({state:"detached"});
    await companion.waitFor();
    assert.equal(await companion.getAttribute("aria-label"),"Woodland Friend");
    assert.equal(await oval.getByTestId("equipped-mini-pet").count(),0);
    assert.equal(miniEquipped["pet-a"].inventoryId,"mini");
    assert.deepEqual(miniWrites,["equip"]);
    await playerBed.tap();
    await miniList.waitFor();
    assert.equal(await miniPicker.getByText("Equipped companion",{exact:true}).count(),0,"no duplicate equipped header");
    assert.equal(await miniList.getByRole("button",{name:"Woodland Friend",exact:true}).getAttribute("aria-pressed"),"true");
    await swipe(miniList);
    await miniList.getByRole("button",{name:"Fairy Friend",exact:true}).tap();
    await miniPicker.waitFor({state:"detached"});
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-costume-bed"] [data-testid="equipped-mini-pet"]')?.getAttribute("aria-label")==="Fairy Friend");
    assert.deepEqual(miniWrites,["equip","equip"],"a direct atomic swap needs no separate unequip");
    assert.equal(miniEquipped["pet-a"].inventoryId,"mini");
    await playerBed.tap();
    await miniList.waitFor();
    assert.equal(await miniList.getByRole("button",{name:"Woodland Friend",exact:true}).isEnabled(),true);
    await page.getByRole("button",{name:"Unequip",exact:true}).tap();
    await page.getByRole("button",{name:"Unequip",exact:true}).waitFor({state:"detached"});
    await page.getByRole("button",{name:"Return to the shop"}).tap();
    await companion.waitFor({state:"detached"});
    assert.deepEqual(miniWrites,["equip","equip","unequip"]);
    await slot(4).getByText("5,000").waitFor();
    await slot(5).getByText("10,000").waitFor();
    assert.equal(await slot(1).getByAltText("Gold Crown").count(),0);
    await slot(1).tap();
    await page.getByTestId("bag-costume-crown").tap();
    await slot(1).getByAltText("Gold Crown").waitFor();
    await slot(1).tap();
    await page.getByText("Remove Gold Crown from Pet B?").waitFor();
    await page.getByRole("button",{name:"UNEQUIP",exact:true}).tap();
    await slot(1).getByAltText("Gold Crown").waitFor({state:"detached"});
    await slot(4).tap();
    await page.getByText("Unlock Adornment Slot 4?").waitFor();
    await page.getByRole("button",{name:"UNLOCK",exact:true}).tap();
    await slot(4).getByText("5,000").waitFor({state:"detached"});
    assert.equal(coins,15000);
    await slot(5).tap();
    await page.getByText("Unlock Adornment Slot 5?").waitFor();
    await page.getByRole("button",{name:"UNLOCK",exact:true}).tap();
    await slot(5).getByText("10,000").waitFor({state:"detached"});
    assert.equal(coins,5000);
    await choose("Pet A");
    await companion.waitFor();
    assert.equal(await companion.getAttribute("aria-label"),"Mini Companion","switching pets restores their own companion");
    await assertCentered();
    await slot(1).getByAltText("Gold Crown").waitFor();
    await slot(4).getByAltText("Fairy Wings").waitFor();
    assert.equal(await slot(5).getAttribute("aria-label"),"Choose adornment for Back");
    assert.equal(await slot(4).getByTestId("costume-slot-price-4").count(),0);
    assert.equal(await slot(5).getByTestId("costume-slot-price-5").count(),0);
    assert.equal(coins,5000,"restoring the old pet's paid spaces does not spend coins again");
    assert.deepEqual(writes.map(w=>w.action),["equip","unequip","unlock","unlock"]);
    assert.equal(pets["pet-a"].extraSlots,2);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log(`Costume shop bar passed ${width}×${height}, ${color}`);
  }
} finally { await browser?.close(); await server.close(); }
