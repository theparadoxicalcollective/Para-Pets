import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// Exercise the actual player shelves and World stock editor with isolated
// catalog fixtures. No real accounts, purchases, or production data.
const art = (color) => "data:image/svg+xml;base64," + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><ellipse cx="50" cy="55" rx="30" ry="43" fill="' + color + '"/></svg>',
).toString("base64");
const stockItem = (id, name, type, extra = {}) => ({
  id, name, type, price: 250, imageUrl: art("green"), eggImageUrl: null,
  hatchedImageUrl: null, fishingType: null, ...extra,
});
const miniPet = {
  shopItemId: "mini", name: "Tiny Wisp", imageUrl: art("blue"), animationStyle: "float",
  parts: ["closed_eyes", "eyes", "body", "left_wing", "head"].map((partType, i) => ({
    id: partType, partType, imageUrl: art(["gold", "black", "blue", "green", "purple"][i]),
  })),
};
const stock = [
  stockItem("egg", "Mystery Egg", "pet", { eggImageUrl: art("gold"), hatchedImageUrl: art("red"), rarity:4 }),
  stockItem("mini", "Tiny Wisp", "mini_pet", { miniPet }),
  stockItem("flat", "Vintage Mini", "mini_pet"),
  stockItem("potion", "Potion", "potion"),
  stockItem("far", "Far Egg", "pet_egg"),
  stockItem("jar", "Firefly Jar", "potion", { imageUrl: art("orange") }),
];
const spare = stockItem("new-egg", "New Egg", "pet_egg");
const layout = [
  {itemId:"egg",xPct:.17,yPct:.36,size:8,rotation:16,flippedX:true,
    priceTagXPct:.77,priceTagYPct:.69,priceTagScale:110,priceTagRotation:24},
  {itemId:"mini",xPct:.43,yPct:.36,size:8},
  {itemId:"flat",xPct:.17,yPct:.65,size:8},
  {itemId:"potion",xPct:.43,yPct:.65,size:8},
  {itemId:"far",xPct:.90,yPct:.36,size:8},
  // Same shelf, heavily overlapping, and stock order deliberately reversed.
  // The slightly lower potion should cover the higher, later-stocked jar.
  {itemId:"jar",xPct:.43,yPct:.643,size:8},
];
const moduleId = "/__shop-motion.tsx";
const fixture = `
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {getQueryFn} from "@/lib/queryClient";
import {TooltipProvider} from "@/components/ui/tooltip";
import PetParkShopShelf from "@/components/PetParkShopShelf";
import WorldShopShelf from "@/components/world-editor/WorldShopShelf";
import {MiniPetArtwork} from "@/components/MiniPetRenderer";
import "@/index.css";
const q = new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"returnNull"}),retry:false,refetchOnWindowFocus:false}}});
const initial = {id:"shop1",isShop:true,shopItemIds:${JSON.stringify(stock.map(i=>i.id))},shopItemPlacements:${JSON.stringify(layout)}};
const mini = ${JSON.stringify(miniPet)};
function Fixture(){
  const mode = new URLSearchParams(location.search).get("mode");
  const [panned,setPanned] = useState(false);
  const [building,setBuilding] = useState(initial);
  const w=innerWidth*1.6,h=innerHeight;
  return <div style={{position:"absolute",inset:0,overflow:"hidden"}}>
    <button data-testid="test-pan" style={{position:"absolute",top:5,left:5,zIndex:90}} onClick={()=>setPanned(p=>!p)}>Pan room</button>
    <div style={{position:"absolute",width:w,height:h,transform:panned?"translateX(-"+innerWidth*.6+"px)":"none"}}>
      {mode==="admin" ? <WorldShopShelf worldId="swamp" building={building} roomWidth={w} roomHeight={h}
        roomPoint={{xPct:.31,yPct:.5}} visibleRoomWidth={innerWidth/w} visibleRoomHeight={1}
        decorSelected={false} onChanged={(ids,placements)=>setBuilding(b=>({...b,shopItemIds:ids,shopItemPlacements:placements}))}/>
        : <PetParkShopShelf buildingId={building.id} itemIds={building.shopItemIds} placements={building.shopItemPlacements}
          canEditPark={false} imageWidth={w} imageHeight={h} showPicker={false} onShowPickerChange={()=>{}}
          worldShop={mode==="world"?{worldId:"swamp",name:"Fixture Shop"}:undefined}/>}
    </div>
    <div data-testid="equipped-fixture" style={{position:"absolute",top:25,right:5,width:60,height:60,pointerEvents:"none"}}>
      <MiniPetArtwork pet={mini}/>
    </div>
  </div>;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={q}><TooltipProvider><Fixture/></TooltipProvider></QueryClientProvider>);
`;
const server = await createServer({server:{host:"127.0.0.1",port:4298,strictPort:true},plugins:[{
  name:"shop-motion-fixture",
  resolveId:id=>id===moduleId?id:null,
  load:id=>id===moduleId?fixture:null,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await s.transformIndexHtml(req.url,
      '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+
      '<div id="game-stage" data-coordinate-owner="viewport" style="position:fixed;inset:0">'+
      '<div id="root" style="position:absolute;inset:0"></div>'+
      '<div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none"></div>'+
      '</div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });},
}]});
const seek = async (locator, fraction) => locator.evaluate((el, fraction) => {
  const anim = el.getAnimations()[0];
  if (!anim) throw new Error("Missing animation: " + el.className);
  const timing = anim.effect.getTiming();
  anim.pause();
  anim.currentTime = (2 + fraction) * Number(timing.duration) + timing.delay;
  const computed = getComputedStyle(el);
  const matrix = new DOMMatrix(computed.transform === "none" ? undefined : computed.transform);
  return {angle: Math.atan2(matrix.b,matrix.a)*180/Math.PI, x:matrix.a,y:matrix.d,opacity:Number(computed.opacity)};
}, fraction);
const near = (a,b,tol=.001) => assert.ok(Math.abs(a-b)<tol, `${a} should be near ${b}`);
await server.listen();
const browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH ? {
  executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"],
} : {})});
try {
  for (const [mode,width,height] of [["world",390,844],["park",834,1194],["admin",390,844]]) {
    const ctx = await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const errors=[],writes=[];
    let ids = stock.map(i=>i.id);
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/api/**",async route=>{
      const request=route.request(),path=new URL(request.url()).pathname;
      if(path.endsWith("/shop-items") || path.endsWith("/shop-stock"))
        return route.fulfill({json:[...stock,spare].filter(i=>ids.includes(i.id))});
      if(path.endsWith("/shop-catalog")) return route.fulfill({json:{items:[...stock,spare],hasMore:false}});
      if(path.endsWith("/placements/shop1") && request.method()==="PATCH"){
        const data=request.postDataJSON();writes.push(data);
        ids=data.shopItemIds;
        return route.fulfill({json:data});
      }
      if(request.method()!=="GET"){writes.push(path);return route.fulfill({status:400,json:{error:"Unexpected write"}});}
      if(path==="/api/auth/me")return route.fulfill({json:{coins:5000}});
      if(path==="/api/inventory")return route.fulfill({json:[]});
      return route.fulfill({json:{}});
    });
    await page.goto("http://127.0.0.1:4298/?mode="+mode,{waitUntil:"domcontentloaded"});
    const item = id => page.getByTestId((mode==="admin"?"world-shop-merchandise-":"pet-park-shop-item-")+id);
    const artwork = id => item(id).getByTestId(mode==="admin"?"world-shop-artwork":"pet-park-shop-artwork");
    const egg=artwork("egg").locator(".shop-egg-wiggle");
    await egg.waitFor({state:"visible"});
    assert.equal(await item("egg").getByTestId("world-interior-sparkle").count(),0,"eggs use the shared rarity grains instead of an extra sparkle animation");
    const rarity=egg.locator('[data-egg-rarity="4"]');
    assert.equal(await rarity.locator("svg .egg-rarity-star image").count(),4);
    for(const star of await rarity.locator("svg .egg-rarity-star image").all())assert.match(await star.getAttribute("href"),/CardStar\.png/,"egg stars use the uploaded game rarity artwork");
    assert.equal(await rarity.locator("svg circle").count(),7);
    assert.equal(await rarity.locator(".egg-rarity-star").first().evaluate(el=>getComputedStyle(el).animationName),"none","world shop eggs must stay static apart from the existing wiggle");
    if(mode==="world")assert.equal(await item("potion").getByTestId("world-interior-sparkle").evaluate(el=>getComputedStyle(el).pointerEvents),"none");
    assert.equal(await egg.locator("img").first().getAttribute("src"),stock[0].eggImageUrl);
    assert.equal(await artwork("egg").evaluate(el=>el.style.transform),"rotate(16deg) scaleX(-1)");
    const itemBox=await item("egg").boundingBox();
    const tag=item("egg").getByTestId(mode==="admin"?"world-shop-price-tag":"pet-park-shop-price-tag");
    const anchor=item("egg").getByTestId(mode==="admin"?"world-shop-price-on-art":"pet-park-shop-price-on-art");
    const center=box=>({x:box.x+box.width/2,y:box.y+box.height/2});
    near((await seek(egg,.25)).angle,0);
    const tagBox=await tag.boundingBox(), neutral=center(tagBox), anchorCenter=center(await anchor.boundingBox());
    near(anchorCenter.x,itemBox.x+itemBox.width*.77,.15);
    near(anchorCenter.y,itemBox.y+itemBox.height*.69,.15);
    assert.equal(await tag.evaluate(el=>el.style.transform),"rotate(24deg)");
    near(await tag.evaluate(el=>parseFloat(el.style.width)), itemBox.width*52/148*1.1,.05);
    // The original authored artwork is rotated and flipped; its local
    // wiggle pivot is 88% down. The neutral tag position stays independent
    // of that static transform, and both now move about the same pivot.
    const radians=16*Math.PI/180, c=center(itemBox);
    const pivot={x:c.x-Math.sin(radians)*itemBox.height*.38,y:c.y+Math.cos(radians)*itemBox.height*.38};
    for(const [frame,angle] of [[.69,-1.35],[.71,1.35]]){
      near((await seek(egg,frame)).angle,angle,.005);
      const rotated=-angle*Math.PI/180; // artwork mirror reverses wiggle direction
      const dx=neutral.x-pivot.x,dy=neutral.y-pivot.y;
      const expected={x:pivot.x+dx*Math.cos(rotated)-dy*Math.sin(rotated),
        y:pivot.y+dx*Math.sin(rotated)+dy*Math.cos(rotated)};
      const actual=center(await tag.boundingBox());
      near(actual.x,expected.x,.12);near(actual.y,expected.y,.12);
      assert.ok(Math.hypot(actual.x-neutral.x,actual.y-neutral.y)>.15,"attached price tag moves with the egg");
      assert.deepEqual(await item("egg").boundingBox(),itemBox,"wiggle never moves the hit box");
    }
    near((await seek(egg,.90)).angle,0);
    for(const key of ["x","y","width","height"])near((await tag.boundingBox())[key],tagBox[key],.12);
    // Paint AND click the nearer merchandise on top, not the last stocked item.
    const front=item("potion"),back=item("jar");
    await back.waitFor({state:"visible"});
    const topAtOverlap=()=>front.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2)
        .map(el=>el.closest("button")).find(button=>button?.dataset.testid?.startsWith("world-shop-merchandise-") || button?.dataset.testid?.startsWith("pet-park-shop-item-"))?.dataset.testid;
    });
    assert.ok(Number(await front.evaluate(el=>getComputedStyle(el).zIndex))>Number(await back.evaluate(el=>getComputedStyle(el).zIndex)));
    assert.equal(await topAtOverlap(),await front.getAttribute("data-testid"));
    if(mode==="admin"){
      // Select the exposed edge of the upper jar; it must not jump in
      // front and misrepresent the published layout while being edited.
      const f=await front.boundingBox(),b=await back.boundingBox();
      await back.tap({position:{x:b.width/2,y:(f.y-b.y)/2}});
      assert.equal(await back.getAttribute("aria-pressed"),"true");
      assert.equal(await topAtOverlap(),await front.getAttribute("data-testid"));
      await page.getByRole("button",{name:"Done editing item"}).tap();
    }else{
      await front.tap();
      await page.getByRole("dialog",{name:"Buy Potion"}).waitFor({state:"visible"});
      await page.getByRole("button",{name:"Close purchase details"}).tap({position:{x:10,y:10}});
      await page.getByRole("dialog",{name:"Buy Potion"}).waitFor({state:"hidden"});
    }
    const mini=artwork("mini").getByTestId("shop-mini-pet");
    assert.equal(await mini.getAttribute("data-mini-pet-render-mode"),"layers");
    const breath=mini.locator(".shop-mini-pet-breath");
    const inhale=await seek(breath,.5);
    near(inhale.x,1.006);near(inhale.y,1.018);
    near((await seek(breath,0)).y,1);
    const open=mini.locator(".shop-mini-eyes-open"),closed=mini.locator(".shop-mini-eyes-closed");
    for(const [fraction,o,c] of [[.2,1,0],[.48,0,1],[.55,1,0]]){
      near((await seek(open,fraction)).opacity,o);near((await seek(closed,fraction)).opacity,c);
    }
    assert.equal(await mini.locator("[data-mini-pet-part=left_wing]").evaluate(el=>getComputedStyle(el).animationName),"none");
    const equipped=page.getByTestId("equipped-fixture").getByTestId("equipped-mini-pet");
    for(const [selector,name] of [[".mini-pet-float","miniPetFloat"],[".mini-pet-wing-left","miniPetWingLeft"],[".mini-pet-eyes-open","miniPetBlinkOpen"]])
      assert.equal(await equipped.locator(selector).evaluate(el=>getComputedStyle(el).animationName),name);
    assert.equal(await equipped.locator(".shop-mini-pet-breath").count(),0);
    assert.equal(await artwork("flat").getByTestId("shop-mini-pet").getAttribute("data-mini-pet-render-mode"),"preview");
    near((await seek(artwork("flat").locator(".shop-mini-pet-breath"),.5)).y,1.018);
    assert.equal(await artwork("potion").evaluate(el=>el.getAnimations({subtree:true}).length),0);
    const far=artwork("far").locator(".shop-egg-wiggle");
    await page.waitForFunction(el=>getComputedStyle(el).animationPlayState==="paused",await far.elementHandle());
    await page.getByTestId("test-pan").tap();
    await page.waitForFunction(el=>getComputedStyle(el).animationPlayState==="running",await far.elementHandle());
    const farTag=item("far").getByTestId(mode==="admin"?"world-shop-price-tag":"pet-park-shop-price-tag");
    await seek(far,.25);
    const farNeutral=center(await farTag.boundingBox());
    await seek(far,.69);
    const farMoved=center(await farTag.boundingBox());
    assert.ok(Math.hypot(farMoved.x-farNeutral.x,farMoved.y-farNeutral.y)>.15,"unrotated egg's tag also follows");
    await page.getByTestId("test-pan").tap();
    if(mode==="admin"){
      await item("egg").tap();
      await page.getByTestId("world-shop-edit-toolbar").waitFor({state:"visible"});
      await page.getByTestId("world-shop-add-item").tap();
      await page.getByRole("option",{name:/New Egg/}).tap();
      await artwork("new-egg").locator(".shop-egg-wiggle").waitFor({state:"attached"});
      assert.equal(writes.length,1);
      assert.ok(writes[0].shopItemIds.includes("new-egg"));
    } else {
      for(const [id,name] of [["egg","Mystery Egg"],["mini","Tiny Wisp"]]){
        await item(id).tap();
        await page.getByRole("dialog",{name:"Buy "+name}).waitFor({state:"visible"});
        await page.getByRole("button",{name:"Close purchase details"}).tap({position:{x:10,y:10}});
        await page.getByRole("dialog",{name:"Buy "+name}).waitFor({state:"hidden"});
      }
      assert.deepEqual(writes,[]);
    }
    await page.emulateMedia({reducedMotion:"reduce"});
    for(const el of [egg,breath,open,closed])
      assert.equal(await el.evaluate(el=>getComputedStyle(el).animationName),"none");
    assert.equal(await open.evaluate(el=>getComputedStyle(el).opacity),"1");
    assert.equal(await closed.evaluate(el=>getComputedStyle(el).opacity),"0");
    for(const key of ["x","y","width","height"])near((await tag.boundingBox())[key],tagBox[key],.12);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(mode+": shop motion, layout, equipped isolation and interaction passed");
  }
} finally {
  await browser.close();
  await server.close();
}
