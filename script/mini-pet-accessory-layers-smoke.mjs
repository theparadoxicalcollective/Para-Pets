import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import sharp from "sharp";

// Disposable catalog and API fixture: exercise the actual upload/position/save
// controls and all shared Mini Pet rendering modes without changing game data.
const png = await sharp({ create: { width: 24, height: 24, channels: 4, background: "#e7ba70" } }).png().toBuffer();
const imageUrl = "data:image/png;base64," + png.toString("base64");
const legacy = ["tail", "left_wing", "right_wing", "body", "left_ear", "right_ear", "head", "eyes", "closed_eyes", "head_accessory"];
const accessories = ["left_accessory_back", "right_accessory_back", "left_accessory_front", "right_accessory_front"];
const canonical = ["left_wing", "right_wing", "left_accessory_back", "right_accessory_back", "tail", "body",
  "left_ear", "right_ear", "head", "head_accessory", "left_accessory_front", "right_accessory_front", "eyes", "closed_eyes"];
const petId = "fixture-mini-pet";
const pet = { shopItemId: petId, name: "Accessory Fixture", imageUrl, rarity: 3, price: 100,
  atkBoost: 0, healthBoost: 0, defBoost: 0, animationStyle: "breath",
  parts: [...legacy].reverse().map(partType => ({ id: partType, partType, imageUrl })) };

const moduleId = "/__mini-pet-accessory-fixture.tsx";
const fixture = `
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClientProvider,useQuery} from "@tanstack/react-query";
import {queryClient} from "@/lib/queryClient";
import MiniPetAdminPanel from "@/components/MiniPetAdminPanel";
import {MiniPetArtwork,SceneCharacterMotionStyles} from "@/components/MiniPetRenderer";
import "@/components/ShopMerchandiseArtwork.css";
import "@/index.css";
function Fixture(){
 const {data:pets}=useQuery({queryKey:["/api/admin/mini-pets"]});
 const pet=pets?.[0];
 return <><MiniPetAdminPanel/><SceneCharacterMotionStyles/>
  {pet&&<div style={{display:"flex",gap:6,marginTop:12}}>
    <div data-testid="equipped-preview" style={{width:66,height:66}}><MiniPetArtwork pet={pet}/></div>
    <div data-testid="park-preview" style={{width:66,height:66}}><MiniPetArtwork pet={pet} scene/></div>
    <div data-testid="world-preview" style={{width:66,height:66}}><MiniPetArtwork pet={pet} scene worldRoam/></div>
    <div data-testid="shop-preview" style={{width:66,height:66}}><MiniPetArtwork pet={pet} shopDisplay/></div>
  </div>}
 </>;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><Fixture/></QueryClientProvider>);
`;
const server = await createServer({server:{host:"127.0.0.1",port:4299,strictPort:true},plugins:[{
  name:"mini-pet-accessory-fixture",
  resolveId:id=>id===moduleId?id:null,
  load:id=>id===moduleId?fixture:null,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await s.transformIndexHtml(req.url,
      '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>'+
      '<body><div id="root"></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH ? {
  executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}: {})});
try {
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const page=await context.newPage();
  const errors=[], writes=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/api/admin/mini-pets**",async route=>{
    if(route.request().method()==="GET")return route.fulfill({json:[pet]});
    const data=route.request().postDataJSON();
    assert.equal(new URL(route.request().url()).pathname,"/api/admin/mini-pets/"+petId+"/parts");
    assert.ok(accessories.includes(data.partType));
    assert.match(data.imageData,/^data:image\/png;base64,/);
    const metadata=await sharp(Buffer.from(data.imageData.split(",")[1],"base64")).metadata();
    assert.equal(metadata.width,1000);
    assert.equal(metadata.height,1000);
    assert.equal(metadata.hasAlpha,true);
    writes.push(data.partType);
    const part={id:data.partType,partType:data.partType,imageUrl:data.imageData};
    pet.parts=[...pet.parts.filter(p=>p.partType!==data.partType),part];
    return route.fulfill({json:part});
  });
  await page.goto("http://127.0.0.1:4299/");
  await page.getByTestId("button-mini-pet-parts-"+petId).tap();
  await page.getByText("10/14 parts",{exact:false}).waitFor({state:"visible"});
  const canvas=page.getByTestId("mini-pet-part-canvas");
  const actualOrder=scope=>scope.locator("[data-mini-pet-part]").evaluateAll(els=>els.map(el=>el.dataset.miniPetPart));
  for(const partType of accessories){
    const upload=page.getByTestId("input-mini-pet-part-"+petId+"-"+partType);
    assert.equal(await upload.count(),1);
    await upload.setInputFiles({name:partType+".png",mimeType:"image/png",buffer:png});
    await page.getByTestId("mini-pet-active-part").waitFor({state:"visible"});
    // Compare the actual preview stack rather than only checking slot labels.
    const present=new Set([...pet.parts.map(p=>p.partType),partType]);
    present.delete("closed_eyes");
    const hasFront=present.has("left_accessory_front")||present.has("right_accessory_front");
    const expected=canonical.filter(type=>present.has(type));
    if(!hasFront)expected.push(...expected.splice(expected.indexOf("head_accessory"),1));
    assert.deepEqual(await actualOrder(canvas),expected,partType+" preview is in the proper stack");
    if(partType==="left_accessory_back"){
      await page.getByRole("spinbutton",{name:"X position"}).fill("100");
      assert.equal(await page.getByTestId("mini-pet-active-part").evaluate(el=>el.style.left),"20%");
    }
    const saveResponse=page.waitForResponse(res=>res.url().endsWith("/parts")&&res.request().method()==="POST");
    await page.getByTestId("button-save-mini-pet-part").tap();
    assert.equal((await saveResponse).ok(),true);
    await canvas.waitFor({state:"hidden"});
    await page.getByTestId("button-edit-mini-pet-part-"+petId+"-"+partType).waitFor({state:"visible"});
  }
  assert.deepEqual(writes,accessories,"each slot uses its own stored part type");
  await page.getByText("14/14 parts",{exact:false}).waitFor({state:"visible"});
  for(const mode of ["equipped","park","world","shop"]){
    const scope=page.getByTestId(mode+"-preview");
    assert.deepEqual(await actualOrder(scope),canonical,mode+" shows the same full stack");
    for(const partType of accessories)assert.equal(
      await scope.locator('[data-mini-pet-part="'+partType+'"]').evaluate(el=>getComputedStyle(el).animationName),
      "none",mode+" accessories inherit the whole-pet animation, not independent motion");
    assert.ok((await scope.locator('[data-mini-pet-part="eyes"]').getAttribute("class")).includes(mode==="shop"?"shop-mini-eyes-open":"mini-pet-eyes-open"));
  }
  // Re-open a saved front part and confirm it remains above the head accessory,
  // below the open eye frame, with closed eyes hidden during authoring.
  await page.getByTestId("button-edit-mini-pet-part-"+petId+"-left_accessory_front").tap();
  await page.getByTestId("mini-pet-active-part").waitFor({state:"visible"});
  assert.deepEqual(await actualOrder(canvas),canonical.filter(type=>type!=="closed_eyes"));
  await page.getByRole("button",{name:"Close part editor"}).tap();
  assert.deepEqual(errors,[]);
  console.log("PASS Mini Pet admin uploads and positioning, all four layer slots, reload, equipped/shop/park/world rendering, blinking and animation isolation");
  await context.close();
}finally{await browser.close();await server.close();}
