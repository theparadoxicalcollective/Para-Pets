import assert from 'node:assert/strict';
import path from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium} from 'playwright';

// Real terrain painter, brush and depth calculations. Sprite rectangles and
// API responses are isolated fixtures; no production placements are changed.
const fixtureId='/__park-iso-fixture.tsx';
const fixture=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import PetParkTerrain from '@/components/PetParkTerrain';
import PetParkTerrainBrush from '@/components/PetParkTerrainBrush';
import {parkDepthIndex} from '@/lib/petParkDepth';
import '@/index.css';
function Fixture(){
 const [painting,setPainting]=useState(false),[petY,setPetY]=useState(.53);
 const [scale,setScale]=useState(.8);
 const [dirt,setDirt]=useState([{xPct:.5,yPct:.5,size:200}]);
 window.fixtureErase=()=>setDirt([]);
 const width=window.innerWidth,height=window.innerHeight;
 const panX=width/2-900*scale,panY=height/2-1350*scale;
 window.fixtureScale=setScale;window.fixturePetY=setPetY;
 return <div style={{position:'fixed',inset:0,overflow:'hidden'}}>
  <PetParkTerrain viewportWidth={width} viewportHeight={height} worldWidth={1800} worldHeight={2700} scale={scale} panX={panX} panY={panY} dirtPatches={dirt}/>
  {!painting&&<>
   <div data-testid="depth-building" style={{position:'absolute',left:width/2-100*scale,top:height/2-100*scale,width:200*scale,height:200*scale,background:'#4c7850',zIndex:parkDepthIndex({yPct:.5,worldHeight:2700,size:200,kind:'building',contact:.7,layer:10000})}}/>
   <div data-testid="depth-pet" style={{position:'absolute',left:width/2-70*scale,top:petY*2700*scale+panY-165*.75*scale,width:140*scale,height:165*scale,background:'#e5c474',zIndex:parkDepthIndex({yPct:petY,worldHeight:2700,size:165,kind:'pet'})}}/>
  </>}
  <button data-testid="paint" style={{position:'absolute',top:4,left:4,zIndex:9000000}} onClick={()=>setPainting(true)}>Paint</button>
  {painting&&<PetParkTerrainBrush viewportWidth={width} viewportHeight={height} sceneWidth={1800*scale} sceneHeight={2700*scale} worldWidth={1800} worldHeight={2700} panX={panX} panY={panY} scale={scale} raised={false} groundTheme="grass" onSaved={()=>{}} onExit={()=>setPainting(false)}/>}
 </div>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const server=await createServer({configFile:false,optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime','@tanstack/react-query']},root:path.resolve('client'),resolve:{alias:{'@':path.resolve('client/src'),'@shared':path.resolve('shared')}},plugins:[react(),{
 name:'park-iso-fixture',resolveId:id=>id===fixtureId?id:null,load:id=>id===fixtureId?fixture:null,
 configureServer(server){server.middlewares.use(async(req,res,next)=>{
  if(!req.headers.accept?.includes('text/html'))return next();
  res.setHeader('Content-Type','text/html');
  res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="'+fixtureId+'"></script></body></html>'));
 });}
}],server:{host:'127.0.0.1',port:4181,strictPort:true}});
await server.listen();const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}: {})});
try{
 for(const [name,width,height,touch] of [['phone',390,844,true],['tablet',834,1194,true],['desktop',600,900,false]]){
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch});
  const page=await context.newPage();page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const strokes=[], erases=[];
  await page.route('**/api/admin/pet-park/terrain-strokes',route=>{strokes.push(route.request().postDataJSON());return route.fulfill({status:201,json:{items:[]}});});
  await page.route('**/api/admin/pet-park/terrain-erase',route=>{erases.push(route.request().postDataJSON());return route.fulfill({json:{deleted:1}});});
  await page.goto('http://127.0.0.1:4181/fixture');
  await page.getByTestId('depth-pet').waitFor({state:'visible'});
  const hit=()=>page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.getAttribute('data-testid'),{x:width/2,y:height/2+4});
  assert.equal(await hit(),'depth-pet',name+': pet below an object must appear in front despite its old layer');
  await page.evaluate(()=>window.fixturePetY(.49));
  await page.waitForFunction(({x,y})=>document.elementFromPoint(x,y)?.getAttribute('data-testid')==='depth-building',{x:width/2,y:height/2+4});
  await page.getByTestId('paint').click();
  for(const scale of [.65,1.2]){
   await page.evaluate(s=>window.fixtureScale(s),scale);
   // During pinch frames the preview canvas reprojects without re-painting.
   // Wait for the short resting debounce before inspecting actual raster
   // pixels, and sample using the expanded canvas' on-screen bounds.
   await page.waitForFunction(()=>{
     const canvas=document.querySelector('[data-testid="pet-park-painterly-terrain"]');
     return !!canvas && canvas.dataset.parkCameraPreview==='false';
   },null,{timeout:12000});
   const samples=await page.getByTestId('pet-park-painterly-terrain').evaluate((canvas,{width,height,scale})=>{
    const ctx=canvas.getContext('2d'),rect=canvas.getBoundingClientRect();
    const pixel=(x,y)=>Array.from(ctx.getImageData(
      Math.round((x-rect.left)*canvas.width/rect.width),
      Math.round((y-rect.top)*canvas.height/rect.height),1,1).data);
    return [pixel(width/2,height/2),pixel(width/2+90*scale,height/2-40*scale)];
   },{width,height,scale});
   assert.ok(samples[0][0]>samples[0][1],name+': diamond center is dirt');
   assert.ok(samples[1][1]>samples[1][0],name+': bounding-box corner stays grass, not a rectangle');
  }
  await page.evaluate(()=>window.fixtureScale(.8));
  const from={x:width*.18,y:height*.22},to={x:width*.76,y:height*.22+width*.58*.5};
  const cdp=touch?await context.newCDPSession(page):null;
  if(cdp){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...from,id:1}]});
   for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from.x+(to.x-from.x)*i/8,y:from.y+(to.y-from.y)*i/8,id:1}]});
  }else{await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:8});}
  const tile=page.locator('[data-testid="pet-park-brush-mode"] > div.opacity-80').first();
  await tile.waitFor({state:'visible'});const box=await tile.boundingBox();
  assert.ok(Math.abs(box.width-2*box.height)<1);
  const preview=tile.locator('svg[aria-hidden="true"]');
  const clip=preview.locator('defs clipPath');
  const clipId=await clip.getAttribute('id');
  assert.ok(clipId,name+': terrain preview defines a rounded clip mask');
  assert.equal(await preview.locator('g').getAttribute('clip-path'),`url(#${clipId})`);
  assert.match(await clip.locator('path').getAttribute('d'),/Q/,name+': preview corners use curves');
  const shape=await clip.locator('path').evaluate(path=>[
    path.isPointInFill(new DOMPoint(120,60)),
    path.isPointInFill(new DOMPoint(0,0)),
    path.isPointInFill(new DOMPoint(120,1)),
  ]);
  assert.deepEqual(shape,[true,false,false],name+': preview fills the diamond center but not its corner or pointed tip');
  if(cdp)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.mouse.up();
  await page.waitForFunction(()=>!document.body.textContent.includes('Saving terrain…'));
  assert.equal(strokes.length,1);assert.ok(strokes[0].points.length>1);
  const p=strokes[0].points;
  for(let i=1;i<p.length;i++){
   const dx=(p[i].xPct-p[i-1].xPct)*1800,dy=(p[i].yPct-p[i-1].yPct)*2700;
   assert.ok(Math.abs(Math.abs(dx)-75)<1e-6&&Math.abs(Math.abs(dy)-37.5)<1e-6,'150-unit adjacent diamonds must share a slanted edge');
  }
  const eraser=page.getByRole('button',{name:'Toggle terrain eraser'});
  await eraser.click();
  assert.equal(await eraser.getAttribute('aria-pressed'),'true');
  const erased=page.waitForResponse(r=>r.url().endsWith('/terrain-erase') && r.request().method()==='POST');
  if(touch)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);
  await erased;
  assert.equal(erases.length,1);
  assert.equal(erases[0].type,'dirt_path');
  assert.deepEqual(erases[0].points,[{xPct:.5,yPct:.5}]);
  assert.equal(strokes.length,1,'erase must not create tiles');
  await page.waitForFunction(()=>!document.body.textContent.includes('Saving terrain…'));
  await page.evaluate(()=>window.fixtureErase());
  await page.waitForFunction(()=>{
    const c=document.querySelector('[data-testid="pet-park-painterly-terrain"]');
    if(!c)return false;
    const rect=c.getBoundingClientRect();
    const p=c.getContext('2d').getImageData(Math.round((innerWidth/2-rect.left)*c.width/rect.width),Math.round((innerHeight/2-rect.top)*c.height/rect.height),1,1).data;
    return p[1]>p[0];
  });
  await eraser.click();
  assert.equal(await eraser.getAttribute('aria-pressed'),'false');
  const repainted=page.waitForResponse(r=>r.url().endsWith('/terrain-strokes'));
  if(touch)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);
  await repainted;
  assert.equal(strokes.length,2,'turning off the eraser resumes painting');
  assert.deepEqual(errors,[]);
  await page.screenshot({path:'/tmp/park-isometric-'+name+'.png'});
  console.log('PASS '+name+': isometric pixels and previews, angled touch/mouse snapping, automatic front/back pet overlap');
  await context.close();
 }
}finally{await browser.close();await server.close();}
