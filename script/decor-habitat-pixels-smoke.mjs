import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";
import sharp from "sharp";

// Render the real decor component against distinctive tank artwork. Test
// raster pixels, not only the declared clip-path (especially on Safari).
const entry={id:"fish",name:"Fish",imageUrl:"data:image/svg+xml;base64,"+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50" fill="#00ff00"/></svg>').toString("base64"),starRarity:1,facingDirection:"right",fishSwimZone:"full"};
const area=(id,x,y,width,height,fish=[],corners)=>({id,buildingId:null,groundLevel:1,x,y,width,height,fish,corners});
const placed=[{id:"one-fish",fishId:entry.id,x:.5,y:.5}];
const disjoint=[area("left",.05,.30,.25,.40,placed,[{x:.15,y:0},{x:1,y:.12},{x:.85,y:1},{x:0,y:.88}]),area("right",.70,.30,.25,.40)];
const overlapping=[area("left",.05,.20,.55,.60,placed),area("right",.40,.20,.55,.60)];
const fixture=`
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getQueryFn } from "@/lib/queryClient";
import { HomeSceneSizeEditor } from "@/components/HomeSceneSizeEditor";
import HomeTankDialog, { HomeTankButton } from "@/components/HomeTankDialog";
import DecorSwimFish from "@/components/DecorSwimFish";
import "@/index.css";
const setups=${JSON.stringify([{id:"disjoint",areas:disjoint,size:400,flipped:false},{id:"flipped",areas:disjoint,size:240,flipped:true},{id:"overlap",areas:overlapping,size:300,flipped:false}])};
const params=new URLSearchParams(location.search);
const fish=${JSON.stringify(entry)};
const decorSwim={swimAreas:setups[0].areas,swimFish:[fish]};
const qc=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"throw"}),retry:false}}});
function HomePreview() {
  const [open,setOpen]=useState(false);
  if(params.has("admin")) return <HomeSceneSizeEditor itemLabel="Decor" item={{
    id:"tank-catalog",name:"Forest Tank",price:0,imageUrl:fish.imageUrl,homeSceneSize:150,homeEffect:"lamp_light",decorSwim
  }} onSave={(...values)=>{window.savedDecor=values;}} saving={false} onClose={()=>{}}/>;
  return <><HomeTankButton name="Forest Tank" onOpen={()=>setOpen(true)}/>
    {open&&<HomeTankDialog placementId="tank-1" name="Forest Tank" imageUrl={fish.imageUrl} scene={decorSwim}
      flipped={false} capacity={1} onClose={()=>setOpen(false)}/>}</>;
}
const root=createRoot(document.getElementById("root"));
if(params.has("tank")||params.has("admin")) root.render(<QueryClientProvider client={qc}><HomePreview/></QueryClientProvider>);
else root.render(<div style={{display:"flex",flexWrap:"wrap",gap:12,padding:12}}>{setups.map(({id,areas,size,flipped})=>
  <div key={id} data-testid={id} style={{position:"relative",width:size,height:size,background:"linear-gradient(to right,#224466 30%,#996633 30%,#996633 70%,#224466 70%)"}}>
    <DecorSwimFish scene={{swimAreas:areas,swimFish:[${JSON.stringify(entry)}]}} size={size} flipped={flipped}/>
  </div>)}</div>);
`;
const id="/__decor-habitat-pixels.tsx";
const server=await createServer({server:{host:"127.0.0.1",port:4198,strictPort:true},plugins:[{
  name:"decor-habitat-pixels",resolveId:source=>source===id?source:null,load:source=>source===id?fixture:null,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await s.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:fixed;inset:0;overflow:auto"><div id="root"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none"></div></div><script type="module" src="'+id+'"></script></body></html>'));
  });}
}]});
await server.listen();
const engine=process.env.DECOR_SWIM_BROWSER==="webkit"?webkit:chromium;
let browser;
try {
  browser=await engine.launch({headless:true,...(engine===chromium&&process.env.CHROMIUM_EXECUTABLE_PATH
    ? {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]} : {})});
  const page=await browser.newPage({viewport:{width:1100,height:700},deviceScaleFactor:1});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:4198/fixture");
  const pixels=async(tank)=>{
    const {data,info}=await sharp(await tank.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const green=[];
    for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){
      const i=(y*info.width+x)*info.channels;
      if(data[i]<35&&data[i+1]>220&&data[i+2]<35)green.push({x:(x+.5)/info.width,y:(y+.5)/info.height});
    }
    return green;
  };
  for(const [label,flipped] of [["disjoint",false],["flipped",true],["overlap",false]]){
    const tank=page.getByTestId(label),track=tank.locator("[data-world-fish]");
    await track.waitFor();
    await track.locator("img").evaluate(img=>img.decode());
    assert.equal(await track.count(),1,"one fish, not one duplicate per window");
    // Capture representative frames with the full sprite in each visible
    // region, in the intervening hidden strip, and in overlapping water.
    const samples=await track.evaluate((el,flip)=>{
      const anim=el.getAnimations()[0],r=el.closest("[data-testid]").getBoundingClientRect();
      anim.pause();
      const duration=Number(anim.effect.getTiming().duration);
      return Array.from({length:129},(_,i)=>{
        const phase=i/129;anim.currentTime=phase*duration;
        const b=el.getBoundingClientRect();
        let left=(b.left-r.left)/r.width,right=(b.right-r.left)/r.width;
        if(flip)[left,right]=[1-right,1-left];
        return {phase,left,right};
      });
    },flipped);
    const check=async(sample,visible,region)=>{
      assert.ok(sample,label+" never visits "+region);
      await track.evaluate((el,phase)=>{
        const a=el.getAnimations()[0];
        a.currentTime=Number(a.effect.getTiming().duration)*phase;
      },sample.phase);
      const green=await pixels(tank);
      if(visible)assert.ok(green.length>30,label+" fish should be visible in "+region);
      else assert.equal(green.length,0,label+" fish must be hidden behind solid artwork");
      if(label!=="overlap")for(const p of green){
        const x=flipped?1-p.x:p.x;
        assert.ok(x<.305||x>.695,label+" fish pixels leak through the gap");
      }
    };
    if(label==="overlap"){
      await check(samples.find(s=>s.left>.405&&s.right<.595),true,"overlap (union, not a hole)");
    }else{
      await check(samples.find(s=>s.left>.055&&s.right<.295),true,"left window");
      await check(samples.find(s=>s.left>.305&&s.right<.695),false,"hidden gap");
      await check(samples.find(s=>s.left>.705&&s.right<.945),true,"right window");
    }
    console.log("PASS "+label+": actual fish pixels, shared traversal and union clipping");
  }
  await page.setViewportSize({width:390,height:844});
  const owned = [
    {id:"owned-a",inAquarium:false,aquariumSlot:"main",item:{name:"Minnow",imageUrl:entry.imageUrl}},
    {id:"owned-b",inAquarium:false,aquariumSlot:"main",item:{name:"Goby",imageUrl:entry.imageUrl}},
  ];
  const moves = [];
  await page.route("**/api/**",route=>{
    const request=route.request(),path=new URL(request.url()).pathname;
    if(path==="/api/fishing/inventory") return route.fulfill({json:owned});
    if(path==="/api/pet-house/decor/placed/tank-1/fish"&&request.method()==="PATCH"){
      const body=request.postDataJSON();
      moves.push(body);
      const fish=owned.find(record=>record.id===body.fishId);
      assert.ok(fish);
      fish.inAquarium=body.action==="add";
      fish.aquariumSlot=fish.inAquarium?"home-tank:tank-1":"main";
      return route.fulfill({json:{ok:true}});
    }
    return route.fulfill({json:[]});
  });
  await page.goto("http://127.0.0.1:4198/fixture?tank=1");
  await page.getByRole("button",{name:"Manage fish in Forest Tank"}).click();
  const aquarium=page.getByTestId("home-tank-dialog");
  const minnow=aquarium.getByRole("button",{name:"Bag fish: Minnow"});
  const tankDrop=aquarium.getByTestId("home-tank-drop");
  await minnow.dragTo(tankDrop);
  const housed=aquarium.getByRole("button",{name:"Tank fish: Minnow"});
  await housed.waitFor();
  assert.equal(await aquarium.getByRole("button",{name:"Bag fish: Goby"}).isDisabled(),true);
  await housed.dragTo(aquarium.getByTestId("home-tank-bag"));
  await minnow.waitFor();
  assert.deepEqual(moves,[{fishId:"owned-a",action:"add"},{fishId:"owned-a",action:"remove"}]);
  await minnow.click();
  await aquarium.getByRole("button",{name:"Move to tank"}).click();
  await housed.waitFor();
  await aquarium.getByRole("button",{name:"Close aquarium"}).click();
  await page.getByRole("button",{name:"Manage fish in Forest Tank"}).click();
  await housed.waitFor();
  if (engine===chromium) {
    const input=await page.context().newCDPSession(page);
    await input.send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
    const fingerDrag=async(source,target)=>{
      const from=await source.boundingBox(),to=await target.boundingBox();
      assert.ok(from&&to);
      const start={x:from.x+from.width/2,y:from.y+from.height/2};
      const end={x:to.x+to.width/2,y:to.y+to.height/2};
      await input.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[start]});
      for (let step=1;step<=5;step++) await input.send("Input.dispatchTouchEvent",{type:"touchMove",
        touchPoints:[{x:start.x+(end.x-start.x)*step/5,y:start.y+(end.y-start.y)*step/5}]});
      await input.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    };
    await fingerDrag(housed,aquarium.getByTestId("home-tank-bag"));
    await minnow.waitFor();
    await fingerDrag(minnow,tankDrop);
    await housed.waitFor();
    assert.deepEqual(moves.slice(-2),[{fishId:"owned-a",action:"remove"},{fishId:"owned-a",action:"add"}]);
    await input.detach();
  }
  console.log("PASS Home tank drag in and out, capacity, tap transfer and reopen");

  await page.goto("http://127.0.0.1:4198/fixture?admin=1");
  await page.getByRole("button",{name:"Add Lamp Light",exact:true}).click();
  await page.getByRole("button",{name:"Done",exact:true}).click();
  await page.getByLabel("Player fish capacity").fill("7");
  await page.getByTestId("button-save-home-scene-size").click();
  const saved=await page.evaluate(()=>window.savedDecor);
  assert.equal(saved[1],"lamp_light");
  assert.deepEqual(saved[5].extraLamps,[{x:.7,y:.5,size:40}]);
  assert.equal(saved[5].fishCapacity,7);
  console.log("PASS Home Decor editor saves additional lamp and tank capacity");
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  await server.close();
}
