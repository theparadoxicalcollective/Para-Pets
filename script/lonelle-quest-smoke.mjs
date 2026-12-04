import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

const moduleId = "/__lonelle-quest-fixture.tsx";
const fixture = `
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClientProvider} from "@tanstack/react-query";
import {queryClient} from "@/lib/queryClient";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import {TooltipProvider} from "@/components/ui/tooltip";
import "@/index.css";
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><TooltipProvider>
  <WorldScenePlayerPage worldId="swamp" userId="qa"/>
</TooltipProvider></QueryClientProvider>);
`;
const server = await createServer({ server: { host: "127.0.0.1", port: 4318, strictPort: true },
  plugins: [{ name: "lonelle-quest-fixture", resolveId: id => id === moduleId ? id : null, load: id => id === moduleId ? fixture : null,
    configureServer(server) { server.middlewares.use(async (req, res, next) => {
      if (!req.headers.accept?.includes("text/html")) return next();
      res.setHeader("Content-Type", "text/html");
      res.end(await server.transformIndexHtml(req.url, '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:absolute;inset:0"><div id="root" style="position:absolute;inset:0"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div></div><script type="module" src="' + moduleId + '"></script></body></html>'));
    }); } }] });
const image = (w,h,color) => "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`).toString("base64");
const art=image(200,200,"#b6a36c"), widePetArt=image(200,100,"#b6a36c"), room=image(700,1100,"#273c25"), crown=image(80,80,"#f1d57c"), wings=image(80,80,"#dc71b2");
// A short, padded fallback sprite must stand on the same point as the layered pet.

const guide={id:"npc",name:"Lonelle",imageUrl:art,phases:{happy:image(120,240,"#deb674"),sad:image(120,240,"#c8975a"),shocked:image(120,240,"#e6bd92"),talking_casual:art}};
const button={id:"select",label:"Select Pet",x:.35,y:.42,width:.30,height:.12};
const building={id:"shop",worldId:"swamp",kind:"building",assetId:"art",npcId:null,xPct:.48,yPct:.45,size:150,
  flipped:false,layer:0,decorEffects:[],isWaterSource:false,decorSurface:"barrier",isShop:false,isBank:false,
  legacyLocationId:null,shopItemIds:[],shopItemPlacements:[],lonelleQuestShop:true,
  costumeShop:{button,owner:guide,ownerPosition:{xPct:.7,yPct:.38,size:180,flipped:false},bar:{color:"green",size:90},
    bed:{imageUrl:art,position:{xPct:.6,yPct:.7,size:150,flipped:false}}}};
const npc={...building,id:"lonelle",kind:"npc",assetId:null,npcId:"npc",xPct:.57,yPct:.55,size:90,lonelleQuestShop:undefined,costumeShop:undefined};
let stage="available",hasScarf=false,equipped=[],writes=[];
const quest=()=>({stage,hasScarf,guide,scarf:stage==="available"||stage==="finding"?{id:"scarf",name:"Lonelle’s Scarf",imageUrl:crown}:null,
  reward:["reward","tour","equipped","complete"].includes(stage)?{id:"firefly-shop",name:"Firefly Cluster",imageUrl:wings,inventoryId:"firefly"}:null,
  petInventoryId:["equipped","complete"].includes(stage)?"pet-a":undefined});
const inventory=[
  {inventoryId:"pet-a",name:"Pet A",rarity:5,petLevel:20,type:"pet",isHatched:true,hatchedImageUrl:art},
  {inventoryId:"pet-b",name:"Pet B",rarity:4,petLevel:5,type:"pet",isHatched:true,hatchedImageUrl:art},
  {inventoryId:"firefly",shopItemId:"firefly-shop",name:"Firefly Cluster",type:"costume",adornmentSlot:"right_hand",imageUrl:wings,quantity:1,isListed:false},
];
const scene=()=>({worldId:"swamp",groundLevel:1,groundTheme:"swamp",lonelleQuest:quest(),
  assets:[{id:"art",kind:"building",name:"Adornment Shop",imageUrl:art,interiorImageUrl:room,nightInteriorImageUrl:null}],
  placements:[{...building,costumeShopLocked:stage==="available"||stage==="finding"&&!hasScarf},npc],
  interiorItems:[],linkedPages:[],npcs:[{...guide,legacyLocationId:null}],questItems:[]});
await server.listen();
let browser;
try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",timezoneId:"UTC"});
  await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  page.setDefaultTimeout(20000);
  const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  await page.route("**/api/**",async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    if(path.endsWith("/player-scene"))return route.fulfill({json:scene()});
    if(path==="/api/auth/me")return route.fulfill({json:{id:"qa",username:"QA",coins:20000,essence:1000}});
    if(path.includes("/api/player-avatar"))return route.fulfill({json:{created:false,base:null,equipped:[],ownedClothing:[],unavailableEquipmentSlots:[]}});
    if(path==="/api/inventory")return route.fulfill({json:inventory.filter(i=>i.inventoryId!=="firefly"||!!quest().reward)});
    if(path==="/api/user/equipped-costume-counts")return route.fulfill({json:equipped.length?{firefly:1}:{}});
    if(path==="/api/pet/pet-a/costumes/equip"){
      assert.deepEqual(req.postDataJSON(),{costumeInventoryId:"firefly",slot:3});
      equipped=[{id:"equip",slot:3,costumeInventoryId:"firefly",copyIndex:0,name:"Firefly Cluster",imageUrl:wings,placements:[]}];
      return route.fulfill({json:{success:true}});
    }
    if(path==="/api/pet/pet-a/costumes")return route.fulfill({json:{equipped,extraSlots:0,fittedShopItemIds:[]}});
    if(path.startsWith("/api/quests/lonelle-lost-scarf/")){
      const action=path.split("/").at(-1);writes.push(action);
      if(action==="start")stage="finding";
      if(action==="give"){assert.equal(hasScarf,true);stage="reward";hasScarf=false;}
      if(action==="continue")stage="tour";
      if(action==="equip"){assert.equal(req.postDataJSON().petInventoryId,"pet-a");assert.equal(equipped.length,1);stage="equipped";}
      if(action==="finish")stage="complete";
      return route.fulfill({json:{...quest(),guide:null}});
    }
    if(path.endsWith("/exploration-combat"))return route.fulfill({json:{enemies:{},chests:[]}});
    return route.fulfill({json:[]});
  });
  const go=()=>page.goto("http://127.0.0.1:4318/world",{waitUntil:"domcontentloaded"});
  const clock=async iso=>{await page.clock.setFixedTime(new Date(iso));await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));};
  await go();
  const shop=page.getByTestId("player-new-world-object-shop"),lonelle=page.getByTestId("player-new-world-object-lonelle");
  await shop.waitFor();await shop.tap();
  await page.getByTestId("lonelle-shop-locked").waitFor();
  assert.equal(await page.getByRole("img",{name:"Locked"}).count(),1);
  await page.getByRole("button",{name:"Okay",exact:true}).tap();
  await page.getByTestId("lonelle-quest-marker").waitFor();
  await lonelle.tap();await page.getByText("Hi there explorer!",{exact:false}).waitFor();
  await clock("2026-11-27T19:00:00Z");
  await lonelle.waitFor({state:"detached"});
  await page.getByTestId("lonelle-quest-dialogue").waitFor({state:"hidden"});
  assert.equal(writes.length,0,"offer does not advance at sunset");
  await shop.tap();await page.getByText(/Lonelle is away until 6:00 AM/).waitFor();
  await page.getByRole("button",{name:"Okay",exact:true}).tap();
  await clock("2026-11-28T06:00:00Z");
  await lonelle.tap();await page.getByText("Hi there explorer!",{exact:false}).waitFor();
  await page.getByRole("button",{name:"Later",exact:true}).tap();assert.equal(writes.length,0);
  await lonelle.tap();await page.getByRole("button",{name:"Continue",exact:true}).tap();
  await page.getByText("I have lost my scarf",{exact:false}).waitFor();
  await page.getByRole("button",{name:"Continue",exact:true}).tap();
  hasScarf=true;await page.reload({waitUntil:"domcontentloaded"});
  await shop.waitFor();await shop.tap();
  await page.getByText("Oh, you found it! Wonderful.",{exact:true}).waitFor();
  await clock("2026-11-28T19:00:00Z");
  await page.getByTestId("world-npc-away-message").waitFor();
  await page.getByTestId("lonelle-quest-dialogue").waitFor({state:"hidden"});
  assert.equal(stage,"finding");assert.equal(hasScarf,true,"scarf survives the night");
  await clock("2026-11-29T06:00:00Z");
  await page.getByText("Oh, you found it! Wonderful.",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Give Lonelle her scarf",exact:true}).tap();
  await page.getByText("Let me give you this in return",{exact:false}).waitFor();
  await page.getByRole("button",{name:"Continue",exact:true}).tap();
  await page.getByRole("heading",{name:"Received Firefly Cluster"}).waitFor();
  await page.getByRole("button",{name:"Continue",exact:true}).tap();
  const hint=page.getByTestId("lonelle-shop-guide-hint");
  await hint.getByText(/Click Select Pet/).waitFor();
  await clock("2026-11-29T19:00:00Z");
  await hint.waitFor({state:"hidden"});
  assert.equal(await page.getByTestId("world-costume-select-pet").count(),0);
  assert.equal(stage,"tour","reward is not granted again overnight");
  await clock("2026-11-30T06:00:00Z");
  await hint.getByText(/Click Select Pet/).waitFor();
  await page.getByTestId("world-costume-select-pet").tap();
  await hint.getByText(/Choose your first pet/).waitFor();
  await page.getByTestId("world-costume-pet-pet-a").tap();
  for(const message of [/head adornments/,/left-hand/,/right-hand adornment/]){
    await hint.getByText(message).waitFor();
    await page.getByTestId("lonelle-shop-guide").tap({position:{x:20,y:400}});
  }
  await hint.getByText(/Click the right-hand slot/).waitFor();
  await page.getByTestId("slot-costume-3").tap();
  await hint.getByText(/Click your Firefly Cluster/).waitFor();
  await page.getByTestId("bag-costume-firefly").tap();
  await hint.getByText(/pair your pet up/).waitFor();
  await page.getByTestId("lonelle-shop-guide").tap({position:{x:20,y:400}});
  await page.getByText(/Thank you again for the help/).waitFor();
  await page.getByRole("button",{name:"Finish",exact:true}).tap();
  await page.getByTestId("lonelle-quest-dialogue").waitFor({state:"hidden"});
  assert.equal(stage,"complete");assert.equal(await page.getByTestId("player-new-world-building").count(),1);
  assert.deepEqual(writes,["start","give","continue","equip","finish"]);
  assert.deepEqual(errors,[]);
  console.log("Lost Scarf mobile quest smoke passed.");
}finally{await browser?.close();await server.close();}
