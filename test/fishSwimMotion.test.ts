import test from "node:test";
import assert from "node:assert/strict";
import { fishArtFacingScale, fishRarityScale, fishSchoolKey, fishSeed, fishRandom } from "../client/src/lib/fishSwimMotion";
import { planWorldFishMotion } from "../client/src/lib/worldFishMotion";
import { aquariumFishBounds, aquariumFishSize, confineAquariumFish, makeSwimmer, stepAquariumFish, type AqFishEntry } from "../client/src/lib/aquariumFishMotion";
import { containsSwimAreaPoint, swimShapePoint, validSwimCorners, type SwimCorners, type WorldFishCatalogEntry } from "../shared/worlds/worldSwimAreas";

const entry = (id: string, starRarity: number, zone = "full", facing = "right"): WorldFishCatalogEntry => ({
  id, name: id, imageUrl: "/fish.png", starRarity, fishSwimZone: zone, facingDirection: facing,
});
const aquariumEntry = (id: string, species: WorldFishCatalogEntry, hasParts = false): AqFishEntry => ({ ...species, shopItemId: species.id, id, hasParts });
const catalog = new Map([
  entry("minnow", 1, "full", "left"), entry("goldfish", 2), entry("rare", 3, "bottom", "left"), entry("large", 4),
  entry("huge", 5, "bottom"), entry("loach", 1, "bottom", "left"),
].map(f => [f.id, f]));
const placed = (id: string, fishId: string, x = .3, y = .4) => ({id, fishId, x, y});
const fixedRandom = () => .5;

test("both renderers use original artwork direction, catalog species and a shared rarity ladder", () => {
  assert.equal(fishArtFacingScale("left", true), -1);
  assert.equal(fishArtFacingScale("left", false), 1);
  assert.equal(fishArtFacingScale("right", true), 1);
  assert.equal(fishArtFacingScale(null, false), -1);
  assert.equal(fishSchoolKey("one", {starRarity: 2}), "one:full");
  assert.equal(fishSchoolKey("one", {starRarity: 1, fishSwimZone: "bottom"}), "one:bottom");
  for (const rarity of [3,4,5]) assert.equal(fishSchoolKey("one", {starRarity: rarity}), null);
  const scale = [1,2,3,4,5].map(fishRarityScale);
  assert.equal(scale[0],scale[1]);
  for(let i=2;i<scale.length;i++) assert.ok(scale[i]>scale[i-1]);
});

test("world tracks are reproducible, have varied routes and orient with every horizontal segment", () => {
  const input = [placed("first","minnow",.1,.25),placed("second","minnow",.9,.7),
    placed("rare1","rare",.2,.2),placed("rare2","rare",.8,.8),placed("third","goldfish")];
  const tracks = planWorldFishMotion(input,catalog,400,240,1);
  assert.deepEqual(tracks,planWorldFishMotion(input,catalog,400,240,1));
  for(const track of tracks) {
    assert.deepEqual(track.points[0],track.points[8]); // seamless repeat
    assert.ok(track.points.some(p=>p.x!==track.points[0].x));
    for(let i=0;i<8;i++){
      const dx=track.points[i+1].x-track.points[i].x;
      if(dx!==0) assert.equal(track.facing[i],fishArtFacingScale(track.entry.facingDirection,dx>0));
    }
  }
  const [a,b,r,s,c]=tracks;
  assert.notDeepEqual(a.points.slice(0,3), b.points.slice(0,3));
  assert.equal(a.duration,b.duration);
  for(let i=3;i<=5;i++) {
    assert.ok(Math.abs(a.points[i].x-b.points[i].x)<65);
    assert.ok(Math.abs(a.points[i].y-b.points[i].y)<45);
  }
  assert.equal(Math.sign(a.points[5].x-a.points[3].x),Math.sign(b.points[5].x-b.points[3].x));
  assert.notDeepEqual(a.points.slice(6),b.points.slice(6));
  assert.notEqual(r.duration,s.duration);
  assert.notDeepEqual(r.points,s.points);
  assert.notEqual(a.duration,c.duration);
});

test("all world waypoints stay in their area, with bottom dwelling anchors at 90–100%", () => {
  const inputStart = [...catalog.keys()].map((id,i)=>placed("f"+i,id,i%2, i%2));
  for(const [w,h,scale] of [[400,240,1],[48,24,.3],[20,300,.5],[320,35,.6]]) {
    const tracks=planWorldFishMotion(inputStart,catalog,w,h,scale);
    const sizes=Object.fromEntries(tracks.map(t=>[t.entry.id,t.size]));
    assert.equal(sizes.minnow,sizes.goldfish);
    assert.ok(sizes.rare>sizes.minnow && sizes.large>sizes.rare && sizes.huge>sizes.large);
    for(const t of tracks) for(const p of t.points){
      assert.ok(p.x>=0&&p.x+t.size<=w+1e-8&&p.y>=0&&p.y+t.size<=h+1e-8);
      if(t.entry.fishSwimZone==="bottom") assert.ok(p.y+t.size>=h*.9-1e-8);
    }
  }
});

test("five scene fish use the full safe width and depth of a slanted tank", () => {
  // Like a perspective aquarium: long sloping top/floor and narrow sides.
  const corners: SwimCorners = [{x:0,y:0},{x:1,y:.24},{x:.96,y:1},{x:.02,y:.76}];
  const input = Array.from({length:5}, (_,i) => placed("tank-"+i,"minnow",.43+i*.025,.48));
  const width=320,height=155,b={x:0,y:0,width,height};
  const tracks=planWorldFishMotion(input,catalog,width,height,1,corners);
  for(const t of tracks){
    const xs=t.points.map(p=>p.x+t.size/2), ys=t.points.map(p=>p.y+t.size/2);
    assert.ok(Math.max(...xs)-Math.min(...xs)>width*.55, "fish reaches both ends of the tank");
    assert.ok(Math.max(...ys)-Math.min(...ys)>height*.28, "fish changes swimming depth");
    assert.deepEqual(t.points[0],t.points[8]);
    assert.ok(t.duration>=68);
    const anchor=swimShapePoint(corners,input.find(f=>f.id===t.id)!);
    assert.ok(Math.hypot(xs[0]-anchor.x*width,ys[0]-anchor.y*height)<1e-7,"safe authored start is unchanged");
    for(const [i,p] of t.points.slice(0,-1).entries()){
      const next=t.points[i+1];
      for(const u of [0,.25,.5,.75,1]) for(const x of [0,t.size]) for(const y of [0,t.size]){
        assert.ok(containsSwimAreaPoint({corners},b,{x:p.x+(next.x-p.x)*u+x,y:p.y+(next.y-p.y)*u+y}),"whole fish remains inside its swim outline");
      }
    }
  }
  for(let i=3;i<5;i++){
    assert.ok(tracks.every(t=>Math.sign(t.points[i+1].x-t.points[i].x)===Math.sign(tracks[0].points[i+1].x-tracks[0].points[i].x)));
    assert.equal(new Set(tracks.map(t=>JSON.stringify(t.points[i]))).size,5,"school members remain distinct");
  }
  for(const zoom of [.3,2]){
    const scaled=planWorldFishMotion(input,catalog,width*zoom,height*zoom,zoom,corners);
    scaled.forEach((t,i)=>{
      assert.equal(t.duration,tracks[i].duration);
      assert.ok(Math.abs(t.size/zoom-tracks[i].size)<1e-7);
      t.points.forEach((p,j)=>assert.ok(Math.hypot(p.x/zoom-tracks[i].points[j].x,p.y/zoom-tracks[i].points[j].y)<1e-7));
    });
  }
});

test("a separate sloping floor habitat does not become a free-swimming route", () => {
  const corners: SwimCorners = [{x:0,y:0},{x:1,y:.2},{x:.98,y:1},{x:.02,y:.8}];
  const w=320,h=60,b={x:0,y:0,width:w,height:h};
  const t=planWorldFishMotion([placed("floor","loach",.5,.98)],catalog,w,h,1,corners)[0];
  for(const p of t.points){
    assert.ok(Math.abs(p.x-t.points[0].x)<w*.12,"bottom dweller roams locally");
    const floorY=h*(.8+.2*(p.x+t.size/2)/w);
    assert.ok(p.y+t.size>floorY-h*.17,"bottom dweller remains near the sloped floor");
    for(const x of [0,t.size])for(const y of [0,t.size]){
      assert.ok(containsSwimAreaPoint({corners},b,{x:p.x+x,y:p.y+y}));
    }
  }
});

test("aquarium schools converge, travel in the same direction and disperse; rare species never join", () => {
  const minnow=catalog.get("minnow")!, rare=catalog.get("rare")!;
  const a={...makeSwimmer(aquariumEntry("one",minnow),65,45,fixedRandom),vx:.06,targetVx:.06,baseSpeed:.06,stateTimer:10_000};
  const b={...makeSwimmer(aquariumEntry("two",minnow),15,29,fixedRandom),vx:-.05,targetVx:-.05,baseSpeed:.05,stateTimer:10_000};
  const r={...makeSwimmer(aquariumEntry("rare-one",rare),35,94,fixedRandom),stateTimer:10_000};
  const s={...makeSwimmer(aquariumEntry("rare-two",rare),45,98,fixedRandom),stateTimer:10_000};
  let fish=[a,b,r,s];
  // Start at the beginning of the species-specific schooling window.
  const tick=(1600-fishSeed(fishSchoolKey("minnow",minnow)!)%1600)%1600;
  let aligned=false;
  for(let i=0;i<850;i++){
    const previous=fish;
    fish=stepAquariumFish(fish,tick+i,390,844,fixedRandom);
    assert.equal(fish[0].schooling,true);assert.equal(fish[1].schooling,true);
    assert.equal(fish[2].schooling,false);assert.equal(fish[3].schooling,false);
    for(let j=0;j<fish.length;j++){
      const dx=fish[j].x-previous[j].x;
      if(dx!==0) assert.equal(fish[j].facingRight,dx>0);
    }
    if(i>200 && Math.abs(fish[0].x-fish[1].x)<15 &&
      Math.abs(fish[0].y-fish[1].y)<7 && fish[0].facingRight===fish[1].facingRight) aligned=true;
  }
  assert.ok(aligned,"school members must actually converge and travel together");
  fish=stepAquariumFish(fish,tick+850,390,844,fixedRandom);
  assert.ok(fish.every(f=>!f.schooling));
  assert.ok(Math.abs(fish[1].targetVx)<=fish[1].baseSpeed+1e-8);
});

test("aquarium bottom fish stay in the floor band even when chasing or fleeing, and sizes respect phone/tablet bounds", () => {
  for(const [w,h] of [[320,700],[834,1194],[900,320]]) {
    const fish=[1,2,3,4,5].map((star,i)=>aquariumEntry("fish"+i,entry("spec"+i,star,"bottom",i%2?"left":"right"),true));
    const sizes=fish.map(f=>aquariumFishSize(f,w,h));
    assert.equal(sizes[0],sizes[1]);
    for(let i=2;i<5;i++) assert.ok(sizes[i]>sizes[i-1]);
    let swimmers=fish.map((f,i)=>confineAquariumFish(makeSwimmer(f,i*30,40,fixedRandom),w,h));
    swimmers[4]={...swimmers[4],state:"chasing",chaseTargetId:swimmers[0].id,stateTimer:300};
    swimmers[0]={...swimmers[0],state:"fleeing",chaseTargetId:swimmers[4].id,stateTimer:300};
    for(let i=0;i<2000;i++){
      swimmers=stepAquariumFish(swimmers,i,w,h,fixedRandom);
      for(const f of swimmers){
        const bounds=aquariumFishBounds(f,w,h);
        assert.ok(f.x>=bounds.left&&f.x<=bounds.right&&f.y>=90&&f.y<=100);
        assert.ok(f.y*h/100-aquariumFishSize(f,w,h)>=0);
      }
    }
    const changed=confineAquariumFish({...swimmers[0],fishSwimZone:"full"},w,h);
    assert.equal(changed.y,71);
  }
});

test("world free swimmers slow down, and floor dwellers crawl close to placement, schooling only nearby", () => {
  const tracks = planWorldFishMotion([
    placed("free", "minnow", .25, .5),
    placed("near-a", "loach", .28, .99), placed("near-b", "loach", .30, .97),
    placed("far", "loach", .8, .99), placed("rare", "rare", .5, .96),
  ], catalog, 500, 240, 1);
  assert.ok(tracks[0].duration >= 68);
  const [_, nearA, nearB, far, rare] = tracks;
  assert.equal(nearA.duration, nearB.duration);
  assert.notEqual(nearA.duration, far.duration);
  assert.ok(Math.abs(nearA.points[3].x - nearB.points[3].x) <= 25);
  assert.equal(Math.sign(nearA.points[5].x - nearA.points[3].x), Math.sign(nearB.points[5].x - nearB.points[3].x));
  for (const track of [nearA, nearB, far, rare]) {
    for (const p of track.points) {
      assert.ok(Math.abs(p.x - track.points[0].x) <= 500 * .11 + 1e-8);
      assert.ok(Math.abs(p.y - track.points[0].y) <= 240 * .013 + 1e-8);
    }
    assert.ok(track.duration >= 65);
  }
});

test("aquarium floor dwellers creep slowly within their home area, even during schooling", () => {
  const loach=catalog.get("loach")!;
  const make=(id:string,x:number)=>confineAquariumFish(makeSwimmer(aquariumEntry(id,loach),x,97,fixedRandom),390,844);
  let fish=[make("a",50),make("b",52),make("distant",85)];
  const tick=(1600-fishSeed(fishSchoolKey("loach",loach)!)%1600)%1600;
  let moved=false;
  for(let i=0;i<1600;i++){
    const before=fish;
    fish=stepAquariumFish(fish,tick+i,390,844,fixedRandom);
    assert.equal(fish[0].schooling,i<850);
    assert.equal(fish[1].schooling,i<850);
    assert.equal(fish[2].schooling,false);
    fish.forEach((f,j)=>{
      assert.equal(f.state,"normal");
      assert.ok(Math.abs(f.x-before[j].x)<=.035+1e-8);
      assert.ok(Math.abs(f.x-f.floorHomeX!)<=6+1e-8);
      assert.ok(Math.abs(f.y-f.floorHomeY!)<=1.25+1e-8);
      if (Math.abs(f.x-f.floorHomeX!)>1) moved=true;
    });
  }
  assert.ok(moved,"floor fish do not freeze in place");
});

test("aquarium followers creep away from the wall instead of repeatedly flipping within a pixel", () => {
  const loach = catalog.get("loach")!;
  const make = (id: string, x: number, home: number) => confineAquariumFish({
    ...makeSwimmer(aquariumEntry(id, loach), x, 97, fixedRandom),
    floorHomeX: home, vx: -.02, targetVx: -.02, baseSpeed: .02, facingRight: false, stateTimer: 10000,
  }, 390, 844);
  let fish = [make("leader", 48.6, 49), make("follower", 53, 59)];
  const tick = (1600 - fishSeed(fishSchoolKey("loach", loach)!) % 1600) % 1600;
  let flips = 0;
  for (let i = 0; i < 300; i++) {
    const previous = fish;
    fish = stepAquariumFish(fish, tick + i, 390, 844, fixedRandom);
    const follower = fish[1];
    if (follower.facingRight !== previous[1].facingRight) flips++;
    assert.ok(follower.x >= 53 && follower.x <= 65);
    assert.ok(Math.abs(follower.y - previous[1].y) <= .008 + 1e-8);
    assert.ok(Math.abs(follower.x - previous[1].x) <= .035 + 1e-8);
  }
  // The old reflected-velocity controller flipped 13 times here in six seconds.
  assert.ok(flips <= 2, "wall-adjacent follower visibly changed direction " + flips + " times");
  assert.ok(fish[1].x > 53.3, "does not stick at its lane edge");
});

test("distant school members ease vertically into formation rather than snapping across the aquarium", () => {
  const minnow = catalog.get("minnow")!;
  const make = (id: string, x: number, y: number, vx: number) => confineAquariumFish({
    ...makeSwimmer(aquariumEntry(id, minnow), x, y, fixedRandom),
    vx, targetVx: vx, facingRight: vx > 0, stateTimer: 10000,
  }, 390, 844);
  let fish = [make("leader", 30, 24, .035), make("follower", 8, 68, -.12)];
  const tick = (1600 - fishSeed(fishSchoolKey("minnow", minnow)!) % 1600) % 1600;
  for (let i = 0; i < 800; i++) {
    const previous = fish;
    fish = stepAquariumFish(fish, tick + i, 390, 844, fixedRandom);
    assert.ok(Math.abs(fish[1].y - previous[1].y) <= .075 + 1e-8, "bounded vertical travel per 20ms");
    assert.ok(Math.abs(fish[1].vy - previous[1].vy) <= .012 + 1e-8, "no vertical acceleration spike");
    assert.ok(Math.abs(fish[1].x - previous[1].x) <= .18 + 1e-8);
    assert.equal(fish[1].schooling, true);
  }
  assert.ok(Math.abs(fish[1].y - fish[0].y) < 7, "still joins the school");
});

test("a school leader keeps its early wall turn instead of resetting to the previous heading", () => {
  const minnow = catalog.get("minnow")!;
  const make = (id: string, x: number) => confineAquariumFish({
    ...makeSwimmer(aquariumEntry(id, minnow), x, 45, fixedRandom),
    vx: .07, targetVx: .07, facingRight: true, stateTimer: 10000,
  }, 390, 844);
  let fish = [make("leader", 89), make("follower", 76)];
  const tick = (1600 - fishSeed(fishSchoolKey("minnow", minnow)!) % 1600) % 1600;
  let maxX = fish[0].x;
  for (let i = 0; i < 100; i++) {
    fish = stepAquariumFish(fish, tick + i, 390, 844, fixedRandom);
    maxX = Math.max(maxX, fish[0].x);
  }
  assert.ok(maxX < 90, "leader slows before the wall");
  assert.ok(fish[0].x < 86 && !fish[0].facingRight, "leader commits to one inward turn");
});

test("many identical aquarium fish make small independent schools, not one overlapping pile", () => {
  const minnow = catalog.get("minnow")!;
  let fish = Array.from({ length: 10 }, (_, i) => confineAquariumFish({
    ...makeSwimmer(aquariumEntry("school-" + i, minnow), i < 5 ? 20 + i : 75 + (i - 5), i < 5 ? 30 : 62, fixedRandom),
    vx: .035, targetVx: .035, facingRight: true, stateTimer: 10000,
  }, 390, 844));
  const tick = (1600 - fishSeed(fishSchoolKey("minnow", minnow)!) % 1600) % 1600;
  for (let i = 0; i < 300; i++) fish = stepAquariumFish(fish, tick + i, 390, 844, fixedRandom);
  assert.equal(fish.filter(f => f.schooling).length, 10);
  assert.deepEqual(fish.filter(f => !f.schoolFollowing).map(f => f.id), ["school-0", "school-5"]);
  assert.ok(fish[5].x - fish[0].x > 35, "schools keep their independent paths");
  // A temporary state change in one school mustn't promote members of another.
  fish[1] = { ...fish[1], state: "fast", stateTimer: 20 };
  fish = stepAquariumFish(fish, tick + 300, 390, 844, fixedRandom);
  assert.equal(fish[5].schoolFollowing, false);
  assert.equal(fish[6].schoolFollowing, true);
});

test("mixed scene species school intermittently regardless of rarity or custom size", () => {
  const input = [
    {...placed("rare-a","large",.1,.2),sizePercent:75},
    {...placed("rare-b","large",.9,.8),sizePercent:150},
    placed("common-a","minnow",.15,.65),placed("common-b","minnow",.8,.3),
    placed("solo","goldfish",.5,.5),
  ];
  for (const corners of [undefined, [{x:0,y:0},{x:1,y:.24},{x:.96,y:1},{x:.02,y:.76}] as SwimCorners]) {
    const w=500,h=300,b={x:0,y:0,width:w,height:h};
    const tracks=planWorldFishMotion(input,catalog,w,h,1,corners);
    const [a,big,c,d,solo]=tracks;
    assert.ok(big.size>a.size*1.5);
    assert.equal(a.duration,big.duration);
    assert.equal(c.duration,d.duration);
    assert.notEqual(a.duration,c.duration);
    assert.notEqual(c.duration,solo.duration);
    for (const [first,second] of [[a,big],[c,d]]) {
      const distance=(i:number)=>Math.hypot(first.points[i].x+first.size/2-second.points[i].x-second.size/2,
        first.points[i].y+first.size/2-second.points[i].y-second.size/2);
      assert.ok(distance(0)>w*.4,"authored starts remain independent");
      for (let i=3;i<=5;i++) assert.ok(distance(i)>1&&distance(i)<w*.22,"school has distinct, close centers");
      for (let i=3;i<5;i++) assert.equal(first.facing[i],second.facing[i],"same-species school travels together");
      assert.notDeepEqual(first.points.slice(6),second.points.slice(6),"school disperses");
    }
    for(const t of tracks) for (let i=0;i<t.points.length-1;i++) {
      const p=t.points[i],next=t.points[i+1];
      for (const u of [0,.25,.5,.75,1]) for(const dx of [0,t.size])for(const dy of [0,t.size])
        assert.ok(containsSwimAreaPoint({corners},b,{x:p.x+(next.x-p.x)*u+dx,y:p.y+(next.y-p.y)*u+dy}));
    }
  }
});

test("scene routes vary both heading order and middle excursions, without losing the outer water", () => {
  const inputs=Array.from({length:20},(_,i)=>placed("varied-"+i,"goldfish",.5,.5));
  const orders=new Set<string>();
  let sameSideTurn=false;
  for(const f of inputs) {
    const [t]=planWorldFishMotion([f],catalog,400,240,1);
    const outer=[1,2,6,7].map(i=>t.points[i]);
    const sides=outer.map(p=>p.x>(400-t.size)/2?1:0);
    const quadrants=outer.map(p=>(p.x>(400-t.size)/2?1:0)+(p.y>(240-t.size)/2?2:0));
    assert.equal(new Set(quadrants).size,4);
    orders.add(sides.join(""));
    if(sides.some((x,i)=>i>0&&x===sides[i-1]))sameSideTurn=true;
    assert.deepEqual(t.points[0],t.points[8]);
  }
  assert.ok(orders.size>=4,"fish follow genuinely different heading sequences");
  assert.ok(sameSideTurn,"fish can turn along a wall instead of crossing on every leg");
});

test("per-fish size is proportional, independent of neighbors, and safely capped in tiny or skewed water", () => {
  const f=placed("one","minnow"), neighbor=placed("two","huge",.8,.96);
  for (const corners of [undefined,[{x:0,y:0},{x:1,y:.24},{x:.96,y:1},{x:.02,y:.76}] as SwimCorners]) {
    for(const [width,height,scale] of [[400,240,1],[48,24,.3],[320,35,.6]]) {
      const b={x:0,y:0,width,height};
      const plan=(percent?:number)=>planWorldFishMotion([{...f,sizePercent:percent},neighbor],catalog,width,height,scale,corners);
      const [normal,unchanged]=plan(),[small]=plan(50),[large,other]=plan(200);
      assert.equal(plan(100)[0].size,normal.size);
      assert.ok(small.size<normal.size&&large.size>normal.size);
      assert.equal(other.size,unchanged.size);
      for(const t of [small,normal,large]) for(const p of t.points) {
        for(const dx of [0,t.size])for(const dy of [0,t.size])
          assert.ok(containsSwimAreaPoint({corners},b,{x:p.x+dx,y:p.y+dy}));
      }
      const [scaled]=planWorldFishMotion([{...f,sizePercent:200},neighbor],catalog,width*2,height*2,scale*2,corners);
      assert.ok(Math.abs(scaled.size/2-large.size)<1e-8);
    }
  }
});

test("school formations remain aligned and in-bounds in strongly skewed, narrow and crowded tanks", () => {
  const random=fishRandom("school-fuzz");
  const species=catalog.get("large")!;
  for(let k=0;k<100;k++) {
    const corners: SwimCorners=[{x:random()*.5,y:0},{x:1,y:random()*.5},{x:.5+random()*.5,y:1},{x:0,y:.5+random()*.5}];
    assert.ok(validSwimCorners(corners));
    const width=20+random()*500,height=20+random()*500,n=2+Math.floor(random()*4);
    const b={x:0,y:0,width,height};
    const fish=Array.from({length:n},(_,i)=>({...placed(k+"-"+i,species.id,random(),random()),sizePercent:50+Math.floor(random()*7)*25}));
    const tracks=planWorldFishMotion(fish,catalog,width,height,1,corners);
    for(let i=3;i<5;i++)assert.ok(tracks.every(t=>t.facing[i]===tracks[0].facing[i]),"school members share their heading");
    for(let i=3;i<=5;i++){
      const centers=tracks.map(t=>({x:t.points[i].x+t.size/2,y:t.points[i].y+t.size/2}));
      assert.equal(new Set(centers.map(p=>JSON.stringify(p))).size,n);
    }
    for(const t of tracks)for(const p of t.points)for(const dx of [0,t.size])for(const dy of [0,t.size])
      assert.ok(containsSwimAreaPoint({corners},b,{x:p.x+dx,y:p.y+dy}));
  }
});
