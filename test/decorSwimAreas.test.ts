import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { gameSettings, shopItems } from "../shared/schema";
import { decorSwimKey, removeDecorSwimArea, readDecorSwimAreas, validDecorSwimAreas, DECOR_SWIM_AREA_LIMIT, DECOR_SWIM_FISH_LIMIT } from "../shared/decorSwimAreas";
import { DecorSwimInputError, prepareDecorSwimAreas, saveDecorSwimAreas, withDecorSwimScenes } from "../server/decorSwimAreas";
import { decorHabitatClip, planDecorHabitat } from "../client/src/lib/decorFishHabitat";
import { planWorldFishMotion } from "../client/src/lib/worldFishMotion";
import { containsSwimAreaPoint, reshapeSwimArea, type WorldSwimArea, type WorldFishCatalogEntry, type WorldSwimFish } from "../shared/worlds/worldSwimAreas";

const asset = randomUUID(), fishId = randomUUID();
const fish = { id: randomUUID(), fishId, x: .4, y: .6 };
const area: WorldSwimArea = { id: randomUUID(), buildingId: null, groundLevel: 1, x: .2, y: .3, width: .6, height: .3, fish: [fish] };
const catalog: WorldFishCatalogEntry[] = [{id: fishId, name: "Fish", imageUrl: "/fish.png", facingDirection: "left", starRarity: 2, fishSwimZone: "full"}];

test("decor bounds are local and have independent area and total fish budgets", () => {
  assert.ok(validDecorSwimAreas([area]));
  assert.ok(validDecorSwimAreas([]));
  assert.equal(validDecorSwimAreas([{...area, buildingId: randomUUID()}]), false);
  assert.equal(validDecorSwimAreas([{...area, groundLevel: 2}]), false);
  assert.equal(validDecorSwimAreas([{...area, width: .9}]), false);
  assert.equal(validDecorSwimAreas(Array.from({length: DECOR_SWIM_AREA_LIMIT + 1}, () => ({...area, id: randomUUID(), fish: []}))), false);
  assert.equal(validDecorSwimAreas([area, {...area, id: randomUUID(), fish: Array.from({length: DECOR_SWIM_FISH_LIMIT}, () => ({...fish,id:randomUUID()}))}]), false);
  assert.deepEqual(readDecorSwimAreas("bad"), []);
  assert.deepEqual(readDecorSwimAreas(JSON.stringify([area])), [area]);
  assert.equal(new Set(["world", "park", "home"].map(scope => decorSwimKey(scope as "world" | "park" | "home", asset))).size, 3);
});

test("save validates the real fish catalog, strips untrusted artwork and does not overwrite omitted settings", async () => {
  const writes: unknown[] = [], deletes: unknown[] = [];
  let available = catalog;
  const db = {
    select: () => ({from: (table: unknown) => {assert.equal(table, shopItems);return {where: async () => available};}}),
    insert: (table: unknown) => {assert.equal(table,gameSettings);return {values: (row: unknown) => ({onConflictDoUpdate: async () => {writes.push(row);}})};},
    delete: (table: unknown) => {assert.equal(table,gameSettings);return {where: async (filter: unknown) => {deletes.push(filter);}};},
  } as any;
  assert.equal(await prepareDecorSwimAreas(db, undefined), undefined);
  const shaped=reshapeSwimArea(area,area,0,{x:.36,y:.38})!;
  const safe = await prepareDecorSwimAreas(db, [{...shaped, imageUrl:"fake", fish:[{...fish, price:500, imageUrl:"fake"}]}]);
  assert.deepEqual(safe,[shaped]);
  await saveDecorSwimAreas(db,"home",asset,safe);
  assert.equal((writes[0] as {key:string}).key,decorSwimKey("home",asset));
  assert.deepEqual(JSON.parse((writes[0] as {value:string}).value),[shaped]);
  await saveDecorSwimAreas(db,"home",asset,undefined);
  assert.equal(writes.length,1); assert.equal(deletes.length,0);
  await saveDecorSwimAreas(db,"home",asset,[]);
  assert.equal(deletes.length,1);
  available = [];
  await assert.rejects(prepareDecorSwimAreas(db,[area]),DecorSwimInputError);
  await assert.rejects(prepareDecorSwimAreas(db,[{...area,x:-1}]),DecorSwimInputError);
});

test("scene loading batches linked decor copies and ignores deleted fish, non-decor, and unsaved layouts", async () => {
  const deleted = {...fish,id:randomUUID(),fishId:randomUUID()};
  const rows = [{key:decorSwimKey("park",asset), value:JSON.stringify([{...area,fish:[fish,deleted]}])}];
  const reads: unknown[] = [];
  const db = {select: () => ({from: (table: unknown) => {
    reads.push(table);return {where: async () => table === gameSettings ? rows : catalog};
  }})} as any;
  const items = [{id:"copy1",group:asset}, {id:"copy2",group:asset}, {id:"non-decor",group:null}, {id:"unsaved",group:randomUUID()}];
  const result = await withDecorSwimScenes(db,"park",items,row=>row.group) as (typeof items[number] & {decorSwim?: {swimAreas: WorldSwimArea[],swimFish: WorldFishCatalogEntry[]}})[];
  assert.deepEqual(result[0].decorSwim,{swimAreas:[area],swimFish:catalog});
  assert.equal(result[0].decorSwim,result[1].decorSwim);
  assert.equal(result[2].decorSwim,undefined);
  assert.equal(result[3].decorSwim,undefined);
  assert.deepEqual(reads,[gameSettings,shopItems]);
});

test("motion remains within the authored decor rectangle and scales proportionally with its square", () => {
  const map = new Map(catalog.map(f => [f.id,f]));
  const tracks = [80,400,1000].map(size => planWorldFishMotion(area.fish,map,area.width*size,area.height*size,size/400)[0]);
  for (const [index,size] of [80,400,1000].entries()) {
    for (const p of tracks[index].points) {
      assert.ok(p.x >= 0 && p.x+tracks[index].size <= area.width*size+1e-8);
      assert.ok(p.y >= 0 && p.y+tracks[index].size <= area.height*size+1e-8);
    }
    assert.ok(Math.abs(tracks[index].size/size-tracks[0].size/80)<1e-8);
  }
});

test("fish sprites and interpolated paths remain wholly inside distorted decor areas at every size", () => {
  const shaped=reshapeSwimArea(area,area,0,{x:.48,y:.39})!;
  const trapezoid=reshapeSwimArea(shaped,shaped,2,{x:.7,y:.6})!;
  const entries=[catalog[0],{...catalog[0],id:randomUUID(),starRarity:5,fishSwimZone:"bottom"}];
  const placements=[fish,{...fish,id:randomUUID(),fishId:entries[1].id}];
  const map=new Map(entries.map(f=>[f.id,f]));
  for(const size of [80,400,1000]) {
    const b={x:0,y:0,width:trapezoid.width*size,height:trapezoid.height*size};
    for(const track of planWorldFishMotion(placements,map,b.width,b.height,size/400,trapezoid.corners)) {
      assert.ok(track.size>0);
      track.points.slice(0,-1).forEach((p,i)=>{
        const next=track.points[i+1];
        for(const t of [0,.25,.5,.75,1]) for(const dx of [0,track.size]) for(const dy of [0,track.size]) {
          assert.ok(containsSwimAreaPoint(trapezoid,b,{x:p.x+(next.x-p.x)*t+dx,y:p.y+(next.y-p.y)*t+dy}));
        }
      });
      assert.ok(new Set(track.points.map(p=>p.x)).size>1);
    }
  }
});

test("decor uses the same proportional sizing on every device, with a large single fish, medium pairs and small crowded schools", () => {
  const common = catalog[0];
  const entries = [common, ...[2,3,4,5].map((starRarity,i)=>({...common,id:`species-${i}`,starRarity}))];
  const map = new Map(entries.map(e=>[e.id,e]));
  const one = [fish];
  const two = [...one,{...fish,id:"two",fishId:entries[1].id}];
  const three = [...two,{...fish,id:"three",fishId:entries[2].id}];
  const sameSpecies = Array.from({length:12},(_,i)=>({...fish,id:`school-${i}`}));
  for (const corners of [undefined, [{x:.25,y:0},{x:1,y:.15},{x:.75,y:1},{x:0,y:.8}] as const]) {
    // The density ladder should continue to work even in an isometric pond.
    const shape = corners ? corners.map(p=>({...p})) as NonNullable<WorldSwimArea["corners"]> : undefined;
    const plan = (list: readonly WorldSwimFish[],w=320,h=240,scale=1) => planWorldFishMotion(list,map,w,h,scale,shape,"decor");
    const solo = plan(one)[0], pair = plan(two)[0], crowded = plan(three)[0];
    assert.ok(solo.size > pair.size && pair.size > crowded.size, "1, 2, 3+ species progressively shrink");
    assert.ok(plan(sameSpecies)[0].size < crowded.size, "large same-species schools stay comfortably sized");
    assert.ok(plan(one,28,16)[0].size < solo.size * .15, "one fish in a tiny pond remains tiny");
    const rarities = plan(entries.map((entry,i)=>({...fish,id:`rarity-${i}`,fishId:entry.id}))).map(t=>t.size);
    assert.equal(rarities[0],rarities[1]);
    for(let i=2;i<rarities.length;i++)assert.ok(rarities[i]>rarities[i-1], "rarity still controls relative size");
    for(const zoom of [.2,2.5]){
      const scaled=plan(one,320*zoom,240*zoom,zoom)[0];
      assert.ok(Math.abs(scaled.size/zoom-solo.size)<1e-7);
      assert.equal(scaled.duration,solo.duration,"camera scale does not change swim pace");
      scaled.points.forEach((p,i)=>{
        assert.ok(Math.hypot(p.x/zoom-solo.points[i].x,p.y/zoom-solo.points[i].y)<1e-7);
      });
    }
  }
});

test("decor fish start schooling earlier and cruise across more of a slanted pond without leaving it", () => {
  const entry = catalog[0];
  const other = {...entry,id:"rare",starRarity:4};
  const map = new Map([[entry.id,entry],[other.id,other]]);
  const members = Array.from({length:8},(_,i)=>({...fish,id:`minnow-${i}`,x:i%2?.8:.2,y:i<4?.3:.7}));
  const rare = [{...fish,id:"rare-a",fishId:other.id},{...fish,id:"rare-b",fishId:other.id}];
  const shape: NonNullable<WorldSwimArea["corners"]> = [{x:.25,y:0},{x:1,y:.2},{x:.75,y:1},{x:0,y:.8}];
  const w=320,h=180,b={x:0,y:0,width:w,height:h};
  const tracks=planWorldFishMotion([...members,...rare],map,w,h,1,shape,"decor");
  const solo={...fish,id:"decor-solo"};
  const old=planWorldFishMotion([solo],map,w,h,1,shape)[0];
  const single=planWorldFishMotion([solo],map,w,h,1,shape,"decor")[0];
  assert.ok(single.duration < old.duration*.72);
  assert.ok(Math.max(...single.points.map(p=>p.x))-Math.min(...single.points.map(p=>p.x)) > w*.25);
  for(const t of tracks){
    assert.ok(t.duration<52, "shorter, visibly active decor cycle");
    assert.deepEqual(t.points[0],t.points[8]);
    for(const [i,p] of t.points.slice(0,-1).entries()){
      const next=t.points[i+1];
      for(const u of [0,.2,.5,.8,1]) for(const x of [0,t.size]) for(const y of [0,t.size]){
        assert.ok(containsSwimAreaPoint({corners:shape},b,{x:p.x+(next.x-p.x)*u+x,y:p.y+(next.y-p.y)*u+y}),"every interpolated sprite fits the authored shape");
      }
      if(next.x!==p.x)assert.equal(t.facing[i],entry.facingDirection==="left"?(next.x>p.x?-1:1):(next.x>p.x?1:-1));
    }
  }
  for(const group of [tracks.slice(0,4),tracks.slice(4,8)]){
    assert.ok(group.every(t=>t.duration===group[0].duration));
    for(let i=1;i<4;i++){
      assert.ok(group.every(t=>Math.sign(t.points[i+1].x-t.points[i].x)===Math.sign(group[0].points[i+1].x-group[0].points[i].x)));
      assert.equal(new Set(group.map(t=>JSON.stringify(t.points[i]))).size,4,"school members do not stack");
      assert.ok(Math.max(...group.map(t=>t.points[i].x))-Math.min(...group.map(t=>t.points[i].x))<w*.4);
    }
  }
  assert.notEqual(tracks[0].duration,tracks[4].duration,"different schools have independent rhythms");
  assert.notEqual(tracks[8].duration,tracks[9].duration,"rare fish do not join a school");
});

test("decor bottom dwellers still stay in the bottom band and roam locally", () => {
  const bottom = {...catalog[0],fishSwimZone:"bottom"};
  const map=new Map([[bottom.id,bottom]]);
  const tracks=planWorldFishMotion([{...fish,x:.27,y:.96},{...fish,id:"neighbor",x:.30,y:.95},{...fish,id:"far",x:.9,y:.94}],map,250,120,1,undefined,"decor");
  assert.equal(tracks[0].duration,tracks[1].duration);
  assert.notEqual(tracks[0].duration,tracks[2].duration);
  for(const t of tracks){
    assert.ok(t.points.some(p=>Math.abs(p.x-t.points[0].x)>3));
    for(const p of t.points){
      assert.ok(p.y+t.size>=120*.9-1e-8 && p.y+t.size<=120+1e-8);
      assert.ok(Math.abs(p.x-t.points[0].x)<=250*.11+1e-8);
    }
  }
});

test("decor windows share every existing fish, including when an authored window is removed", () => {
  const second = {...area,id:randomUUID(),x:.05,y:.05,width:.15,height:.15,fish:[{...fish,id:randomUUID()}]};
  const third = {...area,id:randomUUID(),x:.7,y:.65,width:.2,height:.2,fish:[]};
  const old=[area,second,third];
  const removed=removeDecorSwimArea(old,area.id);
  assert.deepEqual(removed.map(a=>a.id),[second.id,third.id]);
  assert.deepEqual(removed.flatMap(a=>a.fish.map(f=>f.id)).sort(),old.flatMap(a=>a.fish.map(f=>f.id)).sort());
  assert.ok(validDecorSwimAreas(removed));
  assert.deepEqual(readDecorSwimAreas(JSON.stringify(old)),old,"legacy nested placements remain valid");
  assert.equal(removeDecorSwimArea([area],area.id).length,0);
});

test("each pooled track visits all windows, crosses hidden gaps and retains a single fish id", () => {
  const windows: WorldSwimArea[] = [
    {...area,x:.05,y:.25,width:.22,height:.30},
    {...area,id:randomUUID(),x:.36,y:.12,width:.18,height:.23,fish:[]},
    {...area,id:randomUUID(),x:.60,y:.49,width:.15,height:.25,fish:[]},
    {...area,id:randomUUID(),x:.81,y:.20,width:.14,height:.22,fish:[{...fish,id:randomUUID()}]},
  ];
  const map=new Map(catalog.map(f=>[f.id,f]));
  const tracks=planDecorHabitat(windows,map,400);
  assert.equal(tracks.length,2);
  assert.equal(new Set(tracks.map(t=>t.id)).size,2);
  for(const track of tracks){
    const center=(p:{x:number,y:number})=>({x:(p.x+track.size/2)/400,y:(p.y+track.size/2)/400});
    for(const window of windows)assert.ok(track.points.some(p=>containsSwimAreaPoint(window,window,center(p))),"every fish visits even empty windows");
    assert.deepEqual(track.points[0],track.points[8]);
    assert.ok(track.points.slice(0,-1).some((p,i)=>[.25,.5,.75].some(t=>{
      const next=track.points[i+1],q=center({x:p.x+(next.x-p.x)*t,y:p.y+(next.y-p.y)*t});
      return !windows.some(w=>containsSwimAreaPoint(w,w,q));
    })),"fish move continuously across the intervening hidden artwork");
    assert.ok(track.points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
  }
  assert.equal(tracks[0].duration,tracks[1].duration,"same-species fish in different windows school together");
  for(let i=1;i<=4;i++) assert.notDeepEqual(tracks[0].points[i],tracks[1].points[i],"school keeps separate sprite positions");
  assert.equal(decorHabitatClip(windows,400).match(/M/g)?.length,4,"clip contains every polygon");
});

test("connected habitat sizing counts all species and does not mistake gaps for water", () => {
  const tiny = {...area,x:.03,y:.2,width:.06,height:.06};
  const distant = {...tiny,id:randomUUID(),x:.90,fish:[]};
  const large = {...area,x:.05,y:.1,width:.4,height:.45};
  const largeOther = {...large,id:randomUUID(),x:.55,fish:[]};
  const entries=[...catalog,{...catalog[0],id:randomUUID()},{...catalog[0],id:randomUUID()}];
  const map=new Map(entries.map(e=>[e.id,e]));
  const plan=(areas:WorldSwimArea[])=>planDecorHabitat(areas,map,400);
  const solo=plan([large,largeOther])[0];
  const pair=plan([large,{...largeOther,fish:[{...fish,id:randomUUID(),fishId:entries[1].id}]}])[0];
  const crowded=plan([large,{...largeOther,fish:entries.slice(1).map(e=>({...fish,id:randomUUID(),fishId:e.id}))}])[0];
  assert.ok(solo.size>pair.size && pair.size>crowded.size);
  assert.ok(plan([tiny,distant])[0].size<solo.size*.2);
  const shaped=reshapeSwimArea(large,large,0,{x:.18,y:.20})!;
  const warped=plan([shaped,largeOther]);
  assert.ok(warped.every(t=>t.points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))));
});
