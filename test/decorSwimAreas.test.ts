import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { gameSettings, shopItems } from "../shared/schema";
import { decorSwimKey, readDecorSwimAreas, validDecorSwimAreas, DECOR_SWIM_AREA_LIMIT, DECOR_SWIM_FISH_LIMIT } from "../shared/decorSwimAreas";
import { DecorSwimInputError, prepareDecorSwimAreas, saveDecorSwimAreas, withDecorSwimScenes } from "../server/decorSwimAreas";
import { planWorldFishMotion } from "../client/src/lib/worldFishMotion";
import { containsSwimAreaPoint, reshapeSwimArea, type WorldSwimArea, type WorldFishCatalogEntry } from "../shared/worlds/worldSwimAreas";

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
