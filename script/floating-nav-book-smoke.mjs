import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// Use the actual shared HUD component, with read-only fixture API responses.
const moduleId = "/__floating-nav-book-fixture.tsx";
const fixture = [
  'import React from "react";',
  'import {createRoot} from "react-dom/client";',
  'import {QueryClientProvider} from "@tanstack/react-query";',
  'import {queryClient} from "@/lib/queryClient";',
  'import FloatingNav from "@/components/FloatingNav";',
  'import "@/index.css";',
  'const user={id:"fixture",username:"Fixture",email:"fixture@example.invalid",coins:0,profileImage:null,isAdmin:false,activePetId:null};',
  'createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><FloatingNav user={user}/></QueryClientProvider>);',
].join("\n");

const server = await createServer({
  server:{host:"127.0.0.1",port:4196,strictPort:true},
  plugins:[{
    name:"floating-nav-book-fixture",
    resolveId:id=>id===moduleId?id:null,
    load:id=>id===moduleId?fixture:null,
    configureServer(server) {
      server.middlewares.use(async(req,res,next)=>{
        if(!req.headers.accept?.includes("text/html"))return next();
        res.setHeader("Content-Type","text/html");
        res.end(await server.transformIndexHtml(req.url,
          '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+
          '<div id="game-stage" style="position:fixed;inset:0">'+
          '<div id="root" style="position:absolute;inset:0"></div>'+
          '<div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none"></div>'+
          '</div><script type="module" src="'+moduleId+'"></script></body></html>'));
      });
    },
  }],
});

await server.listen();
const browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?
  {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try {
  for (const [label,width,height] of [["compact phone",320,568],["small phone",320,700],["phone",390,844],["tablet",834,1194]]) {
    const context = await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true});
    try {
      const page = await context.newPage();
      const errors = [];
      const supportRequests = [];
      page.on("pageerror",error=>errors.push(error.message));
      await page.route("**/api/**",route=>{
        const path=new URL(route.request().url()).pathname;
        if(path==="/api/support-message" && route.request().method()==="POST"){
          supportRequests.push(route.request().postDataJSON());
          return route.fulfill({json:{success:true}});
        }
        return route.fulfill({json:path==="/api/quests/daily"?{quests:[{
          id:"ready",quest_key:"feed_pet",title:"Feed a pet",description:"Feed a pet",
          target_count:1,progress:1,completed:true,reward_claimed:false,coin_reward:5,
        }]}:path==="/api/quests/janson"?{quests:[]}:path==="/api/friends/requests/count"?{count:2}:{}});
      });
      const button=page.getByTestId("button-floating-nav");
      async function checkBook(open) {
        await page.waitForFunction(open=>{
          const button=document.querySelector('[data-testid="button-floating-nav"]');
          const image=button?.querySelector("img");
          return button?.getAttribute("aria-expanded")===String(open) &&
            image?.currentSrc.includes(open?"OpenedNavigationBook.png":"ClosedNavigationBook.png") &&
            image.complete && image.naturalWidth>0;
        },open);
        if (!open) {
          await page.waitForFunction(()=>[...document.querySelectorAll(".realm-nav-strip")]
            .every(el=>getComputedStyle(el).visibility==="hidden"));
          const targets=page.locator('[data-testid^="nav-item-"]');
          assert.equal(await targets.evaluateAll(els=>els.every(el=>el.disabled&&el.tabIndex===-1)),true,
            "collapsed destinations cannot receive keyboard or touch input");
        }
      }
      for (const route of ["/","/map","/world/swamp","/friends","/pet-house","/cards"]) {
        await page.goto("http://127.0.0.1:4196"+route);
        await checkBook(false);
        const before=await button.boundingBox();
        {
          assert.equal(before.width,54);
          assert.ok(Math.abs(before.x+before.width-width+12)<1 &&
            Math.abs(before.y+before.height-height+7)<1,
            label+": compact book sits five pixels lower at the bottom-right viewport edge");
          if(route==="/")for(const id of ["map","quest","pvp"])assert.equal(await page.getByTestId("nav-item-"+id).count(),0);
          await page.getByTestId("badge-quest-notification").waitFor({state:"visible"});
          await page.getByTestId("badge-friend-request-count").waitFor({state:"visible"});
          const quest=await page.getByTestId("badge-quest-notification").boundingBox();
          const friend=await page.getByTestId("badge-friend-request-count").boundingBox();
          assert.ok(quest.x+quest.width<=friend.x,label+": closed quest and friend badges do not collide");
        }
        await button.tap(); await checkBook(true);
        assert.equal(await page.getByTestId(route==="/"?"home-realm-nav-panel":"nav-item-home").isVisible(),true);
        await page.waitForFunction(before=>{
          const r=document.querySelector('[data-testid="button-floating-nav"]').getBoundingClientRect();
          return [r.x-before.x,r.y-before.y,r.width-before.width,r.height-before.height].every(delta=>Math.abs(delta)<0.1);
        },before);
        const panel=page.getByTestId(route==="/"?"home-realm-nav-panel":"realm-nav-panel");
        await page.waitForFunction(()=>Array.from(document.querySelectorAll(".realm-nav-strip"))
          .every(el=>getComputedStyle(el).opacity==="1"&&el.getAnimations().every(a=>a.playState==="finished"||a.playState==="idle")));
        await page.waitForFunction(()=>[...document.querySelectorAll(".realm-nav-tile img")]
          .every(img=>img.complete&&img.naturalWidth>0));
        const layout=await panel.evaluate(el=>{
          const rect=node=>{
            const r=node.getBoundingClientRect();
            return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};
          };
          const tiles=[...el.querySelectorAll("button")].map(tile=>{
            const r=rect(tile), style=getComputedStyle(tile), image=tile.querySelector("img");
            const art=rect(tile.querySelector(".realm-nav-tile__art"));
            const label=tile.querySelector("[data-nav-label]"), l=rect(label), css=getComputedStyle(label);
            const target=document.elementFromPoint(r.x+r.w/2,r.y+r.h/2);
            return {id:tile.dataset.testid,...r,hit:target===tile||tile.contains(target),
              labelBelow:l.y>=art.bottom&&l.bottom<=r.bottom&&l.x>=r.x-.1&&l.right<=r.right+.1,
              font:css.fontSize,color:css.color,direction:style.flexDirection,bg:style.backgroundColor,
              labelFits:label.scrollWidth<=label.clientWidth,art:rect(image),loaded:image.complete&&image.naturalWidth>0};
          });
          const strips=[...el.querySelectorAll(".realm-nav-strip")].map(strip=>{
            const r=rect(strip),style=getComputedStyle(strip),ids=[...strip.querySelectorAll("button")].map(b=>b.dataset.testid);
            return {...r,ids,direction:strip.dataset.navDirection,bg:style.backgroundColor,pointer:style.pointerEvents,
              fits:ids.every(id=>{const t=tiles.find(t=>t.id===id);return t.x>=r.x&&t.right<=r.right&&t.y>=r.y&&t.bottom<=r.bottom})};
          });
          return {tiles,strips};
        });
        const {tiles, strips:rails}=layout;
        const expected=["inventory","cards","badges","aquarium","pethouse","support","bag","market","keepers","pvp","quest","map"];
        if(route!=="/")expected.push("home");
        assert.deepEqual(tiles.map(t=>t.id),expected.map(id=>"nav-item-"+id));
        const left=rails.find(s=>s.direction==="left");
        const vertical=rails.filter(s=>s.direction==="up");
        assert.equal(left.ids.length,5);
        assert.deepEqual(left.ids,expected.slice(0,left.ids.length).map(id=>"nav-item-"+id));
        assert.ok(left.right<before.x&&Math.abs(left.y+left.h/2-before.y-before.height/2+6)<1);
        assert.equal(await page.getByTestId("nav-item-home").count(),route==="/" ? 0 : 1);
        const idsByPosition=(ids, axis)=>tiles.filter(t=>ids.includes(t.id))
          .sort((a,b)=>a[axis]-b[axis]).map(t=>t.id.replace("nav-item-",""));
        assert.deepEqual(idsByPosition(left.ids,"x"),["pethouse","aquarium","badges","cards","inventory"]);
        const rightOrder=["map","quest","pvp","keepers","market","bag","support"];
        if(route!=="/")rightOrder.unshift("home");
        assert.deepEqual(idsByPosition(vertical.flatMap(rail=>rail.ids),"y"),rightOrder);
        assert.equal(await page.getByTestId("nav-item-pethouse").locator("[data-nav-label]").textContent(),"Home");
        if(route!=="/")assert.equal(await page.getByTestId("nav-item-home").locator("[data-nav-label]").textContent(),"Main");
        assert.ok(vertical.every(rail=>rail.bottom<=before.y));
        assert.equal(vertical.length,1,"all actions fit in one upward strip");
        for(const r of rails){
          assert.ok(r.x>=0&&r.y>=0&&r.right<=width&&r.bottom<=height&&r.fits,
            label+": strips and all children fit "+JSON.stringify(r));
          assert.equal(r.bg,"rgba(0, 0, 0, 0.62)");
          assert.equal(r.pointer,"none","backing does not intercept input");
          assert.ok((r.direction==="left"?r.h:r.w)<=66,"slim translucent strip, not a bulky card");
        }
        assert.ok(tiles.every(t=>t.w>=44&&t.h>=44&&t.hit&&t.labelBelow&&t.labelFits&&t.loaded&&t.direction==="column"&&
          t.bg==="rgba(0, 0, 0, 0)"&&t.font==="9px"&&t.color===tiles[0].color&&t.w===tiles[0].w&&t.h===tiles[0].h),
          label+": matching icons, small centered labels and complete tappable areas: "+JSON.stringify(tiles));
        const expectedWidth=width===320 ? 48 : 62;
        const expectedHeight=route!=="/" && height===568 ? 53 : 60;
        const expectedArt=Math.min(expectedWidth-6,expectedHeight-13);
        assert.ok(tiles.every(t=>t.w===expectedWidth&&t.h===expectedHeight&&
          Math.abs(t.art.h-(t.id==="nav-item-map"?expectedArt*1.12:expectedArt))<.1),
          label+": all routes use the same enlarged responsive artwork");
        assert.ok(tiles.every(t=>t.bottom<=height-8),label+": bottom rail stays clear of the viewport edge");
        for(let i=0;i<tiles.length;i++)for(let j=i+1;j<tiles.length;j++){
          const a=tiles[i],b=tiles[j];
          assert.ok(a.right<=b.x||b.right<=a.x||a.bottom<=b.y||b.bottom<=a.y,label+": no overlap");
        }
        assert.ok(tiles.find(t=>t.id==="nav-item-map").art.w>tiles.find(t=>t.id==="nav-item-quest").art.w,"Map artwork padding compensation");
        assert.equal(await page.getByTestId("nav-item-quest").getByLabel("Quest reward ready to claim").count(),1);
        assert.equal(await page.getByTestId("badge-quest-notification").count(),0);
        if(process.env.NAV_SMOKE_SCREENSHOTS)await page.screenshot({path:process.env.NAV_SMOKE_SCREENSHOTS+"/"+label.replaceAll(" ","-")+(route==="/"?"-home":route.replaceAll("/","-"))+".png"});
        await button.tap(); await checkBook(false);
        await button.tap(); await checkBook(true);
        await page.touchscreen.tap(5,height/2); await checkBook(false);
        await button.tap(); await checkBook(true);
        await page.keyboard.press("Escape"); await checkBook(false);
        await button.tap(); await checkBook(true);
        await page.evaluate(()=>window.dispatchEvent(new Event("para-pets:pet-menu-open")));
        await checkBook(false);
        if(route==="/") {
          await button.tap(); await checkBook(true);
          await page.getByTestId("nav-item-pethouse").tap();
          await page.waitForURL(url=>url.pathname==="/pet-house");
          await checkBook(false);
        }
        if(route!=="/") {
          // The Support destination must open the very same Contact Support form
          // on every non-Main route, and closing it must restore book input.
          await button.tap(); await checkBook(true);
          await page.getByTestId("nav-item-support").tap();
          await page.getByTestId("input-support-subject").waitFor({state:"visible"});
          assert.equal(await page.getByTestId("button-submit-support").isDisabled(),true);
          await button.waitFor({state:"hidden"});
          // Wait for the existing support slide-up animation to finish before
          // tapping the moving close/submit controls on touch devices.
          await page.waitForFunction(()=>document.querySelector('[aria-modal="true"]')
            ?.getAnimations({subtree:true}).every(a=>a.playState==="finished"||a.playState==="idle"));
          if(route==="/map" && width===390){
            await page.getByTestId("input-support-subject").fill("Navigation fixture");
            await page.getByTestId("input-support-message").fill("This is an intercepted test request.");
            await page.getByTestId("button-submit-support").tap();
            await page.getByTestId("button-support-done").waitFor({state:"visible"});
            assert.deepEqual(supportRequests,[{username:"Fixture",email:"fixture@example.invalid",subject:"Navigation fixture",message:"This is an intercepted test request."}]);
            await page.getByTestId("button-support-done").tap();
          } else {
            await page.getByTestId("button-close-support-modal").tap();
          }
          await checkBook(false);
          assert.equal(await page.getByTestId("input-support-subject").count(),0);
          await button.tap(); await checkBook(true);
          await page.getByTestId("nav-item-home").tap();
          await page.waitForURL(url=>url.pathname==="/");
          await checkBook(false);
        }
        console.log("PASS "+label+" "+route+": real book artwork, same hit target, toggle, backdrop, Escape, pet-menu handoff");
      }
      assert.deepEqual(errors,[]);
    } finally { await context.close(); }
  }
} finally { await browser.close(); await server.close(); }
