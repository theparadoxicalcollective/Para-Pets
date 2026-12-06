import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

const moduleId = "/__world-hatchery-fixture.tsx";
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
  {location.pathname==="/admin-hatchery" ? <WorldSceneEditorPage worldId="swamp"/> : <WorldScenePlayerPage worldId="swamp" userId="qa"/>}
</TooltipProvider></QueryClientProvider>);
`;
const server = await createServer({ server: { host: "127.0.0.1", port: 4217, strictPort: true },
  plugins: [{ name: "world-hatchery-fixture", resolveId: id => id === moduleId ? id : null, load: id => id === moduleId ? fixture : null,
    configureServer(server) { server.middlewares.use(async (req, res, next) => {
      if (!req.headers.accept?.includes("text/html")) return next();
      res.setHeader("Content-Type", "text/html");
      res.end(await server.transformIndexHtml(req.url, '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:absolute;inset:0"><div id="root" style="position:absolute;inset:0"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div></div><script type="module" src="' + moduleId + '"></script></body></html>'));
    }); } }] });
const image = (w,h,color) => "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`).toString("base64");
const art=image(200,200,"#b6a36c"), room=image(700,1100,"#273c25"), eggArt=image(80,100,"#ecd7a4"), potionArt=image(50,80,"#b19ded");
const npc={id:"a1234567-1234-4123-8123-123456789abc",name:"Hatchery Keeper",type:"npc",worldId:"__npc_catalog__",imageUrl:art,
  specialSkill:'para:npc:v1:{"messages":["The eggs are safe here."]}',phases:{talking_casual:eggArt}};
const worldId="swamp", building={id:"building",worldId,kind:"building",assetId:"art",npcId:null,effectType:null,effectColor:null,terrainKey:null,
  interiorDarkness:35,xPct:.5,yPct:.5,size:200,flipped:false,layer:0,decorEffects:[],isWaterSource:false,decorSurface:"barrier",isShop:false,isBank:false,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
const scene={worldId,groundLevel:1,groundTheme:"swamp",assets:[{id:"art",worldId,kind:"building",name:"Hatchery",imageUrl:art,interiorImageUrl:room,nightInteriorImageUrl:null}],placements:[building],interiorItems:[],linkedPages:[],npcs:[]};
const url="http://127.0.0.1:4217";
await server.listen();
let browser;
try {
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
  for(const [width,height] of [[320,568],[390,844],[834,1194]]) {
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce",timezoneId:"UTC"});
    const page=await context.newPage();page.setDefaultTimeout(20000);
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    let saved={revision:0,buttons:[]},occupied={},potions=Array.from({length:5},(_,i)=>({inventoryId:i===0?"potion":"potion-"+i,name:"Hatching Potion",imageUrl:potionArt,quantity:i===0?2:1,specialAmount:60})),hatched=false;
    const writes=[];
    let egg={inventoryId:"egg",name:"Moon Egg",rarity:3,eggImageUrl:eggArt,hatchedImageUrl:art,imageUrl:eggArt,hatchStartedAt:null,hatchTime:2};
    const state=()=>({serverNow:Date.now(),eggs:!hatched&&!Object.values(occupied).length?[egg]:[],occupied,potions});
    await page.route("**/api/**",async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/api/worlds/swamp/player-scene")return route.fulfill({json:{...scene,placements:[{...building,roomPurpose:saved.roomPurpose,hatchingSpots:saved.buttons,
        ...(saved.hatcheryNpc?{hatcheryNpc:{npc,position:saved.hatcheryNpc.position,specialSkill:npc.specialSkill}}:{})}]}});
      if(path==="/api/shop/__npc_catalog__")return route.fulfill({json:[npc]});
      if(path==="/api/admin/world-editor/swamp/draft")return route.fulfill({json:{worldId,groundLevel:1,groundTheme:"swamp",hasSavedDraft:true,updatedAt:null}});
      if(path==="/api/admin/world-editor/swamp/scene")return route.fulfill({json:scene});
      if(path==="/api/admin/world-editor/swamp/buildings/building/bank")return route.fulfill({json:null});
      if(path==="/api/admin/world-editor/swamp/buildings/building/buttons"){
        if(req.method()==="PUT"){
          const body=req.postDataJSON();assert.equal(body.revision,saved.revision);
          saved={...saved,...body,revision:saved.revision+1};
        }
        return route.fulfill({json:saved});
      }
      if(path==="/api/worlds/swamp/buildings/building/hatchery"){
        if(req.method()==="POST"){
          const body=req.postDataJSON();writes.push(body);const {spotId,action}=body;
          assert.equal(body.inventoryId,"egg");assert.ok(saved.buttons.some(b=>b.id===spotId));
          if(action==="place"){assert.equal(Object.keys(occupied).length,0);egg={...egg,hatchStartedAt:egg.hatchStartedAt??new Date().toISOString()};occupied={[spotId]:egg};}
          if(action==="remove"){assert.equal(occupied[spotId].inventoryId,"egg");occupied={};}
          if(action==="potion"){
            assert.equal(body.potionId,"potion");assert.equal(occupied[spotId].inventoryId,"egg");
            egg={...egg,hatchStartedAt:new Date(Date.parse(egg.hatchStartedAt)-3600000).toISOString()};occupied={[spotId]:egg};
            potions=potions[0].quantity===1?potions.slice(1):[{...potions[0],quantity:potions[0].quantity-1},...potions.slice(1)];
          }
          if(action==="hatch"){assert.ok(Date.now()-Date.parse(egg.hatchStartedAt)>=7200000);occupied={};hatched=true;return route.fulfill({json:{...state(),hatched:egg}});}
          return route.fulfill({json:{...state(),hatched:null}});
        } return route.fulfill({json:state()});
      }
      if(path==="/api/auth/me")return route.fulfill({json:{id:"qa",username:"QA",coins:1000,essence:1000}});
      if(path==="/api/inventory")return route.fulfill({json:[{...egg,type:"pet",isHatched:hatched}]});
      return route.fulfill({json:[]});
    });
    await page.goto(url+"/admin-hatchery");
    await page.getByTestId("world-scene-placement-building").focus();
    await page.getByTestId("world-scene-placement-building").press("Enter");
    await page.getByRole("button",{name:"Edit selected object details"}).tap();
    for(const label of ["Mini Game","Attraction","Hatchery"]){
      const check=page.getByRole("checkbox",{name:label,exact:true});
      await check.scrollIntoViewIfNeeded();await check.tap();
      await page.waitForFunction(label=>document.querySelector('input[aria-label="'+label+'"]')?.checked===true,label);
      assert.equal(saved.roomPurpose,label==="Mini Game"?"mini_game":label.toLowerCase());
      if(label!=="Hatchery"){await check.tap();await page.waitForFunction(label=>document.querySelector('input[aria-label="'+label+'"]')?.checked===false,label);assert.equal(saved.roomPurpose,null);}
    }
    await page.getByRole("button",{name:"Close editor"}).tap();
    await page.getByRole("button",{name:"Enter Building",exact:true}).tap();
    await page.getByRole("button",{name:"+ Add Hatchery NPC",exact:true}).tap();
    await page.getByRole("combobox",{name:"Hatchery NPC"}).selectOption(npc.id);
    await page.getByRole("button",{name:"Save Hatchery NPC"}).tap();
    const npcEditor=page.getByTestId("world-banker-placement-editor");
    const npcHandle=npcEditor.getByTestId("world-banker-drag-handle");
    await npcHandle.press("ArrowLeft");
    for(let i=0;i<18;i++)await npcHandle.press("ArrowUp");
    await npcEditor.getByRole("button",{name:"Flip facing"}).tap();
    await npcEditor.getByRole("button",{name:"Save placement"}).tap();
    await npcEditor.waitFor({state:"hidden"});
    assert.equal(saved.hatcheryNpc.npcId,npc.id);
    assert.equal(saved.hatcheryNpc.position.xPct,.49);
    assert.equal(saved.hatcheryNpc.position.flipped,true);
    await page.getByRole("button",{name:"+ Hatching Spot",exact:true}).tap();
    const editor=page.getByTestId("world-room-button-editor");
    await editor.getByRole("button",{name:"+ Hatching Spot",exact:true}).tap();
    await editor.getByRole("button",{name:"Increase hatching spot size"}).waitFor();
    const spot=saved.buttons[0],firstWidth=spot.width;
    await editor.getByRole("button",{name:"Increase hatching spot size"}).tap();
    await page.waitForFunction(id=>document.querySelector('[data-testid="room-hotspot-'+id+'"]')?.parentElement.style.width!=="",spot.id);
    await editor.getByRole("button",{name:"Done",exact:true}).tap();
    assert.ok(saved.buttons[0].width>firstWidth);
    const chosen=saved.buttons[0];
    assert.ok(chosen.id.startsWith("a9170000-"));
    const enterHatchery=async()=>{
      // Scene content waits for the resolved player/spawn before mounting.
      // Tap only after the actual outdoor loading cover has finished, then
      // wait for the saved room rather than interacting mid-transition.
      await page.getByTestId("player-new-world-viewport").waitFor({state:"visible"});
      await page.getByTestId("new-world-loading-swamp").waitFor({state:"hidden"});
      await page.getByTestId("player-new-world-object-building").tap();
      await page.getByTestId("hatchery-spot-"+chosen.id).waitFor({state:"visible"});
      await page.getByTestId("world-room-transition").waitFor({state:"hidden"});
    };
    await page.goto(url+"/world/swamp");
    await enterHatchery();
    assert.equal(saved.hatcheryNpc.npcId,npc.id,"spot editing must preserve assigned NPC");
    const keeper=page.getByRole("button",{name:"Talk to Hatchery Keeper"});
    await keeper.tap();
    await page.getByText("The eggs are safe here.",{exact:true}).waitFor();
    await page.getByTestId("hatchery-guide-figure").waitFor();
    assert.equal(await page.getByTestId("hatchery-guide-figure").getAttribute("alt"),npc.name);
    const clock=async iso=>{await page.clock.setFixedTime(new Date(iso));await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));};
    await clock("2026-11-27T19:00:00Z");
    // The scene NPC and the dialogue live on different DOM surfaces (the
    // latter in the viewport portal). Wait for both to unmount on the night
    // transition; a role locator can stop matching before the portal is gone.
    await page.getByTestId("world-player-hatchery-npc").waitFor({state:"detached"});
    await page.getByTestId("hatchery-guide-figure").waitFor({state:"detached"});
    assert.equal(await page.getByTestId("hatchery-guide-figure").count(),0);
    assert.equal(await page.getByText("The eggs are safe here.",{exact:true}).count(),0);
    const hotspot=page.getByTestId("hatchery-spot-"+chosen.id);
    await hotspot.waitFor();
    await clock("2026-11-27T19:30:00Z");
    await hotspot.tap();await page.getByTestId("hatchery-choose-egg-egg").waitFor();
    await page.getByRole("button",{name:"Close hatchery"}).tap();
    await clock("2026-11-28T06:00:00Z");
    await keeper.tap();await page.getByText("The eggs are safe here.",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Continue",exact:true}).tap();
    const box=await hotspot.boundingBox();
    assert.ok(Math.abs(box.width-box.height)<2,"spot must preserve circular geometry");
    await hotspot.tap();
    await page.getByTestId("hatchery-choose-egg-egg").tap();
    await page.getByRole("button",{name:"Hatch Quicker",exact:true}).waitFor();
    await page.getByRole("button",{name:"Remove Egg",exact:true}).tap();
    await page.getByTestId("hatchery-egg-panel").waitFor({state:"hidden"});
    const savedStart=egg.hatchStartedAt;
    await hotspot.tap();await page.getByTestId("hatchery-choose-egg-egg").tap();
    await page.getByRole("button",{name:"Hatch Quicker",exact:true}).waitFor();
    assert.equal(egg.hatchStartedAt,savedStart);
    await page.getByRole("button",{name:"Close hatchery"}).tap();
    await page.reload();await enterHatchery();
    await hotspot.getByRole("img",{name:"Moon Egg"}).waitFor();
    await hotspot.tap();await page.getByRole("button",{name:"Hatch Quicker",exact:true}).tap();
    const potion=page.getByTestId("hatchery-potion-potion"), target=page.getByTestId("hatchery-egg-drop-zone");
    assert.equal(await target.locator(".egg-rarity-star image").count(),3);
    assert.equal(await target.locator('img[src*="CardStar.png"]').count(),0);
    const next=page.getByRole("button",{name:"Next potions"}),previous=page.getByRole("button",{name:"Previous potions"});
    assert.ok(await previous.isDisabled());
    await next.tap();
    await page.getByTestId("hatchery-potion-potion-4").waitFor();
    assert.ok(await next.isDisabled());
    await previous.tap();
    await potion.waitFor();
    for(let i=0;i<2;i++){
      await potion.waitFor();const p=await potion.boundingBox(),t=await target.boundingBox();
      assert.ok(p&&t);assert.ok(p.y+p.height<=height,"potion must be accessible in compact viewport");
      // Diagonal touch movement must remain a drag, even with several potion cards.
      const cdp=await context.newCDPSession(page);
      const sx=p.x+p.width/2,sy=p.y+p.height/2,ex=t.x+t.width/2,ey=t.y+t.height/2;
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:sx,y:sy}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:sx-25,y:sy-2}]});
      for(let step=1;step<=10;step++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:sx-25+(ex-sx+25)*step/10,y:sy-2+(ey-sy+2)*step/10}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await cdp.detach();
      if(i===0)await potion.getByText("−60 min · ×1",{exact:true}).waitFor();
    }
    await page.getByTestId("hatchery-egg-panel").waitFor({state:"hidden"});
    await hotspot.getByRole("img",{name:"Moon Egg"}).waitFor();
    await hotspot.locator(".welcome-egg-ready-sparkle").waitFor();
    assert.equal(await hotspot.getAttribute("aria-label"),"Hatch Moon Egg");
    await page.waitForTimeout(750);
    assert.equal(hatched,false,"potion completion must leave a glowing egg until explicitly tapped");
    assert.deepEqual(writes.map(w=>w.action),["place","remove","place","potion","potion"]);
    await hotspot.tap();
    await page.getByTestId("hatchery-hatch-reveal").waitFor();assert.equal(hatched,true);
    await page.getByTestId("hatchery-hatch-reveal").waitFor({state:"hidden"});
    assert.equal(await hotspot.locator("img").count(),0);
    assert.deepEqual(writes.map(w=>w.action),["place","remove","place","potion","potion","hatch"]);
    // A different inventory egg whose timer finished before placement must
    // appear in the nest first, preserve its timer, and still wait for a tap.
    hatched=false; egg={...egg,hatchStartedAt:new Date(Date.now()-7205000).toISOString()};
    const readyStart=egg.hatchStartedAt;
    await page.reload();await enterHatchery();
    await hotspot.tap();await page.getByTestId("hatchery-choose-egg-egg").tap();
    await page.getByTestId("hatchery-egg-panel").waitFor({state:"hidden"});
    await hotspot.getByRole("img",{name:"Moon Egg"}).waitFor();
    await hotspot.locator(".welcome-egg-ready-sparkle").waitFor();
    await page.waitForTimeout(750);
    assert.equal(hatched,false,"placing a ready egg must not immediately hatch");
    assert.equal(egg.hatchStartedAt,readyStart);
    assert.equal(occupied[chosen.id].inventoryId,"egg");
    assert.equal(writes.at(-1).action,"place");
    // A reload should still show the ready egg, without any automatic write.
    await page.reload();await enterHatchery();
    await hotspot.locator(".welcome-egg-ready-sparkle").waitFor();
    assert.equal(hatched,false);
    assert.equal(writes.at(-1).action,"place");
    await hotspot.tap();
    await page.getByTestId("hatchery-hatch-reveal").waitFor();
    assert.equal(hatched,true);
    assert.deepEqual(writes.map(w=>w.action),["place","remove","place","potion","potion","hatch","place","hatch"]);
    await page.getByTestId("hatchery-hatch-reveal").waitFor({state:"hidden"});
    assert.deepEqual(errors,[]);
    console.log("PASS hatchery admin types, spot resize, egg removal/reload, touch potion drag, manual hatch and ready egg placement "+width+"x"+height);
    await context.close();
  }
} finally {await browser?.close();await server.close();}
