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
import React from "react";
import {createRoot} from "react-dom/client";
import DecorSwimFish from "@/components/DecorSwimFish";
import "@/index.css";
const setups=${JSON.stringify([{id:"disjoint",areas:disjoint,size:400,flipped:false},{id:"flipped",areas:disjoint,size:240,flipped:true},{id:"overlap",areas:overlapping,size:300,flipped:false}])};
createRoot(document.getElementById("root")).render(<div style={{display:"flex",flexWrap:"wrap",gap:12,padding:12}}>{setups.map(({id,areas,size,flipped})=>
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
    res.end(await s.transformIndexHtml(req.url,'<html><body><div id="root"></div><script type="module" src="'+id+'"></script></body></html>'));
  });}
}]});
await server.listen();
const engine=process.env.DECOR_SWIM_BROWSER==="webkit"?webkit:chromium;
let browser;
try {
  browser=await engine.launch({headless:true});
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
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  await server.close();
}
