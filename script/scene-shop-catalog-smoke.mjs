import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// Exercise the actual two shelf components, not a second picker UI. Catalog
// SQL is covered separately against a real disposable Postgres fixture.
const moduleId = "/__scene-shop-catalog-fixture.tsx";
const fixture = [
  'import React,{useState} from "react";',
  'import {createRoot} from "react-dom/client";',
  'import {QueryClient,QueryClientProvider,useQuery} from "@tanstack/react-query";',
  'import {getQueryFn} from "@/lib/queryClient";',
  'import {TooltipProvider} from "@/components/ui/tooltip";',
  'import PetParkShopShelf from "@/components/PetParkShopShelf";',
  'import WorldShopShelf from "@/components/world-editor/WorldShopShelf";',
  'import "@/index.css";',
  'const q=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"returnNull"}),retry:false,refetchOnWindowFocus:false}}});',
  'function Fixture(){const [picker,setPicker]=useState(false);',
  'const [world,setWorld]=useState(location.search.includes("world"));',
  'const {data:scene}=useQuery({queryKey:["/api/pet-park/scene"]});',
  'const [override,setOverride]=useState(null);',
  'const building=override??scene?.buildings?.[0];',
  'if(!building)return null;',
  'return <div style={{position:"absolute",inset:0}}>{world ?',
  '<WorldShopShelf worldId="swamp" building={building} roomWidth={innerWidth} roomHeight={innerHeight}',
  ' roomPoint={{xPct:.5,yPct:.5}} visibleRoomWidth={1} visibleRoomHeight={1} decorSelected={false}',
  ' onChanged={(ids,layout)=>setOverride({...building,shopItemIds:ids,shopItemPlacements:layout})}/> :',
  '<><button data-testid="open-shop-picker" style={{position:"absolute",zIndex:20,left:4,top:4}} onClick={()=>setPicker(true)}>Open picker</button>',
  '<PetParkShopShelf buildingId={building.id} itemIds={building.shopItemIds} placements={building.shopItemPlacements}',
  ' canEditPark={true} imageWidth={innerWidth} imageHeight={innerHeight} showPicker={picker} onShowPickerChange={setPicker}/></>}</div>;}',
  'createRoot(document.getElementById("root")).render(<QueryClientProvider client={q}><TooltipProvider><Fixture/></TooltipProvider></QueryClientProvider>);',
].join("\n");
const server = await createServer({ server: {host:"127.0.0.1",port:4194,strictPort:true}, plugins:[{
  name:"scene-shop-catalog-fixture",
  resolveId:id=>id===moduleId?id:null,
  load:id=>id===moduleId?fixture:null,
  configureServer(server) { server.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html")) return next();
    res.setHeader("Content-Type","text/html");
    res.end(await server.transformIndexHtml(req.url,
      '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+
      '<div id="game-stage" data-coordinate-owner="viewport" style="position:fixed;inset:0">'+
      '<div id="root" style="position:absolute;inset:0"></div>'+
      '<div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none"></div>'+
      '</div><script type="module" src="'+moduleId+'"></script></body></html>'));
  }); },
}]});
const art = color => "data:image/svg+xml;base64,"+Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect x="8" y="8" width="64" height="64" rx="15" fill="'+color+'"/></svg>'
).toString("base64");
const base = {price:100,imageUrl:art("#a2bb72"),eggImageUrl:null,hatchedImageUrl:null,fishingType:null};
const catalog = [
  ...Array.from({length:130},(_,i)=>({...base,id:"p"+i,name:"A Potion "+String(i+1).padStart(3,"0"),type:"potion"})),
  {...base,id:"seed",name:"Seed Pack",type:"garden_seed"},
  {...base,id:"shirt",name:"Full Green Shirt",type:"clothing",imageUrl:art("#14552c")},
  {...base,id:"fish",name:"Z Silver Fish",type:"fishing",fishingType:"fish"},
].sort((a,b)=>a.name.localeCompare(b.name));
await server.listen();
const browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?
  {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try {
  for(const [viewport,width,height] of [["phone",390,844],["tablet",834,1194]]) for(const world of [false,true]) {
    const label=viewport+" "+(world?"world":"park");
    const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true});
    try {
      const page=await context.newPage(); page.setDefaultTimeout(15000);
      const errors=[], writes=[], requests=[];
      page.on("pageerror",e=>errors.push(e.message));
      const kept={itemId:"seed",xPct:.31,yPct:.62,size:18,rotation:24,priceTagRotation:16,priceTagScale:110};
      let building={id:"shop1",isShop:true,shopItemIds:["seed"],shopItemPlacements:[kept]};
      await page.route("**/api/**",async route=>{
        const req=route.request(), u=new URL(req.url()), path=u.pathname;
        if(path==="/api/pet-park/scene")return route.fulfill({json:{buildings:[building]}});
        if(path.endsWith("/shop-catalog")){
          const type=u.searchParams.get("type"), q=u.searchParams.get("q")??"", n=Number(u.searchParams.get("page"));
          requests.push({type,q,n});
          const matching=catalog.filter(i=>(type==="all"||type==="item"&&i.type==="potion"||
            type==="fish"&&i.fishingType==="fish"||type===i.type)&&i.name.toLowerCase().includes(q.toLowerCase()));
          return route.fulfill({json:{items:matching.slice(n*24,n*24+24),hasMore:matching.length>(n+1)*24}});
        }
        if(path.endsWith("/shop-items")||path.endsWith("/shop-stock")) {
          return route.fulfill({json:catalog.filter(item=>building.shopItemIds.includes(item.id))});
        }
        if(req.method()==="PATCH"&&(path.endsWith("/buildings/shop1")||path.endsWith("/placements/shop1"))){
          const body=req.postDataJSON(); writes.push(body);
          building={...building,...body};
          return route.fulfill({json:building});
        }
        return route.fulfill({json:{}});
      });
      await page.goto("http://127.0.0.1:4194/fixture"+(world?"?world":""));
      await page.getByTestId(world?"world-shop-add-item":"open-shop-picker").tap();
      const picker=page.getByTestId(world?"world-shop-picker":"pet-park-shop-picker");
      const list=picker.getByRole("listbox");
      const filter=picker.getByLabel("Filter shop items");
      const search=picker.getByRole("searchbox",{name:"Search shop items"});
      const next=picker.getByRole("button",{name:"Next",exact:true});
      const prev=picker.getByRole("button",{name:"Previous",exact:true});
      await list.getByRole("option",{name:/A Potion 001/}).waitFor();
      assert.equal(await list.getByRole("option").count(),24,label+": bounded page");
      assert.equal(await prev.isDisabled(),true);
      await next.tap();
      await list.getByRole("option",{name:/A Potion 025/}).waitFor();
      await picker.getByText("Page 2",{exact:true}).waitFor();
      await filter.selectOption("fish");
      await list.getByRole("option",{name:/Z Silver Fish/}).waitFor();
      await picker.getByText("Page 1",{exact:true}).waitFor();
      assert.equal(await list.getByRole("option").count(),1,label+": fish filter excludes gear");
      await list.getByRole("option",{name:/Z Silver Fish/}).tap();
      await list.getByText("Placed",{exact:true}).waitFor();
      assert.deepEqual(writes.at(-1).shopItemIds,["seed","fish"]);
      // Normalization may supply default tag anchors; retain every saved value.
      for(const [key,value] of Object.entries(kept))
        assert.equal(writes.at(-1).shopItemPlacements[0][key],value,label+": old layout preserved");
      await filter.selectOption("clothing");
      const shirt=list.getByRole("option",{name:/Full Green Shirt/});
      await shirt.waitFor();
      assert.equal(await shirt.locator("img").getAttribute("src"),catalog.find(i=>i.id==="shirt").imageUrl);
      await filter.selectOption("item");
      await list.getByRole("option",{name:/A Potion 001/}).waitFor();
      await next.tap();
      await list.getByRole("option",{name:/A Potion 025/}).waitFor();
      await search.fill("Potion 130");
      await list.getByRole("option",{name:/A Potion 130/}).waitFor();
      assert.equal(await list.getByRole("option").count(),1);
      assert.ok(requests.some(r=>r.type==="item"&&r.q==="Potion 130"&&r.n===0));
      assert.equal(await next.isDisabled(),true);
      await search.fill("Missing NPC");
      await list.getByText("No matching items.").waitFor();
      assert.equal(await list.getByRole("option").count(),0);
      const box=await picker.getByRole("dialog").boundingBox();
      assert.ok(box.y>=0&&box.y+box.height<=height+1,label+": picker inside viewport");
      assert.equal(errors.length,0,label+": "+errors.join("; "));
      console.log("PASS "+label+": page navigation, fish, full clothing artwork, search, stock persistence");
    } finally {await context.close();}
  }
} finally { await browser.close(); await server.close(); }
