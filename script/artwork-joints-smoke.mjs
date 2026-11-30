import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";

// Real admin editor surfaces, mocked catalog/settings only. No game database.
const fixtureId="/__artwork-joints.tsx";
const fixture=`
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {getQueryFn} from "@/lib/queryClient";
import AnimatedPlantAdminPanel from "@/components/AnimatedPlantAdminPanel";
import FishingAdminPanel from "@/components/FishingAdminPanel";
import "@/index.css";
const q=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"throw"}),retry:false}}});
const kind=location.search.slice(1);
createRoot(document.getElementById("root")).render(<QueryClientProvider client={q}>{kind==="fish"?<FishingAdminPanel restrict="fish"/>:<AnimatedPlantAdminPanel kind={kind}/>}</QueryClientProvider>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4206,strictPort:true},plugins:[{
  name:"artwork-joints-fixture",resolveId:id=>id===fixtureId?id:null,load:id=>id===fixtureId?fixture:null,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html")) return next();
    res.setHeader("Content-Type","text/html");
    res.end(await s.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root" style="position:fixed;inset:0;overflow:auto"></div><script type="module" src="'+fixtureId+'"></script></body></html>'));
  });}
}]});
const artwork='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect x="10" y="10" width="80" height="80" rx="26" fill="#857d50"/></svg>';
const imageUrl="data:image/svg+xml;base64,"+Buffer.from(artwork).toString("base64");
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),
  args:["--no-sandbox","--disable-dev-shm-usage",...(process.env.CHROMIUM_SINGLE_PROCESS?["--disable-gpu","--single-process"]:[])]});
await server.listen();
try{
  for(const kind of (process.env.ARTWORK_JOINT_KIND?[process.env.ARTWORK_JOINT_KIND]:["bird","insect","fish"])){
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    try{
      const page=await context.newPage(),bodyId=randomUUID(),childId=randomUUID(),id=randomUUID();
      const childPart=kind==="bird"?"leftWingDown":kind==="insect"?"leftWing":"tail";
      let scenery={id,name:"Rig Fixture",revision:0,aspect:1,variant:"flying",layers:[
        {id:bodyId,part:"body",view:"front",x:.5,y:.5,width:1,height:1,pivotX:.5,pivotY:.5},
        {id:childId,part:childPart,view:"front",x:.5,y:.5,width:1,height:1,pivotX:.5,pivotY:.5},
      ]};
      let fish=[{id:bodyId,fishItemId:id,partType:"body",posX:0,posY:0,width:500,height:500,zIndex:2,imageUrl},
        {id:childId,fishItemId:id,partType:childPart,posX:0,posY:0,width:500,height:500,zIndex:1,imageUrl}];
      const root="/api/admin/animated-"+(kind==="bird"?"birds":"insects"),errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      await page.route("**/api/**",async route=>{
        const req=route.request(),path=new URL(req.url()).pathname;
        if(path.includes("/artwork/"))return route.fulfill({contentType:"image/svg+xml",body:artwork});
        if(path===root)return route.fulfill({json:[scenery]});
        if(path===root+"/"+id)return route.fulfill({json:scenery});
        if(path===root+"/"+id+"/layers"&&req.method()==="PUT"){
          scenery={...scenery,revision:scenery.revision+1,layers:req.postDataJSON().layers};return route.fulfill({json:scenery});
        }
        if(path==="/api/admin/shop-items-all")return route.fulfill({json:[{id,name:"Rig Fixture",type:"fishing",fishingType:"fish",imageUrl,starRarity:1}]});
        if(path==="/api/admin/fish-parts/"+id)return route.fulfill({json:fish});
        if(path==="/api/admin/fish-parts/"+childId+"/joint"){
          fish=fish.map(p=>p.id===childId?{...p,...req.postDataJSON()}:p);return route.fulfill({json:fish[1]});
        }
        return route.fulfill({json:[]});
      });
      await page.goto("http://127.0.0.1:4206/?"+kind);
      if(kind==="fish"){
        await page.getByTestId("button-parts-"+id).tap();
        await page.getByLabel("Edit saved fish part").selectOption(childId);
      }else{
        await page.getByRole("button",{name:"Add Parts",exact:true}).tap();
        await page.getByTestId("saved-"+kind+"-layer").nth(1).getByRole("button",{name:"Edit",exact:true}).tap();
      }
      await page.getByRole("button",{name:"Move Joint",exact:true}).tap();
      const handle=page.getByTestId("artwork-joint-handle");
      await page.getByLabel("Connect joint to").selectOption(bodyId);
      await handle.scrollIntoViewIfNeeded();
      await handle.waitFor({state:"visible"});
      await page.waitForFunction(()=>!document.querySelector('[data-testid="artwork-joint-handle"]')?.disabled);
      const box=await handle.boundingBox();
      assert.ok(box);
      const cx=box.x+box.width/2,cy=box.y+box.height/2;
      assert.ok(await handle.evaluate(el=>el.contains(document.elementFromPoint(el.getBoundingClientRect().x+el.offsetWidth/2,el.getBoundingClientRect().y+el.offsetHeight/2))));
      await page.mouse.move(cx,cy);await page.mouse.down();
      await page.mouse.move(cx+34,cy+27,{steps:8});await page.mouse.up();
      if(kind!=="fish")await page.getByRole("button",{name:"Save Layer",exact:true}).tap();
      await page.waitForTimeout(200);
      const saved=kind==="fish"?fish[1]:scenery.layers[1];
      assert.equal(saved.jointParentId,bodyId);
      assert.ok(saved.pivotX>(kind==="fish"?.15:.5)&&saved.pivotY>.5);
      assert.deepEqual(errors,[]);
      console.log(kind+": visible direct joint drag and saved parent connection passed");
    }finally{await context.close();}
  }
}finally{await browser.close();await server.close();}
