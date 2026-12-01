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
  'const user={id:"fixture",username:"Fixture",coins:0,profileImage:null,isAdmin:false,activePetId:null};',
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
      page.on("pageerror",error=>errors.push(error.message));
      await page.route("**/api/**",route=>{
        const path=new URL(route.request().url()).pathname;
        return route.fulfill({json:path==="/api/quests/daily"?{quests:[{
          id:"ready",quest_key:"feed_pet",title:"Feed a pet",description:"Feed a pet",
          target_count:1,progress:1,completed:true,reward_claimed:false,coin_reward:5,
        }]}:path==="/api/quests/janson"?{quests:[]}:path==="/api/friends/requests/count"?{count:2}:{}});
      });
      const button=page.getByTestId("button-floating-nav");
      const fanBacking=page.getByTestId("floating-nav-fan-backing");
      async function checkBook(open) {
        await page.waitForFunction(open=>{
          const button=document.querySelector('[data-testid="button-floating-nav"]');
          const image=button?.querySelector("img");
          return button?.getAttribute("aria-expanded")===String(open) &&
            image?.currentSrc.includes(open?"OpenedNavigationBook.png":"ClosedNavigationBook.png") &&
            image.complete && image.naturalWidth>0;
        },open);
        if (!open) assert.equal(await fanBacking.count(),0,"the fan backing disappears when closed");
      }
      for (const route of ["/","/map"]) {
        await page.goto("http://127.0.0.1:4196"+route);
        await checkBook(false);
        const before=await button.boundingBox();
        if(route==="/") {
          assert.equal(before.width,64);
          assert.ok(Math.abs(before.y+before.height/2-196)<=20,
            label+": larger book is centered on the old Map slot");
          for(const id of ["map","quest","pvp"])assert.equal(await page.getByTestId("nav-item-"+id).count(),0);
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
        if(route==="/") {
          assert.equal(await fanBacking.count(),0,"Home keeps its existing menu");
          const panel=page.getByTestId("home-realm-nav-panel");
          await page.waitForFunction(()=>document.querySelector('[data-testid="home-realm-nav-panel"]')
            ?.getAnimations({subtree:true}).every(a=>a.playState==="finished"||a.playState==="idle"));
          const tiles=await panel.locator("button").evaluateAll(els=>els.map(el=>{
            const r=el.getBoundingClientRect(), target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            return {id:el.dataset.testid,x:r.x,y:r.y,w:r.width,h:r.height,hit:target===el||el.contains(target)};
          }));
          assert.deepEqual(tiles.map(t=>t.id),["map","quest","pvp","keepers","badges","pethouse",
            "market","cards","aquarium","inventory","bag","support"].map(id=>"nav-item-"+id));
          assert.equal(await page.getByTestId("nav-item-home").count(),0,"Main is hidden on Home only");
          const left=tiles.filter(t=>Math.abs(t.y+t.h/2-before.y-before.height/2)<1);
          assert.deepEqual(left.map(t=>t.id),["nav-item-map","nav-item-quest","nav-item-pvp"]);
          assert.ok(left.every((t,i)=>t.x+t.w<=(i?left[i-1].x:before.x)),"top row reads from the book toward the left");
          const down=tiles.filter(t=>Math.abs(t.x+t.w/2-before.x-before.width/2)<1&&t.y>=before.y+before.height);
          assert.deepEqual(down.map(t=>t.id),tiles.slice(3,3+down.length).map(t=>t.id));
          assert.ok(down.every((t,i)=>!i||t.y>=down[i-1].y+down[i-1].h),"right column runs downward");
          if(height>=700)assert.equal(down.length,9,"all nine destinations fit down a regular phone or tablet");
          else assert.ok(down.length<9,"short phones wrap only the overflow");
          const chrome=await panel.locator(".home-realm-nav__icon").evaluateAll(els=>els.map(el=>{
            const css=getComputedStyle(el),r=el.getBoundingClientRect(),art=el.querySelector("img").getBoundingClientRect();
            return {radius:css.borderRadius,border:css.borderStyle,bg:css.backgroundImage,w:r.width,h:r.height,art:art.width,centered:Math.abs(art.x+art.width/2-r.x-r.width/2)<1};
          }));
          assert.ok(chrome.every(c=>c.radius==="50%"&&c.border==="solid"&&c.bg.includes("radial-gradient")&&c.w===c.h&&c.centered),"each icon has centered matching circular chrome");
          assert.ok(chrome[0].art>chrome[1].art&&chrome[0].art>chrome[2].art,"Map art is larger without changing its frame");
          for(const t of tiles){
            assert.ok(t.w>=44&&t.h>=44&&t.x>=0&&t.y>=0&&t.x+t.w<=width&&t.y+t.h<=height&&t.hit,
              label+": all tiles fit and receive touch: "+JSON.stringify(t));
          }
          for(let i=0;i<tiles.length;i++)for(let j=i+1;j<tiles.length;j++){
            const a=tiles[i],b=tiles[j];
            assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,
              label+": no overlapping menu hit targets");
          }
          assert.equal(await page.getByTestId("nav-item-quest").getByLabel("Quest reward ready to claim").count(),1);
          assert.equal(await page.getByTestId("badge-quest-notification").count(),0);
          if(process.env.NAV_SMOKE_SCREENSHOTS)await page.screenshot({path:process.env.NAV_SMOKE_SCREENSHOTS+"/"+label.replaceAll(" ","-")+".png"});
        } else {
          await fanBacking.waitFor({state:"visible"});
          await page.waitForFunction(()=>[...document.querySelectorAll('[data-testid^="nav-item-"]')]
            .every(el=>el.getAnimations().every(a=>a.playState==="finished"||a.playState==="idle")));
          const fan=await fanBacking.evaluate(svg=>{
            const r=svg.getBoundingClientRect(), path=svg.querySelector("path");
            const covers=(x,y)=>path.isPointInFill(new DOMPoint(x-r.left,y-r.top));
            const items=[...document.querySelectorAll('[data-testid^="nav-item-"]')].map(el=>{
              const b=el.getBoundingClientRect(), x=b.x+b.width/2, y=b.y+b.height/2;
              const label=el.querySelector("[data-nav-label]").getBoundingClientRect();
              const hit=document.elementFromPoint(x,y);
              const isVertical=b.y<svg.getBoundingClientRect().bottom-90;
              return {id:el.dataset.testid,icon:covers(x,y),
                label:covers(label.left,label.top)&&covers(label.right,label.bottom),
                labelClear:!isVertical||label.right<b.left,
                hit:el===hit||el.contains(hit)};
            });
            return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,items,
              decorative:svg.getAttribute("aria-hidden")==="true"&&getComputedStyle(svg).pointerEvents==="none",
              translucent:path.getAttribute("fill")==="rgba(5,17,12,0.88)",
              fades:!path.hasAttribute("stroke")&&!!path.getAttribute("filter")&&!!svg.querySelector("feGaussianBlur"),
              emptyCorner:!covers(r.left+10,r.top+10)};
          });
          assert.ok(fan.x>=0&&fan.y>=0&&fan.right<=width&&fan.bottom<=height,label+": fan backing fits viewport");
          assert.ok(fan.decorative&&fan.translucent&&fan.fades&&fan.emptyCorner,"only the icon rails are darkened");
          assert.equal(fan.items.length,12);
          for(const item of fan.items)assert.ok(item.icon&&item.label&&item.labelClear&&item.hit,
            label+": icon and label are backed without blocking taps: "+JSON.stringify(item));
          if(process.env.NAV_SMOKE_SCREENSHOTS)await page.screenshot({path:process.env.NAV_SMOKE_SCREENSHOTS+"/"+label.replaceAll(" ","-")+"-fan.png"});
        }
        await button.tap(); await checkBook(false);
        await button.tap(); await checkBook(true);
        await page.touchscreen.tap(5,height/2); await checkBook(false);
        await button.tap(); await checkBook(true);
        await page.keyboard.press("Escape"); await checkBook(false);
        await button.tap(); await checkBook(true);
        await page.evaluate(()=>window.dispatchEvent(new Event("para-pets:pet-menu-open")));
        await checkBook(false);
        if(route==="/map") {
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
