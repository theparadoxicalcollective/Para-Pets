import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// Runs the REAL Janson overlay with isolated quest/world/auth fixtures.
// No production account, database, inventory or fishing records are modified.
const fixtureId = '/__janson-quest-fixture.tsx';
const fixture = `
import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { readStageViewportLayout } from '@/lib/stageViewport';
import JansonQuestOverlay from '@/components/JansonQuestOverlay';
import WorldScenePlayerPage from '@/pages/WorldScenePlayerPage';
import { getQueryFn } from '@/lib/queryClient';
import '@/index.css';

const client = new QueryClient({ defaultOptions: { queries: { queryFn:getQueryFn({on401:'returnNull'}), retry: false, refetchOnWindowFocus: false } } });
window.fixtureRefetchJanson = () => client.invalidateQueries({ queryKey: ['/api/quests/janson'] });
window.fixtureInvalidateFish=()=>client.invalidateQueries({queryKey:['/api/fishing/inventory'],refetchType:'none'});
function Fixture() {
  const [location] = useLocation();
  const layout = readStageViewportLayout(location);
  useEffect(() => {
    const stage = document.getElementById('game-stage');
    Object.assign(stage.style, {
      position: 'absolute', left: layout.left + 'px', top: layout.top + 'px',
      width: layout.designWidth + 'px', height: layout.designHeight + 'px', overflow: 'hidden',
    });
  }, [layout.left, layout.top, layout.designWidth, layout.designHeight]);
  return <>
    {createPortal(<WorldScenePlayerPage worldId="swamp" />,document.getElementById('game-viewport-scene'))}
    <JansonQuestOverlay />
  </>;
}
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={client}><Fixture /></QueryClientProvider>,
);`;

const server = await createServer({
  server: {host:'127.0.0.1',port:4176,strictPort:true},
  plugins: [{
    name:'isolated-janson-quest-fixture',
    resolveId:id=>id===fixtureId?id:null,
    load:id=>id===fixtureId?fixture:null,
    configureServer(server) {
      server.middlewares.use(async(req,res,next)=>{
        if(!req.headers.accept?.includes('text/html'))return next();
        res.setHeader('Content-Type','text/html');
        res.end(await server.transformIndexHtml(req.url,
          '<html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body>'+
          '<div id="game-stage" data-coordinate-owner="viewport" style="position:fixed;inset:0;overflow:hidden">'+
          '<div id="game-viewport-scene" style="position:absolute;inset:0;pointer-events:none;z-index:30"></div>'+
          '<div id="root" style="position:absolute;inset:0;pointer-events:none;z-index:15"></div>'+
          '<div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:40"></div></div>'+
          '<script type="module" src="/@vite/client"></script><script type="module" src="'+fixtureId+'"></script></body></html>'
        ));
      });
    }
  }]
});
await server.listen();
const browser = await chromium.launch({ headless:true, ...(process.env.CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]} : {}) });
const quest = (questKey,status,title) => ({
  questKey,title,status,description:'Catch and sell fish to help Janson.',
  progress:0,targetCount:3,coinReward:500,rewardItemName:null,rewardItemQuantity:0,
});
try {
  for(const [name,width,height,touch] of [
    ['compact phone',320,568,true],
    ['Android phone',360,800,true],
    ['tablet',834,1194,true],
    ['desktop portrait frame',1440,900,false],
  ]) {
    const context = await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,timezoneId:"UTC"});
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
    page.setDefaultTimeout(20000);
    await page.addInitScript(()=>localStorage.setItem("fishingTutorialSeen","true"));
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    let state={
      quests:[quest('catch_fish','available','Gone Fishing'),quest('sell_fish','locked','Sell Fish')],
      dailyQuest:quest('daily_catch_fish','locked','Daily Gone Fishing'),marketUnlocked:false,
    };
    const counts={starts:0,claims:0,sellStarts:0,saleAttempts:0,sold:0};
    let inventory=[{id:'fish-qa',shopItemId:'fish-shop',caughtAt:'2026-01-01',inAquarium:false,item:{id:'fish-shop',name:'QA Fish',starRarity:1}}];
    const art="data:image/svg+xml;base64,"+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#355d3a"/></svg>').toString("base64");
    const npc={id:"catalog-jenson",name:"Jenson",imageUrl:art,specialSkill:null,legacyLocationId:null};
    const scene={worldId:"swamp",groundLevel:1,groundTheme:"swamp",assets:[],interiorItems:[],linkedPages:[],npcs:[npc],
      placements:[{id:"jenson",worldId:"swamp",kind:"npc",npcId:npc.id,assetId:null,xPct:.5,yPct:.5,size:120,flipped:false,rotation:0,layer:0,decorEffects:[],decorSurface:"ground",shopItemIds:[],shopItemPlacements:[]} ]};
    let inventoryFails=false;
    let saleFails=true;
    await page.route('**/api/**',route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/api/auth/me')return route.fulfill({json:{id:'janson-qa',username:'QA',isAdmin:false,coins:500}});
      if(path==='/api/worlds/swamp/player-scene')return route.fulfill({json:scene});
      if(path==='/api/fishing/equipment')return route.fulfill({json:{equipment:null,poleItem:null,baitItem:null,poleUsesLeft:null}});
      if(path==='/api/quests/janson'&&route.request().method()==='GET')return route.fulfill({json:state});
      if(path==='/api/quests/janson/catch_fish/start'){
        counts.starts++;
        state={...state,quests:state.quests.map(q=>q.questKey==='catch_fish'?{...q,status:'accepted'}:q)};
        return route.fulfill({json:state});
      }
      if(path==='/api/quests/janson/catch_fish/claim'){
        counts.claims++;
        state={...state,quests:state.quests.map(q=>q.questKey==='catch_fish'?{...q,status:'claimed'}:{...q,status:'available'})};
        return route.fulfill({json:{...state,newCoinBalance:500,coinsGranted:500,itemGranted:null}});
      }
      if(path==='/api/quests/janson/sell_fish/start'){
        counts.sellStarts++;
        assert.equal(state.quests[0].status,'claimed','fishing reward must be claimed before sale chapter');
        state={...state,marketUnlocked:true,quests:state.quests.map(q=>q.questKey==='sell_fish'?{...q,status:'accepted'}:q)};
        return route.fulfill({json:state});
      }
      if(path==='/api/fishing/inventory')return inventoryFails
        ? route.fulfill({status:503,json:{message:'Retry inventory'}}) : route.fulfill({json:inventory});
      if(path==='/api/fishing/sell'){
        counts.saleAttempts++;
        assert.deepEqual(route.request().postDataJSON(),{fishIds:['fish-qa']});
        if(saleFails)return route.fulfill({status:503,json:{message:'Try again'}});
        counts.sold++; inventory=[];
        state={...state,quests:state.quests.map(q=>q.questKey==='sell_fish'?{...q,status:'accepted',progress:1}:q)};
        return route.fulfill({json:{sold:1,coinsEarned:5,newBalance:505}});
      }
      if(path==='/api/world/swamp/locations')return route.fulfill({json:[{id:'bayou-pond',worldId:'swamp',type:'fishing',name:'Bayou Fishing Spot',isShop:false,bgUrl:art}]});
      if(path==='/api/shop/__npc_catalog__')return route.fulfill({json:[]});
      return route.fulfill({json:[]});
    });
    const activate=async target=>touch?target.tap():target.click();
    await page.goto('http://127.0.0.1:4176/world/swamp');
    const talk=page.getByTestId('button-talk-janson');
    await talk.waitFor({state:'visible'});
    await activate(talk);
    const dialog=page.getByTestId('janson-quest-dialog');
    await dialog.waitFor({state:'visible'});
    const clock=async iso=>{await page.clock.setFixedTime(new Date(iso));await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));};
    await clock("2026-11-27T19:00:00Z");
    await talk.waitFor({state:'detached'});await dialog.waitFor({state:'hidden'});
    assert.equal(counts.starts,0);
    await clock("2026-11-28T06:00:00Z");
    await activate(talk);await dialog.waitFor({state:'visible'});
    const layout=await dialog.evaluate(el=>{
      const rect=el.getBoundingClientRect();
      const hud=document.getElementById('game-viewport-hud').getBoundingClientRect();
      const style=getComputedStyle(el);
      return {top:rect.top,bottom:rect.bottom,height:rect.height,
        hudTop:hud.top,hudBottom:hud.bottom,hudHeight:hud.height,
        overflowY:style.overflowY,maxHeight:parseFloat(style.maxHeight)};
    });
    assert.equal(layout.overflowY,'auto',name+': Janson dialog must be scrollable');
    assert.ok(layout.maxHeight<=layout.hudHeight-47,name+': dialog maxHeight must use HUD height');
    assert.ok(layout.top>=layout.hudTop-1&&layout.bottom<=layout.hudBottom+1,name+': dialog must fit game HUD');
    // Test actual interaction when quest copy/errors exceed the available height.
    // The synthetic overflow is confined to this isolated browser fixture.
    await dialog.evaluate(el=>{
      const extra=document.createElement('p');
      extra.textContent='Long translated quest guidance. '.repeat(120);
      el.insertBefore(extra,el.lastElementChild);
    });
    const overflow=await dialog.evaluate(el=>({scrollHeight:el.scrollHeight,clientHeight:el.clientHeight}));
    assert.ok(overflow.scrollHeight>overflow.clientHeight,name+': dialog must scroll long content');
    await activate(page.getByTestId('button-start-janson-catch_fish'));
    await dialog.waitFor({state:'hidden'});
    await page.getByTestId('fishing-page').waitFor({state:'visible'});
    assert.match(page.url(),/\/world\/swamp$/);
    await activate(page.getByTestId('button-close-fishing'));
    assert.equal(counts.starts,1,name+': first quest must start once');
    // Simulate the server confirming catch progress; use the SAME query
    // invalidation the live UI receives, not a fake DOM/state transition.
    state={...state,quests:state.quests.map(q=>q.questKey==='catch_fish'?{...q,status:'completed',progress:3}:q)};
    await page.evaluate(()=>window.fixtureRefetchJanson());
    await activate(talk);
    await page.getByTestId('button-claim-janson-at-npc-catch_fish').waitFor({state:'visible'});
    await activate(page.getByTestId('button-claim-janson-at-npc-catch_fish'));
    await page.getByText(/Reward claimed!/).waitFor({state:'visible'});
    assert.equal(counts.claims,1,name+': first reward must be claimed exactly once');
    // Accept the real sale chapter: its confirmed response must open the
    // real market in the published new world even before the quest is claimed.
    await activate(page.getByTestId('button-start-janson-sell_fish'));
    await page.getByTestId('sell-fish-blocking-page').waitFor({state:'visible'});
    assert.equal(counts.sellStarts,1);
    await activate(page.getByTestId('button-fish-item-fish-qa'));
    await page.getByTestId('button-remove-from-cart-fish-qa').waitFor({state:'visible'});
    if (!touch) {
      // Mouse capture must preserve both ordinary click selection and drag.
      await activate(page.getByTestId('button-remove-from-cart-fish-qa'));
      const fish=await page.getByTestId('button-fish-item-fish-qa').boundingBox();
      const zone=await page.getByTestId('sell-drop-zone').boundingBox();
      await page.mouse.move(fish.x+fish.width/2,fish.y+fish.height/2);
      await page.mouse.down();
      await page.mouse.move(zone.x+zone.width/2,zone.y+zone.height/2,{steps:8});
      await page.mouse.up();
      await page.getByTestId('button-remove-from-cart-fish-qa').waitFor({state:'visible'});
    }
    const confirm=page.getByTestId('button-confirm-sell');
    const isSaleResponse=response=>new URL(response.url()).pathname==='/api/fishing/sell' && response.request().method()==='POST';
    // Wait for the actual POST response: the button can still be enabled
    // immediately after a click, before the mutation's pending render.
    const [failedSale]=await Promise.all([page.waitForResponse(isSaleResponse),activate(confirm)]);
    assert.equal(failedSale.status(),503,name+': first sale must fail');
    await page.waitForFunction(()=>document.querySelector('[data-testid="button-confirm-sell"]')?.disabled===false);
    assert.equal(counts.saleAttempts,1);
    assert.equal(counts.sold,0);
    await page.getByTestId('button-remove-from-cart-fish-qa').waitFor({state:'visible'});
    saleFails=false;
    const [retriedSale]=await Promise.all([page.waitForResponse(isSaleResponse),activate(confirm)]);
    assert.equal(retriedSale.status(),200,name+': retry must succeed');
    await page.getByTestId('button-find-fishing-spots-from-market').waitFor({state:'visible'});
    assert.equal(counts.saleAttempts,2);
    assert.equal(counts.sold,1);
    await activate(page.getByTestId('button-find-fishing-spots-from-market'));
    await page.getByTestId('sell-fish-blocking-page').waitFor({state:'detached'});
    await page.getByTestId('fishing-page').waitFor({state:'visible'});
    assert.match(page.url(),/\/world\/swamp$/);
    await activate(page.getByTestId('button-close-fishing'));
    // A failed inventory request has its own retry, never a false empty bag.
    inventoryFails=true;
    await page.evaluate(()=>window.fixtureInvalidateFish());
    await activate(talk);
    await activate(page.getByTestId('button-janson-fish-market'));
    await page.getByTestId('button-retry-fish-inventory').waitFor({state:'visible'});
    inventoryFails=false;
    await activate(page.getByTestId('button-retry-fish-inventory'));
    await page.getByTestId('button-find-fishing-spots-from-market').waitFor({state:'visible'});
    await activate(page.getByTestId('button-close-sell-fish'));
    await page.goto('http://127.0.0.1:4176/world/swamp?openFishMarket=1');
    await page.getByTestId('sell-fish-blocking-page').waitFor({state:'visible'});
    await activate(page.getByTestId('button-close-sell-fish'));
    await page.getByTestId('sell-fish-blocking-page').waitFor({state:'detached'});
    await page.waitForURL(/\/world\/swamp$/);
    assert.deepEqual(errors,[],name+': no React/browser errors');
    console.log('PASS '+name+': real Janson dialog fits HUD, scrolls long copy, starts fishing, claims reward, opens sale chapter, taps/ retries sale and recovers empty/error inventory');
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
