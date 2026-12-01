import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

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
const birdBodyArtwork=artwork.replace("#857d50","#23864b");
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
      if(kind==="bird"){
        const pose=(part,view="front")=>({id:randomUUID(),part,view,x:.5,y:.5,width:1,height:1,pivotX:.5,pivotY:.5});
        scenery.layers.push(pose("leftWingUp"),pose("rightWingUp"),pose("rightWingDown"),
          pose("body","side"),pose("backWingUp","side"),pose("backWingDown","side"),
          pose("frontWingUp","side"),pose("frontWingDown","side"));
      }
      let fish=[{id:bodyId,fishItemId:id,partType:"body",posX:0,posY:0,width:500,height:500,zIndex:2,imageUrl},
        {id:childId,fishItemId:id,partType:childPart,posX:0,posY:0,width:500,height:500,zIndex:1,imageUrl}];
      const root="/api/admin/animated-"+(kind==="bird"?"birds":"insects"),errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      await page.route("**/api/**",async route=>{
        const req=route.request(),path=new URL(req.url()).pathname;
        if(path.includes("/artwork/"))return route.fulfill({contentType:"image/svg+xml",body:
          kind==="bird"&&scenery.layers.some(layer=>layer.part==="body"&&path.endsWith("/"+layer.id))?birdBodyArtwork:artwork});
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
      const birdPose=async(view,pose,animated=false)=>{
        const rig=page.getByTestId("animated-bird-artwork");
        if(animated){
          await rig.evaluate(async el=>{
            const frames=el.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith("bird-idle-")||a.animationName==="bird-front-stretch");
            for(const frame of frames)frame.pause();
            await Promise.all(frames.map(frame=>frame.ready));
            for(const frame of frames)frame.currentTime=frame.effect.getTiming().duration*.12;
          });
        }
        const layers=await rig.evaluate(el=>{
          const parent=el.querySelector("[data-bird-rig]");
          return Object.fromEntries([...parent.querySelectorAll("[data-bird-part]")].map(img=>{
            let plane=img;
            while(plane.parentElement!==parent)plane=plane.parentElement;
            return [img.dataset.birdPart,{depth:Number(getComputedStyle(plane).zIndex),opacity:Number(getComputedStyle(img).opacity)}];
          }));
        });
        if(view==="front"){
          for(const side of ["left","right"]){
            if(pose==="up"||animated)assert.ok(layers[side+"WingUp"].depth<layers.body.depth);
            if(pose==="down"||animated)assert.ok(layers[side+"WingDown"].depth>layers.body.depth);
            if(animated)assert.ok(layers[side+"WingUp"].opacity>.99&&layers[side+"WingDown"].opacity<.01);
          }
          // Real rendered overlap, not just z-index: both up wings have
          // opaque pixels over the chest, but the green body must cover them.
          if(pose==="up"){
            await rig.locator("[data-bird-part]").evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
            const {data,info}=await sharp(await rig.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true});
            const pixel=(Math.floor(info.height/2)*info.width+Math.floor(info.width/2))*info.channels;
            assert.ok(data[pixel+1]>data[pixel]*2&&data[pixel+1]>data[pixel+2]*1.5,"body visually occludes raised front wings");
          }
        }else{
          const suffix=pose==="up"?"Up":"Down";
          assert.ok(layers["backWing"+suffix].depth<layers.body.depth&&layers["frontWing"+suffix].depth>layers.body.depth);
        }
        // Restore the real running preview before switching its motion mode.
        if(animated)await rig.evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>a.play()));
      };
      const flightFrames=async(view,expectSymmetry=true)=>{
        const rig=page.getByTestId("animated-bird-artwork");
        assert.equal(await rig.getAttribute("data-bird-motion"),"flight");
        if(view==="front")await page.waitForFunction(()=>{
          const rig=document.querySelector('[data-bird-motion="flight"][data-bird-view="front"]');
          if(!rig)return false;
          const open=[...rig.querySelectorAll('[data-bird-part$="WingUp"]')],folded=[...rig.querySelectorAll('[data-bird-part$="WingDown"]')];
          return open.length===2&&folded.length===2&&open.every(img=>getComputedStyle(img).opacity==="1"&&img.getAnimations().some(a=>a.animationName==="bird-front-flap"))&&folded.every(img=>{const style=getComputedStyle(img);return style.display==="none"&&style.opacity==="0"&&style.animationName==="none";});
        });
        if(view==="side")await page.waitForFunction(()=>{
          const rig=document.querySelector('[data-bird-motion="flight"][data-bird-view="side"]');
          const wings=rig?[...rig.querySelectorAll('[data-bird-part$="WingUp"],[data-bird-part$="WingDown"]')]:[];
          return wings.length===4&&wings.every(img=>img.getAnimations().filter(a=>a.animationName?.startsWith("bird-flight-")).length===2);
        });
        const frames=await rig.evaluate(async(el,view)=>{
          const names=view==="front"?["leftWing","rightWing"]:["backWing","frontWing"];
          const getWings=()=>names.map(name=>[el.querySelector(`[data-bird-part="${name}Up"]`),el.querySelector(`[data-bird-part="${name}Down"]`)]);
          const animations=getWings().flat().flatMap(img=>img.getAnimations()).filter(a=>view==="front"?a.animationName==="bird-front-flap":a.animationName?.startsWith("bird-flight-"));
          if(animations.length!==(view==="front"?2:8))throw Error("Missing expected flight animations: "+animations.map(a=>a.animationName).join(", "));
          // Observe a complete real-time cycle. Seeking paused CSSAnimation
          // objects after the admin changes pose can sample stale compositor
          // state if React has replaced a preview layer. The public world
          // smoke separately checks the precise keyframe phases.
          const duration=Math.max(...animations.map(a=>Number(a.effect.getTiming().duration)));
          const samples=[],start=performance.now();
          do {
            await new Promise(resolve=>requestAnimationFrame(resolve));
            samples.push(getWings().map(([up,down])=>{
              const u=getComputedStyle(up),d=getComputedStyle(down);
              const matrix=new DOMMatrix(u.transform);
              return {open:Number(u.opacity),folded:Number(d.opacity),hidden:d.display==="none",foldedAnimation:d.animationName,angle:Math.atan2(matrix.m12,matrix.m11)};
            }));
          } while(performance.now()-start<duration*1.1);
          return samples;
        },view);
        assert.ok(frames.length>=12,"observed a complete live wing cycle");
        if(view==="front"){
          assert.ok(frames.flat().every(f=>f.open===1&&f.folded===0&&f.hidden&&f.foldedAnimation==="none"),"folded front art never appears in flight");
          for(let side=0;side<2;side++){
            const angles=frames.map(f=>f[side].angle);
            assert.ok(Math.max(...angles)>.05&&Math.min(...angles)<-.05,"open art rotates through up and down strokes: "+JSON.stringify({min:Math.min(...angles),max:Math.max(...angles)}));
          }
          assert.ok(frames.every(f=>f[0].angle*f[1].angle<=.001),"front wings flap in opposite directions");
          if(expectSymmetry)assert.ok(frames.every(f=>Math.abs(f[0].angle+f[1].angle)<.001),"default joints flap symmetrically");
        }else{
          assert.ok(frames.flat().every(f=>!f.hidden&&[f.open,f.folded].every(v=>v===0||v===1)&&f.open+f.folded===1),"side wing frame handoffs never crossfade");
          assert.ok(frames.some(f=>f.every(w=>w.open<.01&&w.folded>.99))&&frames.some(f=>f.every(w=>w.open>.99&&w.folded<.01)),"side flight displays both fully open and folded wing frames");
        }
      };
      if(kind==="fish"){        await page.getByTestId("button-parts-"+id).tap();
        await page.getByLabel("Edit saved fish part").selectOption(childId);
      }else{
        await page.getByRole("button",{name:"Add Parts",exact:true}).tap();
        if(kind==="bird"){
          await birdPose("front","down");
          await page.getByRole("button",{name:"Open Wings",exact:true}).tap();
          await birdPose("front","up");
          await page.getByRole("button",{name:"Preview motion",exact:true}).tap();
          await birdPose("front","up",true);
          await page.getByRole("button",{name:"Flying",exact:true}).tap();
          await flightFrames("front");
          await page.emulateMedia({reducedMotion:"reduce"});
          const reduced=await page.getByTestId("animated-bird-artwork").locator('[data-bird-part="leftWingUp"],[data-bird-part="leftWingDown"]').evaluateAll(imgs=>imgs.map(img=>[img.dataset.birdPart,getComputedStyle(img).opacity,getComputedStyle(img).animationName]));
          assert.deepEqual(Object.fromEntries(reduced.map(([name,opacity,animation])=>[name,[opacity,animation]])),{leftWingDown:["0","none"],leftWingUp:["1","none"]});
          await page.emulateMedia({reducedMotion:"no-preference"});
          await page.getByRole("button",{name:"Perched & Stretch",exact:true}).tap();
          await page.getByRole("button",{name:"Preview motion",exact:true}).tap();
          await page.getByRole("tab",{name:"Side Flying Parts"}).tap();
          await birdPose("side","up");
          await page.getByRole("button",{name:"Preview motion",exact:true}).tap();
          await flightFrames("side");
          await page.getByRole("button",{name:"Preview motion",exact:true}).tap();
          await page.getByRole("tab",{name:"Front Facing Parts"}).tap();
          await page.getByRole("button",{name:"Perched Wings",exact:true}).tap();
        }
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
      const marker=handle.getByTestId("artwork-joint-marker");
      const markerGeometry=await marker.evaluate(el=>{
        const visual=el.getBoundingClientRect(),target=el.parentElement.getBoundingClientRect();
        const center=el.firstElementChild.getBoundingClientRect();
        return {width:visual.width,height:visual.height,targetWidth:target.width,targetHeight:target.height,
          background:getComputedStyle(el).backgroundColor,
          centered:Math.abs(visual.x+visual.width/2-target.x-target.width/2)<.5 &&
            Math.abs(visual.y+visual.height/2-target.y-target.height/2)<.5,
          pinpoint:center.width};
      });
      assert.equal(markerGeometry.width,12,"small unobtrusive joint ring");
      assert.equal(markerGeometry.height,12);
      assert.ok(markerGeometry.targetWidth>=40&&markerGeometry.targetHeight>=40,"large invisible touch target");
      assert.equal(markerGeometry.background,"rgba(0, 0, 0, 0)","underlying artwork stays visible");
      assert.equal(markerGeometry.pinpoint,2,"precise center dot");
      assert.ok(markerGeometry.centered,"visible joint centered in the hit region");
      const cx=box.x+box.width/2,cy=box.y+box.height/2;
      assert.ok(await handle.evaluate(el=>el.contains(document.elementFromPoint(el.getBoundingClientRect().x+el.offsetWidth/2,el.getBoundingClientRect().y+el.offsetHeight/2))));
      // Start outside the tiny ring but still within the invisible hit target.
      await page.mouse.move(cx+14,cy);await page.mouse.down();
      await page.mouse.move(cx+48,cy+27,{steps:8});await page.mouse.up();
      if(kind!=="fish")await page.getByRole("button",{name:"Save Layer",exact:true}).tap();
      await page.waitForTimeout(200);
      const saved=kind==="fish"?fish[1]:scenery.layers[1];
      assert.equal(saved.jointParentId,bodyId);
      assert.ok(saved.pivotX>(kind==="fish"?.15:.5)&&saved.pivotY>.5);
      if(kind==="bird"){
        // After an explicit joint is saved, the renderer uses a different
        // full-canvas wrapper. Both raised planes still belong behind body.
        await page.getByRole("button",{name:"Open Wings",exact:true}).tap();
        await birdPose("front","up");
        await page.getByRole("button",{name:"Preview motion",exact:true}).tap();
        await birdPose("front","up",true);
        await page.getByRole("button",{name:"Flying",exact:true}).tap();
        await flightFrames("front",false);
        console.log("bird: front open-only flight, perched stretch, side pose cycle, reduced motion and explicit-joint layering passed");
      }
      assert.deepEqual(errors,[]);
      console.log(kind+": visible direct joint drag and saved parent connection passed");
    }finally{await context.close();}
  }
}finally{await browser.close();await server.close();}
