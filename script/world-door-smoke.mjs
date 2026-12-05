import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";
import sharp from "sharp";

const moduleId="/__world-door-fixture.tsx";
const fixture=`
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {TooltipProvider} from "@/components/ui/tooltip";
import {getQueryFn} from "@/lib/queryClient";
import StagePageSurface from "@/components/StagePageSurface";
import WorldSceneEditorPage from "@/pages/WorldSceneEditorPage";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import "@/index.css";
const qc=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"returnNull"}),retry:false,refetchOnWindowFocus:false}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}><TooltipProvider>
{location.search.includes("admin")?<WorldSceneEditorPage worldId="swamp"/>:<StagePageSurface><WorldScenePlayerPage worldId="swamp" userId="fixture-player"/></StagePageSurface>}
</TooltipProvider></QueryClientProvider>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4297,strictPort:true},plugins:[{
  name:"world-door-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await s.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:fixed;inset:0;overflow:hidden;isolation:isolate"><div id="root" style="position:absolute;inset:0;z-index:15"></div><div id="game-viewport-page" style="position:absolute;inset:0;z-index:20;pointer-events:none"></div><div id="game-viewport-hud" style="position:absolute;inset:0;z-index:40;pointer-events:none"></div></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
const id=n=>"d0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const art=(w,h,color)=>"data:image/svg+xml;base64,"+Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`).toString("base64");
const cabin=art(240,240,"#8c6639"), room=art(480,800,"#345b39");
const roomImage="/api/media/"+id(4);
const png=await sharp({create:{width:400,height:640,channels:4,background:"#556b9e"}}).png().toBuffer();
const avatar={created:true,base:{id:"base",name:"Masc",parts:["head","top","left_arm","right_arm","left_leg","right_leg","left_foot","right_foot"].map((partType,i)=>({partType,imageUrl:cabin,xPct:50+(i%3-1)*7,yPct:20+i*8,widthPct:22,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:i}))},equipped:[],equippedArmor:[],ownedClothing:[],unavailableEquipmentSlots:[],revision:1};
await server.listen();
const isWebKit=process.env.WORLD_TOUCH_BROWSER==="webkit";
const browser=await (isWebKit?webkit:chromium).launch({headless:true,...(!isWebKit&&process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try {
  for(const [width,height] of [[390,844],[834,1194]]){
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(15000);
    const base={worldId:"swamp",assetId:null,npcId:null,effectType:null,kind:"effect",effectColor:null,terrainKey:null,xPct:.5,yPct:.5,size:100,flipped:false,rotation:0,layer:0,decorEffects:[],isWaterSource:false,decorSurface:"barrier",isShop:false,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[],interiorDarkness:0,interiorNightDarkness:null};
    const building={...base,id:id(1),kind:"building",assetId:id(2),yPct:.44,size:240};
    const scene={groundLevel:1,groundTheme:"swamp",entryPoint:{xPct:.5,yPct:.5},assets:[{id:id(2),worldId:"swamp",kind:"building",name:"Willow Cabin",imageUrl:cabin,interiorImageUrl:room}],placements:[building],interiorItems:[],npcs:[],linkedPages:[]};
    let roomSettings={revision:0,buttons:[]};
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/api/**",async route=>{
      const req=route.request(),path=new URL(req.url()).pathname,method=req.method();
      if(path===roomImage)return route.fulfill({contentType:"image/png",body:png});
      if(path.endsWith("/draft"))return route.fulfill({json:{worldId:"swamp",groundLevel:1,groundTheme:"swamp",hasSavedDraft:true,updatedAt:null}});
      if(path.endsWith("/scene")||path.endsWith("/player-scene"))return route.fulfill({json:scene});
      if(path==="/api/player-avatar")return route.fulfill({json:avatar});
      if(path==="/api/world/swamp/locations")return route.fulfill({json:[{id:"fixture-pond",worldId:"swamp",type:"fishing",isShop:false,name:"Bayou Fishing",bgUrl:room}]});
      if(path==="/api/auth/me")return route.fulfill({json:{id:"fixture-player",coins:100,timeZone:"UTC"}});
      if(path.endsWith("/exploration-combat"))return route.fulfill({json:{enemies:{},chests:[]}});
      if(path.endsWith("/bank"))return route.fulfill({json:null});
      if(path.endsWith("/buttons")){
        if(method==="PUT"){
          const data=req.postDataJSON();assert.equal(data.revision,roomSettings.revision);
          roomSettings={...roomSettings,...data,revision:roomSettings.revision+1};
          Object.assign(building,{roomPurpose:roomSettings.roomPurpose,miniGameActivity:roomSettings.miniGameActivity});
        }
        return route.fulfill({json:roomSettings});
      }
      if(path.endsWith("/placements")&&method==="POST"){
        const data=req.postDataJSON();assert.equal(data.doorBuildingId,building.id);assert.equal(data.attachedDoor,true);
        const row={...base,...data,id:id(3),effectType:"scene_attached_door:"+data.doorBuildingId};scene.placements.push(row);
        return route.fulfill({status:201,json:row});
      }
      if(path.endsWith("/placements/"+building.id)&&method==="PATCH"){
        Object.assign(building,req.postDataJSON());return route.fulfill({json:building});
      }
      if(path.endsWith("/placements/"+id(3))&&method==="PATCH"){
        const row=scene.placements.find(p=>p.id===id(3));Object.assign(row,req.postDataJSON());return route.fulfill({json:row});
      }
      if(path.endsWith("/interior-items")&&method==="POST"){
        const data=req.postDataJSON();assert.equal(data.roomDoor,true);assert.equal(data.buildingId,building.id);
        const row={...base,...data,id:id(5),effectType:"scene_room_door:"};scene.interiorItems.push(row);
        return route.fulfill({status:201,json:row});
      }
      if(path.endsWith("/interior-items/"+id(5))&&method==="PATCH"){
        const body=req.postDataJSON(),row=scene.interiorItems[0];
        if(body.roomImageData){assert.match(body.roomImageData,/^data:image\//);row.effectType="scene_room_door:"+roomImage;}
        else Object.assign(row,body);
        return route.fulfill({json:row});
      }
      return route.fulfill({json:[]});
    });
    const goto=mode=>page.goto("http://127.0.0.1:4297/"+mode);
    const drag=async(el,dx,dy)=>{
      await el.scrollIntoViewIfNeeded();
      const b=await el.boundingBox();assert.ok(b);
      const x=b.x+b.width/2,y=b.y+b.height/2;
      if (!isWebKit) {
        const cdp=await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
        for(let i=1;i<=8;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+dx*i/8,y:y+dy*i/8}]});
        await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
        await cdp.detach();
      } else {
        await page.mouse.move(x,y);await page.mouse.down();
        await page.mouse.move(x+dx,y+dy,{steps:8});await page.mouse.up();
      }
    };
    await goto("?admin");
    const toolbar=page.getByTestId("world-editor-toggle-tools");
    await toolbar.waitFor();
    assert.equal(await page.getByRole("button",{name:"+ Building",exact:true}).count(),1);
    assert.equal(await page.getByTestId("button-world-add-door").count(),0);
    await toolbar.tap();
    assert.equal(await toolbar.getAttribute("aria-expanded"),"false");
    assert.equal(await page.getByRole("button",{name:"+ Building",exact:true}).count(),0);
    await toolbar.tap();
    assert.equal(await toolbar.getAttribute("aria-expanded"),"true");
    await toolbar.tap();
    const facade=page.getByTestId("world-scene-placement-"+building.id);
    await facade.press("Enter");
    await page.getByRole("button",{name:"Edit selected object details"}).click();
    await page.getByTestId("world-edit-building-doors").locator("summary").click();
    await page.getByRole("button",{name:"+ Add door",exact:true}).click();
    const door=page.getByTestId("world-building-door-"+id(3));
    await door.waitFor();
    assert.equal(await page.getByTestId("world-scene-placement-"+id(3)).count(),0,"door is not independent scenery");
    const before=scene.placements[1].yPct;
    const moved=page.waitForResponse(r=>r.url().endsWith("/placements/"+id(3))&&r.request().method()==="PATCH");
    await drag(door,0,35);await moved;assert.ok(scene.placements[1].yPct>before);
    await page.getByRole("button",{name:"Increase door size"}).click();
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-building-door-editor"]')?.textContent.includes("Door size 22%"));
    assert.ok(scene.placements[1].yPct<=.89);
    await page.getByRole("button",{name:"Close editor"}).click();
    await facade.getByTestId("world-editor-door-area").waitFor();
    const localFit={xPct:scene.placements[1].xPct,yPct:scene.placements[1].yPct,size:scene.placements[1].size};
    await page.getByRole("button",{name:"Increase selected object size"}).click();
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-scene-selected-controls"]')?.textContent.includes("Size 260"));
    await page.getByRole("button",{name:"Flip",exact:true}).click();
    await page.getByRole("button",{name:"Rotate selected artwork right 5 degrees"}).click();
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-scene-rotation-angle"]')?.textContent==="5°");
    assert.deepEqual({xPct:scene.placements[1].xPct,yPct:scene.placements[1].yPct,size:scene.placements[1].size},localFit,"parent transform preserves local fit");
    await page.getByRole("button",{name:"Reset selected artwork rotation"}).click();
    await page.getByRole("button",{name:"Flip",exact:true}).click();
    await page.getByRole("button",{name:"Deselect world object"}).click();
    await toolbar.waitFor();
    assert.equal(await toolbar.getAttribute("aria-expanded"),"false","toolbar remains hidden after looking at a building");
    await toolbar.tap();
    await facade.press("Enter");
    await page.getByRole("button",{name:"Enter Building"}).click();
    await page.getByTestId("button-world-add-room").click();
    await page.getByTestId("world-editor-room-door").waitFor();
    await page.getByRole("button",{name:"Edit selected object details"}).click();
    await page.getByLabel("Upload room image").setInputFiles({name:"room.png",mimeType:"image/png",buffer:png});
    await page.getByAltText("Uploaded room preview").waitFor();
    assert.equal(scene.interiorItems[0].effectType,"scene_room_door:"+roomImage);
    // Place the foundation exactly over the saved outdoor doorway; spawn just
    // below it so the same stored door is walked into, never clicked.
    const savedDoor=scene.placements[1];
    building.rotation=0;building.flipped=false;
    const doorCenter={xPct:building.xPct+(savedDoor.xPct-.5)*building.size/1800,yPct:building.yPct+(savedDoor.yPct-.5)*building.size/2700};
    scene.entryPoint={xPct:doorCenter.xPct,yPct:doorCenter.yPct+(savedDoor.size*building.size/2000+50)/2700};
    await goto("?player");
    const actor=page.getByTestId("player-world-avatar");
    await actor.waitFor({state:"visible"});
    await page.getByTestId("new-world-loading-swamp").waitFor({state:"hidden"});
    assert.equal(await page.getByTestId("player-new-world-object-"+savedDoor.id).count(),0);
    const x=Math.round(width*.22),y=Math.round(height*.64);
    const startWalk=async(dy)=>{
      await page.mouse.move(x,y);await page.mouse.down();
      await page.getByTestId("floating-joystick").waitFor({state:"visible"});
      await page.mouse.move(x,y+dy,{steps:4});
    };
    await startWalk(-42);
    await page.getByTestId("player-new-world-building").waitFor();
    await page.mouse.up();
    const roomHotspot=page.getByTestId("player-room-door-"+id(5));
    await roomHotspot.waitFor();
    assert.equal(await roomHotspot.evaluate(el=>getComputedStyle(el).backgroundColor),"rgba(0, 0, 0, 0)");
    await roomHotspot.tap();
    await page.getByRole("button",{name:"Leave room"}).waitFor();
    await page.waitForFunction(url=>Array.from(document.querySelectorAll('[data-testid="player-new-world-interior"] img')).some(img=>img.getAttribute("src")===url&&img.complete),roomImage);
    await page.getByRole("button",{name:"Leave room"}).tap();
    await roomHotspot.waitFor();
    assert.equal(await page.getByRole("button",{name:"Leave building"}).count(),1);
    await page.getByRole("button",{name:"Leave building"}).tap();
    await actor.waitFor({state:"visible"});
    await startWalk(42);await page.waitForTimeout(420);await page.mouse.up();
    assert.equal(await page.getByTestId("player-new-world-building").count(),0,"walking away does not reopen the room");
    await startWalk(-42);await page.getByTestId("player-new-world-building").waitFor();await page.mouse.up();
    // The same facade can instead link an activity without interior art.
    if(width===390){
      scene.assets[0].interiorImageUrl=null;
      scene.interiorItems=[];
      scene.placements=[building];
      await goto("?admin");
      await facade.press("Enter");
      await page.getByRole("button",{name:"Edit selected object details"}).click();
      await page.getByTestId("world-edit-building-doors").locator("summary").click();
      const add=page.getByRole("button",{name:"+ Add door",exact:true});
      assert.equal(await add.isEnabled(),false);
      await page.getByRole("checkbox",{name:"Mini Game",exact:true}).click();
      await page.getByTestId("world-mini-game-activity").selectOption("mixing-tree");
      await page.waitForFunction(()=>!document.querySelector('[data-testid="world-building-door-editor"] button')?.disabled);
      await add.click();
      await page.getByTestId("world-building-door-"+id(3)).waitFor();
      assert.equal(scene.placements.length,2);
      assert.equal(building.miniGameActivity,"mixing-tree");
      const fit=scene.placements[1];
      scene.entryPoint={xPct:building.xPct+(fit.xPct-.5)*building.size/1800,yPct:building.yPct+(fit.yPct-.5)*building.size/2700+(fit.size*building.size/2000+50)/2700};
      await goto("?player");
      await actor.waitFor({state:"visible"});
      await page.getByTestId("new-world-loading-swamp").waitFor({state:"hidden"});
      await startWalk(-42);
      await page.waitForURL(url=>url.pathname==="/world/swamp"&&url.searchParams.has("legacyLocationId"));
      await page.mouse.up();
      assert.equal(await page.getByTestId("player-new-world-building").count(),0);
      await goto("?admin");
      await facade.press("Enter");
      await page.getByRole("button",{name:"Edit selected object details"}).click();
      await page.getByTestId("world-mini-game-activity").selectOption("fishing-spot");
      await page.waitForFunction(()=>document.querySelector('[data-testid="world-mini-game-activity"]')?.value==="fishing-spot");
      assert.equal(building.miniGameActivity,"fishing-spot");
      assert.equal(scene.placements.length,2,"changing an activity keeps the same door");
      await goto("?player");
      await actor.waitFor({state:"visible"});
      await page.getByTestId("new-world-loading-swamp").waitFor({state:"hidden"});
      await startWalk(-42);
      await page.getByRole("dialog",{name:"Elysian Bayou fishing",exact:true}).waitFor();
      await page.mouse.up();
      assert.equal(await page.getByTestId("player-new-world-building").count(),0);
      console.log("PASS Mini Game settings, no-artwork door fitting, and walking into Mixing Tree and Fishing activities");
    }
    assert.deepEqual(errors,[]);
    console.log("PASS collapsible toolbar, attached door fitting, inherited transform, invisible entrance, room upload, exit and re-entry",width,height);
    await page.close();
  }
} finally {await browser.close();await server.close();}
