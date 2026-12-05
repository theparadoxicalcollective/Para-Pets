import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

const moduleId = "/__welcome-hatchery-fixture.tsx";
const fixture = `
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClientProvider} from "@tanstack/react-query";
import {queryClient} from "@/lib/queryClient";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import {TooltipProvider} from "@/components/ui/tooltip";
import "@/index.css";
import {useWelcomeQuest,WelcomeQuestProvider} from "@/hooks/useWelcomeQuest";
function TutorialFixture(){
 const quest=useWelcomeQuest("qa",true);
 return quest.view ? <WelcomeQuestProvider value={quest}><WorldScenePlayerPage worldId="swamp" userId="qa"/></WelcomeQuestProvider>:null;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><TooltipProvider>
  <TutorialFixture/>
</TooltipProvider></QueryClientProvider>);
`;
const server = await createServer({ server: { host: "127.0.0.1", port: 4217, strictPort: true },
  plugins: [{ name: "welcome-hatchery-fixture", resolveId: id => id === moduleId ? id : null, load: id => id === moduleId ? fixture : null,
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
  for(const [width,height] of [[320,568],[390,844]]) {
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce",timezoneId:"UTC"});
    const page=await context.newPage();page.setDefaultTimeout(20000);
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    let stage="travel";const saved={revision:0,roomPurpose:"hatchery",hatcheryNpc:{npcId:npc.id,position:{xPct:.49,yPct:.32,sizePct:.2,flipped:false}},buttons:[{id:"a9170000-1234-4123-8123-123456789abc",label:"Hatching Spot",x:.4,y:.6,width:.17,height:.1}]};let occupied={},potions=[{inventoryId:"potion",name:"Hatching Potion",imageUrl:potionArt,quantity:2,specialAmount:60}],hatched=false;
    const writes=[];
    let egg={inventoryId:"egg",name:"Moon Egg",rarity:3,eggImageUrl:eggArt,hatchedImageUrl:art,imageUrl:eggArt,hatchStartedAt:null,hatchTime:2};
    const state=()=>({serverNow:Date.now(),eggs:!hatched&&!Object.values(occupied).length?[egg]:[],occupied,potions});
    await page.route("**/api/**",async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/api/welcome-quest/enter"){assert.equal(req.postDataJSON().buildingId,"building"); stage="hatchery";}
      if(path.startsWith("/api/welcome-quest"))return route.fulfill({json:{progress:{stage,starterInventoryId:"egg",avatarRevision:1},choices:[],hatcheryId:"building",rewardClaimed:true,watcher:{name:"Veridian Watcher",imageUrl:art}}});
      if(path==="/api/worlds/swamp/player-scene")return route.fulfill({json:{...scene,placements:[{...building,roomPurpose:saved.roomPurpose,hatchingSpots:saved.buttons,
        ...(saved.hatcheryNpc?{hatcheryNpc:{npc,position:saved.hatcheryNpc.position,specialSkill:npc.specialSkill}}:{})}]}});
      if(path==="/api/worlds/swamp/buildings/building/hatchery"){
        if(req.method()==="POST"){
          const body=req.postDataJSON();writes.push(body);const {spotId,action}=body;
          assert.equal(body.inventoryId,"egg");assert.ok(saved.buttons.some(b=>b.id===spotId));
          if(action==="place"){assert.equal(Object.keys(occupied).length,0);egg={...egg,hatchStartedAt:egg.hatchStartedAt??new Date().toISOString()};occupied={[spotId]:egg};}
          if(action==="potion"){
            assert.equal(body.potionId,"potion");assert.equal(occupied[spotId].inventoryId,"egg");
            egg={...egg,hatchStartedAt:new Date(Date.parse(egg.hatchStartedAt)-3600000).toISOString()};occupied={[spotId]:egg};
            potions=potions[0].quantity===1?[]:[{...potions[0],quantity:potions[0].quantity-1}];
          }
          if(action==="hatch"){assert.ok(Date.now()-Date.parse(egg.hatchStartedAt)>=7200000);occupied={};hatched=true;stage="equip";return route.fulfill({json:{...state(),hatched:egg}});}
          return route.fulfill({json:{...state(),hatched:null}});
        } return route.fulfill({json:state()});
      }
      if(path==="/api/auth/me")return route.fulfill({json:{id:"qa",username:"QA",coins:1000,essence:1000}});
      if(path==="/api/inventory")return route.fulfill({json:[{...egg,type:"pet",isHatched:hatched}]});
      return route.fulfill({json:[]});
    });
    const chosen=saved.buttons[0];
    await page.goto(url+"/world/swamp");
    await page.getByRole("button",{name:"Find the Hatchery",exact:true}).tap();
    await page.getByTestId("welcome-hatchery-marker").waitFor();
    await page.getByTestId("player-new-world-object-building").tap();
    await page.getByRole("button",{name:"Choose a Hatching Spot",exact:true}).tap();
    const hotspot=page.getByTestId("hatchery-spot-"+chosen.id);
    await hotspot.tap();
    await page.getByTestId("hatchery-choose-egg-egg").tap();
    await hotspot.getByRole("img",{name:"Moon Egg"}).waitFor();
    await page.reload();
    await page.getByRole("button",{name:"Find the Hatchery",exact:true}).tap();
    await page.getByTestId("player-new-world-object-building").tap();
    await page.getByRole("button",{name:"Choose a Hatching Spot",exact:true}).tap();
    await hotspot.getByRole("img",{name:"Moon Egg"}).waitFor();
    await hotspot.tap();
    await page.getByRole("button",{name:"Hatch Quicker",exact:true}).tap();
    const potion=page.getByTestId("hatchery-potion-potion"), target=page.getByTestId("hatchery-egg-drop-zone");
    for(let i=0;i<2;i++){
      await potion.waitFor();const p=await potion.boundingBox(),t=await target.boundingBox();
      assert.ok(p&&t);assert.ok(p.y>=0&&p.y+p.height<=height&&t.y>=0&&t.y+t.height<=height,"the potion and egg must both be accessible in compact viewport");
      // Use genuine touch movement on phones; horizontal swipe remains a separate gesture.
      const cdp=await context.newCDPSession(page);
      const sx=p.x+p.width/2,sy=p.y+p.height/2,ex=t.x+t.width/2,ey=t.y+t.height/2;
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:sx,y:sy}]});
      for(let step=1;step<=10;step++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:sx+(ex-sx)*step/10,y:sy+(ey-sy)*step/10}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await cdp.detach();
      if(i===0)await potion.getByText("−60 min · ×1",{exact:true}).waitFor();
    }
    await page.waitForFunction(id=>document.querySelector('[data-testid="hatchery-spot-'+id+'"]')?.classList.contains("welcome-egg-ready"),chosen.id);
    await page.waitForTimeout(750);
    assert.equal(hatched,false,"tutorial must wait for a manual tap");
    await hotspot.tap();
    await page.getByTestId("hatchery-hatch-reveal").waitFor();assert.equal(hatched,true);
    await page.getByTestId("hatchery-hatch-reveal").waitFor({state:"hidden"});
    assert.equal(await hotspot.locator("img").count(),0);
    assert.deepEqual(writes.map(w=>w.action),["place","potion","potion","hatch"]);
    await page.getByTestId("welcome-hatchery-continue").waitFor();
    assert.deepEqual(errors,[]);
    console.log("PASS Welcome Quest hatchery marker, NPC, reload, drag potions and manual hatch "+width+"x"+height);
    await context.close();
  }
} finally {await browser?.close();await server.close();}
