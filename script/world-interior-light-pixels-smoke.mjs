import assert from "node:assert/strict";
import sharp from "sharp";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";

// Use the real shared admin/player night art and darkness mask, without
// visible flame or glow sprites. Inspect actual rendered background pixels.
const fixtureId = "/__world-interior-light-fixture.tsx";
const fixture = `
import React, {useState} from "react";
import {createRoot} from "react-dom/client";
import {HomeInteriorDarknessLayer} from "@/components/HomeInteriorEffect";
import WorldInteriorNightArtwork from "@/components/world/WorldInteriorNightArtwork";
import {worldInteriorLights} from "@/lib/worldInteriorLighting";
import "@/index.css";
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="340" viewBox="0 0 360 340"><rect width="360" height="340" fill="#18283a"/><rect y="164" width="360" height="10" fill="#30405a"/></svg>';
const nightArt = "data:image/svg+xml," + encodeURIComponent(svg);
const item=(type,id)=>({kind:"effect",id,effectType:type,xPct:.52,yPct:.45,size:70});
const modes=["off","lamp","colored","fire","overlap","pan","day","no-night"];
function Fixture(){
 const [mode,setMode]=useState("off");
 const player=innerWidth>600;
 const width=player?560:360, height=340;
 const active=mode!=="off";
 const items=!active?[]:mode==="overlap"?[item("lamp_light","lamp"),item("fire","fire")]:[item(mode==="fire"?"fire":mode==="colored"?"colored_light":"lamp_light","one")];
 const effects=worldInteriorLights(items,width,height);
 return <><div style={{display:"flex",flexWrap:"wrap",gap:8}}>
 {modes.map(key=><button key={key} data-testid={"mode-"+key} onClick={()=>setMode(key)}>{key}</button>)}
 </div><div data-testid="room" data-mode={mode} style={{position:"relative",width,height,overflow:"hidden",isolation:"isolate"}}>
 <div style={{position:"absolute",width,height,background:"#91be9d",transform:"translate3d("+(mode==="pan"?-20:0)+"px,0,0)"}}>
 {mode!=="no-night" && <WorldInteriorNightArtwork imageUrl={nightArt} visible={mode!=="day"} width={width} height={height} effects={effects} testId="night-art" cssSize={player?width:undefined}/>}
 <HomeInteriorDarknessLayer darkness={mode==="day"?0:60} effects={effects} panX={0} imgWidth={width} sceneHeight={height} worldRoomCutouts keepMaskMounted transitionMs={0}/>
 </div></div></>;
}
createRoot(document.getElementById("root")).render(<Fixture/>);
`;
const server = await createServer({
  server: {host:"127.0.0.1",port:4290,strictPort:true},
  plugins:[{
    name:"world-interior-light-fixture",
    resolveId(id){return id===fixtureId?id:null;},
    load(id){return id===fixtureId?fixture:null;},
    configureServer(server){
      server.middlewares.use(async(req,res,next)=>{
        if(!req.headers.accept?.includes("text/html"))return next();
        res.setHeader("Content-Type","text/html");
        res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module" src="'+fixtureId+'"></script></body></html>'));
      });
    },
  }],
});
await server.listen();

const engine = process.env.SCENE_LIGHT_BROWSER==="webkit"?webkit:chromium;
const browser = await engine.launch({headless:true});
const pixel = (image,x,y) => {
  const at=(Math.round(y)*image.info.width+Math.round(x))*image.info.channels;
  return Array.from(image.data.subarray(at,at+3));
};
const near = (actual,expected,message) => assert.ok(actual.every((value,index)=>Math.abs(value-expected[index])<=3),message+": "+actual+" vs "+expected);
try {
  for(const [name,width,height,sceneWidth] of [["phone admin",390,844,360],["tablet player",834,1194,560]]){
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
    const page=await context.newPage();
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto("http://127.0.0.1:4290/room",{waitUntil:"commit",timeout:30000});
    await page.getByTestId("room").waitFor();
    const take=async mode=>{
      await page.getByTestId("mode-"+mode).click();
      await page.waitForFunction(expected=>{
        const room=document.querySelector('[data-testid="room"]');
        const art=room?.querySelector('[data-testid="night-art"]');
        const lit=room?.querySelector('[data-testid="world-interior-night-light"]');
        const enhancement=!["off","day","no-night"].includes(expected);
        return room?.getAttribute("data-mode")===expected
          && (expected==="no-night"||art?.naturalWidth>0)
          && (enhancement?lit?.naturalWidth>0:!lit);
      },mode);
      return sharp(await page.getByTestId("room").screenshot({animations:"disabled"})).removeAlpha().raw().toBuffer({resolveWithObject:true});
    };
    const x=sceneWidth*.52,y=340*.45,r=sceneWidth*70/850*3.5;
    const off=await take("off");
    const lamp=await take("lamp");
    const colored=await take("colored");
    const fire=await take("fire");
    const overlap=await take("overlap");
    const pan=await take("pan");
    const day=await take("day");
    const noNight=await take("no-night");
    near(pixel(off,x,y),[10,16,23],name+" dark art");
    for(const [type,image] of [["lamp",lamp],["colored",colored],["campfire",fire],["overlap",overlap]]){
      near(pixel(image,x,y),[43,72,104],name+" "+type+" actually brightens night artwork");
      near(pixel(image,x,168),[86,115,162],name+" "+type+" preserves background details");
      const mid=pixel(image,x+r*.6,y)[1];
      assert.ok(mid>27&&mid<65,name+" "+type+" fades smoothly into darkness: "+mid);
      near(pixel(image,x+r*1.08+6,y),pixel(off,x+r*1.08+6,y),name+" "+type+" leaves distant artwork dark");
    }
    near(pixel(pan,x-20,y),pixel(lamp,x,y),name+" panned light stays attached to artwork");
    near(pixel(day,x,y),[145,190,157],name+" day art is not enhanced");
    near(pixel(noNight,x,y),[145,190,157],name+" standard darkness cutout works without night art");
    near(pixel(noNight,x+r*1.08+6,y),[58,76,63],name+" standard darkness remains outside light");
    assert.deepEqual(errors,[],name+" no JavaScript errors");
    console.log("PASS",process.env.SCENE_LIGHT_BROWSER||"chromium",name,{dark:pixel(off,x,y),lamp:pixel(lamp,x,y),fire:pixel(fire,x,y),fade:pixel(lamp,x+r*.6,y),overlap:pixel(overlap,x,y)});
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
