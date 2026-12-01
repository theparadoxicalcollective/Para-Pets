import assert from "node:assert/strict";
import test from "node:test";
import {randomUUID} from "node:crypto";
import {GROUND_INSECT_FRONT_PARTS,GROUND_INSECT_SIDE_PARTS,FLYING_INSECT_FRONT_PARTS,FLYING_INSECT_SIDE_PARTS,INSECT_PARTS,insectVariant,insectLayerView,insectPartOptions,hasInsectSideArtwork,parseInsectLayers,initialInsectAttachment,BIRD_FRONT_PARTS,BIRD_SIDE_PARTS,BIRD_LEGACY_PARTS,birdPartOptions,birdLayerDepth,birdWingMotion,hasBirdFrontFlightArtwork,BIRD_PART_LABELS,birdHasBlinkFrame,birdLayerView,birdDisplayParts,hasBirdFlightArtwork,parseBirdLayers,parseBirdPlacement,initialBirdAttachment,parseSceneryLayers} from "../shared/animatedInsects";
import {parseRoamAreas,roamArtworkView,roamInsectFlightViews,roamInsectFlightMotion,roamInsectHeading,birdPerch,birdPerchInArea,birdPerchOnScene,roamSceneExtent,roamCreatureAnchor,moveRoamCreatureAnchor,defaultBirdRoamBounds,resizeRoamAreaPreservingPerches,roamBirdViews,roamBirdMotion,roamKey,roamScope,roamScopeId,type RoamCreature} from "../shared/sceneRoam";

test("front bird wing pose determines occlusion without changing the side/legacy planes",()=>{
  for(const side of ["left","right"]){
    assert.ok(birdLayerDepth("front",side+"WingUp")<birdLayerDepth("front","body"));
    assert.ok(birdLayerDepth("front",side+"WingDown")>birdLayerDepth("front","body"));
    assert.ok(birdLayerDepth("front",side+"Wing")>birdLayerDepth("front","body"),"legacy art retains its depth");
    assert.ok(birdLayerDepth("front",side+"WingUp")>birdLayerDepth("front","tail"));
  }
  for(const pose of ["Up","Down"]){
    assert.ok(birdLayerDepth("side","backWing"+pose)<birdLayerDepth("side","body"));
    assert.ok(birdLayerDepth("side","frontWing"+pose)>birdLayerDepth("side","body"));
  }
  for(const view of ["front","side"] as const){
    const wing=view==="front"?"leftWingDown":"frontWingDown";
    assert.ok(birdLayerDepth(view,"head")>birdLayerDepth(view,wing));
    assert.ok(birdLayerDepth(view,"openEyes")>birdLayerDepth(view,"head"));
  }
});

test("front open artwork and side stroke artwork have independent motion roles",()=>{
  const both=(part:string)=>["leftWingUp","leftWingDown","rightWingUp","rightWingDown","backWingUp","backWingDown","frontWingUp","frontWingDown"].includes(part);
  for(const wing of ["leftWing","rightWing"]){
    assert.equal(birdWingMotion("front",wing+"Up",both),"bird-front-open");
    assert.equal(birdWingMotion("front",wing+"Down",both),"bird-front-folded");
    assert.equal(birdWingMotion("front",wing+"Up",()=>false),"bird-front-open-only");
    assert.equal(birdWingMotion("front",wing+"Down",()=>false),"bird-front-folded-only");
    assert.equal(birdWingMotion("front",wing,()=>false),"bird-legacy-wing");
  }
  for(const wing of ["backWing","frontWing"]){
    assert.equal(birdWingMotion("side",wing+"Up",both),"bird-pose-up");
    assert.equal(birdWingMotion("side",wing+"Down",both),"bird-pose-down");
    assert.equal(birdWingMotion("side",wing+"Down",()=>false),"bird-legacy-wing");
  }
  assert.equal(birdWingMotion("front","head",both),"");
  assert.match(BIRD_PART_LABELS.leftWingUp,/Open.*Flight/);
  assert.match(BIRD_PART_LABELS.leftWingDown,/Down.*Perched/);
});

const p={x:.5,y:.5,width:.4,height:.4};
test("birds validate separate front and side pose sets with adjustable pivots and preserved older artwork",()=>{
  assert.deepEqual(BIRD_FRONT_PARTS,["tail","leftWingUp","rightWingUp","body","leftWingDown","rightWingDown","head","openEyes"]);
  assert.deepEqual(BIRD_SIDE_PARTS,["tail","backWingUp","backWingDown","body","frontWingUp","frontWingDown","head","openEyes"]);
  const front=BIRD_FRONT_PARTS.map(part=>({id:randomUUID(),...p,...initialBirdAttachment(part,p,"front")}));
  const side=BIRD_SIDE_PARTS.map(part=>({id:randomUUID(),...p,...initialBirdAttachment(part,p,"side")}));
  const layers=[...front,...side];
  assert.deepEqual(parseBirdLayers(layers),layers);
  assert.deepEqual(parseSceneryLayers("bird",layers),layers);
  assert.deepEqual(birdDisplayParts(layers,"front"),front);
  assert.deepEqual(birdDisplayParts(layers,"side"),side);
  assert.equal(hasBirdFlightArtwork(layers),true);
  assert.equal(hasBirdFlightArtwork(front),false);
  assert.equal(birdLayerView(side[0]),"side");
  assert.equal(parseBirdLayers(layers.slice().reverse())?.length,layers.length);
  assert.equal(parseBirdLayers([front[0],{...front[0],id:randomUUID()}]),null);
  assert.equal(parseBirdLayers([front[0],{...front[1],id:front[0].id}]),null);
  assert.equal(parseBirdLayers([front[0],{...front[0],id:randomUUID(),view:"side"}])?.length,2,"head/body/tail roles can be used in both views");
  const frontEyes=front.find(layer=>layer.part==="openEyes")!,sideEyes=side.find(layer=>layer.part==="openEyes")!;
  assert.deepEqual(parseBirdLayers([frontEyes,sideEyes]),[frontEyes,sideEyes],"open eyes use independent front and side layers");
  assert.deepEqual(parseBirdPlacement({...p,...initialBirdAttachment("openEyes",p,"side")}),{...p,...initialBirdAttachment("openEyes",p,"side")});
  assert.equal(parseBirdLayers([sideEyes,{...sideEyes,id:randomUUID()}]),null,"one open-eye overlay per view");
  assert.equal(parseBirdPlacement({...sideEyes,part:"closedEyes"}),null,"closed eyes stay on the side head");
  assert.equal(parseBirdLayers([...layers,{...side[0],id:randomUUID()}]),null);
  assert.equal(parseBirdPlacement({...front[0],part:"antenna"}),null);
  assert.equal(parseBirdPlacement({...front[0],pivotX:1.01}),null);
  assert.equal(parseBirdPlacement({...front[0],pivotY:-.1}),null);
  assert.equal(parseBirdPlacement({...front[0],pivotY:NaN}),null);
  assert.equal(parseBirdPlacement(p),null);
  assert.equal(initialBirdAttachment("leftWingUp",p).pivotX,1);
  assert.equal(initialBirdAttachment("rightWingDown",p).pivotX,0);
  const legacy=BIRD_LEGACY_PARTS.map(part=>({id:randomUUID(),...p,...initialBirdAttachment(part,p)}));
  assert.equal(parseBirdLayers(legacy)?.length,4);
  assert.equal(birdDisplayParts(legacy,"front").length,4);
  assert.ok(!(birdPartOptions("front") as readonly string[]).includes("closedEyes"));
  assert.ok(!(birdPartOptions("side") as readonly string[]).includes("closedEyes"));
  assert.deepEqual(parseBirdLayers([...layers,...legacy]),[...layers,...legacy]);
  const has=(parts:string[]) => (part:string)=>parts.includes(part);
  assert.equal(birdHasBlinkFrame("openEyes",has(["head","openEyes"])),true,"head art is the new closed frame");
  assert.equal(birdHasBlinkFrame("openEyes",has(["openEyes"])),false,"never blink away the only frame");
  assert.equal(birdHasBlinkFrame("closedEyes",has(["openEyes","closedEyes"])),true,"legacy pair remains supported");
  assert.equal(birdHasBlinkFrame("eye",has(["head","eye"])),true,"older eye overlays can reveal their painted head");
  assert.equal(birdHasBlinkFrame("eye",has(["eye"])),false);
  assert.equal(birdHasBlinkFrame("closedEyes",has(["eye","closedEyes"])),true);
});
test("regular insects have wingless front and side sections; flying insects retain independent wings and antennae",()=>{
  assert.deepEqual(GROUND_INSECT_FRONT_PARTS,["body","head","leftAntenna","rightAntenna"]);
  assert.deepEqual(GROUND_INSECT_SIDE_PARTS,["body","head","backAntenna","frontAntenna"]);
  assert.deepEqual(FLYING_INSECT_FRONT_PARTS,["leftAntenna","rightAntenna","head","body","leftWing","rightWing"]);
  assert.deepEqual(FLYING_INSECT_SIDE_PARTS,["backAntenna","backWing","head","frontAntenna","body","frontWing"]);
  const create=(part:string,view:"front"|"side")=>({id:randomUUID(),...p,...initialInsectAttachment(part as typeof INSECT_PARTS[number],p,view)});
  const ground=[...GROUND_INSECT_FRONT_PARTS.map(part=>create(part,"front")),...GROUND_INSECT_SIDE_PARTS.map(part=>create(part,"side"))];
  const flying=[...FLYING_INSECT_FRONT_PARTS.map(part=>create(part,"front")),...FLYING_INSECT_SIDE_PARTS.map(part=>create(part,"side"))];
  assert.deepEqual(parseInsectLayers(ground,"ground"),ground);
  assert.deepEqual(parseInsectLayers(flying,"flying"),flying);
  assert.equal(parseInsectLayers(flying,"ground"),null,"wingless insects reject all wing parts");
  assert.equal(parseInsectLayers([...ground,{...ground[0],id:randomUUID()}],"ground"),null,"duplicate role within a view");
  assert.equal(parseInsectLayers([{...ground[0],view:"side",id:randomUUID()},...ground],"ground"),null,"duplicate body in side view");
  assert.equal(parseInsectLayers([...ground,{...ground[0],id:randomUUID(),part:"leftWing"}],"ground"),null);
  assert.equal(insectVariant({layers:INSECT_PARTS.map(part=>create(part,"front"))}),"flying","legacy winged insect remains flying");
  assert.equal(insectVariant({variant:"ground",layers:ground}),"ground");
  assert.equal(insectVariant({layers:[]}),"flying","incomplete historical insects still accept their original wings");
  assert.equal(insectVariant({variant:"flying",layers:[]}),"flying");
  assert.equal(insectLayerView(ground[4]),"side");
  assert.deepEqual(insectPartOptions("ground","side"),GROUND_INSECT_SIDE_PARTS);
  assert.equal(hasInsectSideArtwork(ground),true);
  assert.equal(hasInsectSideArtwork(FLYING_INSECT_FRONT_PARTS.map(part=>create(part,"front"))),false);
  assert.equal(parseInsectLayers(INSECT_PARTS.map(part=>create(part,"front")),"flying")?.length,6,"older six-part insects continue to validate");
});
test("roam areas validate coordinates, duplicate creatures, limits and independently assigned types",()=>{
  const one={id:randomUUID(),kind:"bird" as const,assetId:randomUUID(),size:22,speed:1};
  const two={id:randomUUID(),kind:"insect" as const,assetId:randomUUID(),size:12,speed:.8};
  const area={id:randomUUID(),x:.1,y:.2,width:.6,height:.5,creatures:[one,two]};
  assert.deepEqual(parseRoamAreas([area]),[area]);
  assert.deepEqual(parseRoamAreas([]),[]);
  assert.equal(parseRoamAreas([{...area,x:.7}]),null);
  assert.ok(parseRoamAreas([{...area,width:.005,height:.005}]));
  assert.equal(parseRoamAreas([{...area,width:.004}]),null);
  assert.equal(parseRoamAreas([{...area,creatures:[one,{...one}]}]),null);
  assert.equal(parseRoamAreas([{...area,creatures:[{...one,kind:"plant"}]}]),null);
  assert.equal(parseRoamAreas([{...area,creatures:[{...one,speed:0}]}]),null);
  assert.equal(parseRoamAreas([{...area,creatures:[{...one,size:101}]}]),null);
  assert.equal(parseRoamAreas([area,{...area}]),null);
  assert.equal(parseRoamAreas(Array.from({length:13},(_,i)=>({...area,id:randomUUID(),creatures:[]}))),null);
  assert.equal(parseRoamAreas([{...area,creatures:Array.from({length:37},()=>({...one,id:randomUUID()}))}]),null);
});
test("roam scope identifiers never permit setting-key injection",()=>{
  assert.equal(roamScope("decor-world"),true);
  assert.equal(roamScope("tranquil"),true);
  assert.equal(roamScope("private"),false);
  assert.equal(roamScopeId("some_uuid-1"),true);
  assert.equal(roamScopeId("x%"),false);
  assert.equal(roamScopeId("x:y"),false);
  assert.equal(roamScopeId("../secret"),false);
  assert.equal(roamKey("decor-home","123"),"scene-roam:decor-home:123");
});


test("scene creatures use uploaded side parts when front artwork is absent", () => {
  const front = {id:randomUUID(), ...p, part:"body", view:"front"} as const;
  const side = {...front, id:randomUUID(), view:"side"} as const;
  for (const kind of ["bird", "insect"] as const) {
    assert.equal(roamArtworkView(kind,{layers:[]}),"front");
    assert.equal(roamArtworkView(kind,{layers:[front,side]}),"front");
    assert.equal(roamArtworkView(kind,{layers:[side]}),"side");
  }
});

test("flying insects use both authored poses in flight and while resting, preserving unfinished artwork", () => {
  const front = FLYING_INSECT_FRONT_PARTS.map(part => ({id:randomUUID(), ...p, ...initialInsectAttachment(part,p,"front")}));
  const side = FLYING_INSECT_SIDE_PARTS.map(part => ({id:randomUUID(), ...p, ...initialInsectAttachment(part,p,"side")}));
  const both = {airborne:"side",returnAirborne:"front",firstLanding:"front",secondLanding:"side"};
  const frontOnly = {airborne:"front",returnAirborne:"front",firstLanding:"front",secondLanding:"front"};
  const sideOnly = {airborne:"side",returnAirborne:"side",firstLanding:"side",secondLanding:"side"};
  assert.deepEqual(roamInsectFlightViews({layers:[...front,...side],variant:"flying"}), both);
  assert.deepEqual(roamInsectFlightViews({layers:[...front,...side.filter(layer=>layer.part!=="backWing")],variant:"flying"}), both, "a side pose with one visible wing is valid");
  assert.deepEqual(roamInsectFlightViews({layers:front,variant:"flying"}), frontOnly);
  assert.deepEqual(roamInsectFlightViews({layers:side,variant:"flying"}), sideOnly);
  assert.deepEqual(roamInsectFlightViews({layers:[...front,side[0]],variant:"flying"}), frontOnly);
  assert.deepEqual(roamInsectFlightViews({layers:[front[0],...side],variant:"flying"}), sideOnly);
  assert.deepEqual(roamInsectFlightViews({layers:[...front,...side.filter(layer=>layer.part==="head"||layer.part==="body")],variant:"flying"}), {...frontOnly,secondLanding:"side"}, "a folded-wing resting pose does not replace airborne wings");
  assert.deepEqual(roamInsectFlightViews({layers:[...side,...front.filter(layer=>layer.part==="head"||layer.part==="body")],variant:"flying"}), {...sideOnly,firstLanding:"front"}, "front resting artwork still alternates when only the side has flight wings");
  assert.deepEqual(roamInsectFlightViews({layers:[],variant:"flying"}), frontOnly);
});

test("insect wandering tracks are slower, stable per creature, and varied even at the same speed", () => {
  const flies = Array.from({length:36},(_,i)=>roamInsectFlightMotion("moth-"+i,1));
  assert.equal(new Set(flies.map(f=>JSON.stringify(f))).size,36);
  assert.equal(new Set(flies.map(f=>f.duration)).size,36);
  assert.equal(new Set(flies.map(f=>f.bend)).size,36);
  assert.equal(new Set(flies.map(f=>Math.sign(f.x)+":"+Math.sign(f.y))).size,4);
  for (let i=0;i<flies.length;i++){
    const f=flies[i];
    assert.deepEqual(f,roamInsectFlightMotion("moth-"+i,1));
    assert.ok(f.duration>=20 && f.duration<=24);
    assert.ok(f.phase>=0 && f.phase<f.duration);
    assert.ok(Math.abs(f.x)>=.72 && Math.abs(f.x)<=1 && Math.abs(f.y)>=.72 && Math.abs(f.y)<=1);
    assert.ok(Math.abs(f.bank)>=9 && Math.abs(f.bank)<=16);
    assert.ok(f.wingDuration>=.42 && f.wingDuration<=.52);
    assert.ok(f.bend>=-.38 && f.bend<=.12 && f.returnBend>=-.16 && f.returnBend<=.40);
    for (const start of [.1,.3,.7,.9]) {
      const heading=roamInsectHeading(f.x,start);
      assert.equal(heading,start<.5?1:-1);
      const positioned=roamInsectFlightMotion("moth-"+i,1,start);
      assert.deepEqual(positioned,{...f,x:Math.abs(f.x)*heading});
    }
    const slow=roamInsectFlightMotion("moth-"+i,.5);
    assert.equal(slow.duration,2*f.duration,"the existing speed control still scales travel time");
    assert.equal(slow.phase,2*f.phase,"changing speed preserves the relative phase");
    assert.equal(slow.wingDuration,f.wingDuration);
  }
});

test("perches are optional bird-only data, validated and retained without changing insect or legacy records",()=>{
  const bird={id:randomUUID(),kind:"bird" as const,assetId:randomUUID(),size:25,speed:1,perch:{x:.22,y:.83},perchOnly:true};
  const legacy:RoamCreature={id:randomUUID(),kind:"bird",assetId:bird.assetId,size:25,speed:1};
  const insect={...legacy,id:randomUUID(),kind:"insect" as const};
  const area={id:randomUUID(),x:.1,y:.2,width:.45,height:.55,creatures:[bird,legacy,insect]};
  assert.deepEqual(parseRoamAreas([area]),[area]);
  assert.deepEqual(birdPerch(legacy),{x:.5,y:.5});
  for(const perch of [null,{},[],{x:-.1,y:.5},{x:.5,y:1.01},{x:NaN,y:.5},{x:"0.5",y:.5}]){
    assert.equal(parseRoamAreas([{...area,creatures:[{...bird,perch}]}]),null);
  }
  assert.equal(parseRoamAreas([{...area,creatures:[{...bird,perchOnly:"true"}]}]),null);
  assert.equal(parseRoamAreas([{...area,creatures:[{...insect,perch:bird.perch}]}]),null);
  assert.equal(parseRoamAreas([{...area,creatures:[{...insect,perchOnly:false}]}]),null);
  assert.deepEqual(parseRoamAreas([{...area,creatures:[{...bird,perch:{...bird.perch,extra:9}}]}])?.[0].creatures,[bird],"unknown fields never enter saved perch data");
});

test("a world or decor tap round-trips exactly to its perch; bounds can change without moving the bird",()=>{
  for(const decor of [false,true])for(const x of [0,.1,.5,.9,1])for(const y of [0,.1,.5,.9,1]){
    const point={x,y},bounds=defaultBirdRoamBounds(point,decor);
    const {min,max}=roamSceneExtent(decor?"decor-world":"world");
    assert.ok(bounds.x>=min&&bounds.y>=min&&bounds.x+bounds.width<=max+1e-9&&bounds.y+bounds.height<=max+1e-9);
    const bird={perch:birdPerchInArea(bounds,point)};
    const restored=birdPerchOnScene(bounds,bird);
    assert.ok(Math.abs(restored.x-x)<1e-9&&Math.abs(restored.y-y)<1e-9);
  }
  const bird={id:randomUUID(),kind:"bird" as const,assetId:randomUUID(),size:25,speed:1,perch:{x:.4,y:.6}};
  const insect={id:randomUUID(),kind:"insect" as const,assetId:randomUUID(),size:25,speed:1};
  const area={id:randomUUID(),x:.2,y:.2,width:.6,height:.6,creatures:[bird,insect]};
  const adjusted=resizeRoamAreaPreservingPerches(area,{x:.1,y:.1,width:.7,height:.8});
  assert.ok(adjusted);
  const before=birdPerchOnScene(area,bird),after=birdPerchOnScene(adjusted,adjusted.creatures[0]);
  assert.ok(Math.abs(before.x-after.x)<1e-9&&Math.abs(before.y-after.y)<1e-9);
  assert.equal(adjusted.creatures[1],insect);
  assert.equal(resizeRoamAreaPreservingPerches(area,{x:.1,y:.1,width:.1,height:.1}),null);
});

test("bird behavior prefers the front perch and side flight, safely falls back for unfinished/legacy artwork",()=>{
  const front=BIRD_FRONT_PARTS.map(part=>({id:randomUUID(),...p,...initialBirdAttachment(part,p,"front")}));
  const side=BIRD_SIDE_PARTS.map(part=>({id:randomUUID(),...p,...initialBirdAttachment(part,p,"side")}));
  assert.deepEqual(roamBirdViews({layers:[...front,...side]}),{perched:"front",outbound:"side",returning:"front",frontLayered:true});
  assert.deepEqual(roamBirdViews({layers:front}),{perched:"front",outbound:"front",returning:"front",frontLayered:true});
  assert.deepEqual(roamBirdViews({layers:side}),{perched:"front",outbound:"side",returning:"side",frontLayered:false});
  assert.deepEqual(roamBirdViews({layers:[...front,side[1]]}),roamBirdViews({layers:front}));
  assert.deepEqual(roamBirdViews({layers:[]}),{perched:"front",outbound:"front",returning:"front",frontLayered:false});
  const oneSide=side.filter(l=>l.part==="head"||l.part==="body"||l.part==="frontWingDown");
  assert.equal(roamBirdViews({layers:[...front,...oneSide]}).outbound,"side");
  const folded=front.filter(l=>!l.part.endsWith("Up"));
  assert.equal(hasBirdFrontFlightArtwork(folded),false);
  assert.equal(roamBirdViews({layers:[...folded,...side]}).returning,"side","folded-only front uploads must never be used as flight frames");
  assert.equal(hasBirdFrontFlightArtwork(front),true);
  assert.equal(hasBirdFrontFlightArtwork([...folded,{...folded[0],part:"leftWing"}]),true,"legacy open wings continue to fly");
});

test("bird cycles start perched, are independently varied, and respect the saved speed",()=>{
  const birds=Array.from({length:36},(_,i)=>roamBirdMotion("bird-"+i,1));
  assert.equal(new Set(birds.map(b=>b.duration)).size,36);
  assert.equal(new Set(birds.map(b=>b.delay)).size,36);
  assert.equal(new Set(birds.map(b=>b.outboundX)).size,36);
  for(let i=0;i<birds.length;i++){
    const b=birds[i];
    assert.deepEqual(b,roamBirdMotion("bird-"+i,1));
    assert.ok(b.duration>=70&&b.duration<=88&&b.delay>=0&&b.delay<2,"no negative delay can skip the initial perch");
    assert.ok(b.wingDuration>=1.15&&b.wingDuration<=1.45,"measured flight beats instead of rapid flapping");
    assert.ok(b.tailDuration>=6.5&&b.tailDuration<=8.5,"relaxed tail follow-through");
    assert.ok(Math.abs(b.bank)>=3&&Math.abs(b.bank)<=8);
    for(const n of [b.outboundX,b.outboundY,b.turnY,b.returnY,b.loopNearX,b.loopFarX,b.loopLowY])assert.ok(n>0&&n<1);
    const faster=roamBirdMotion("bird-"+i,2);
    assert.equal(faster.duration,b.duration/2);
    assert.equal(faster.outboundX,b.outboundX);
    assert.equal(faster.wingDuration,b.wingDuration);
    assert.equal(faster.loopNearX,b.loopNearX);
    assert.equal(faster.loopLowY,b.loopLowY);
  }
});


test("decor airspace extends beyond the original image, without permitting out-of-world scene coordinates",()=>{
  const creature:RoamCreature={id:randomUUID(),kind:"insect",assetId:randomUUID(),size:100,speed:1,start:{x:.2,y:.5}};
  const area={id:randomUUID(),x:-.3,y:-.2,width:1.6,height:1.5,creatures:[creature]};
  for(const scope of ["decor-world","decor-home","decor-park","decor-tranquil"] as const){
    assert.deepEqual(parseRoamAreas([area],scope),[area]);
    assert.equal(parseRoamAreas([{...area,x:-.31}],scope),null);
    assert.equal(parseRoamAreas([{...area,width:1.61}],scope),null);
    assert.equal(parseRoamAreas([{...area,creatures:[{...creature,start:{x:1.01,y:.5}}]}],scope),null);
    assert.equal(parseRoamAreas([{...area,creatures:[{...creature,kind:"bird"}]}],scope),null);
  }
  for(const scope of ["world","park","home-bundle","tranquil"] as const)assert.equal(parseRoamAreas([area],scope),null);
});

test("drag an insect start beyond its prior area while preserving other birds and starts",()=>{
  const bird:RoamCreature={id:randomUUID(),kind:"bird",assetId:randomUUID(),size:25,speed:1,perch:{x:.4,y:.6}};
  const insect:RoamCreature={id:randomUUID(),kind:"insect",assetId:randomUUID(),size:25,speed:1,start:{x:.2,y:.8}};
  const moved:RoamCreature={...insect,id:randomUUID()};
  const area={id:randomUUID(),x:.2,y:.2,width:.6,height:.6,creatures:[bird,insect,moved]};
  const target={x:1.2,y:-.2};
  const result=moveRoamCreatureAnchor(area,moved.id,target,"decor-world");
  assert.ok(parseRoamAreas([result],"decor-world"));
  assert.ok(result.x<=area.x&&result.y<0&&result.x+result.width>1);
  const same=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y)<1e-9;
  for(let i=0;i<2;i++)assert.ok(same(roamCreatureAnchor(area,area.creatures[i]),roamCreatureAnchor(result,result.creatures[i])));
  assert.ok(same(roamCreatureAnchor(result,result.creatures[2]),target));
  assert.equal(resizeRoamAreaPreservingPerches(result,area),null);
  const bounded=moveRoamCreatureAnchor(area,moved.id,target,"world");
  assert.ok(same(roamCreatureAnchor(bounded,bounded.creatures[2]),{x:1,y:0}));
});


test("bird side-flight heading agrees with its actual departure from every perch and sprite size",()=>{
  for(const x of [0,.1,.49,.5,.51,.9,1])for(const width of [.05,.25,.65,.99,1])for(let i=0;i<20;i++){
    const motion=roamBirdMotion("direction-"+i,1,x);
    assert.ok(motion.direction===1||motion.direction===-1);
    // Same center math as the CSS translation: the destination center
    // must be on the correct side of the saved perch, even at a boundary.
    const room=Math.max(.4,1-width);
    const center=(fraction:number)=>.5-room/2+room*fraction;
    const destination=center(motion.outboundX);
    const near=center(motion.loopNearX), far=center(motion.loopFarX);
    assert.ok((destination-x)*motion.direction>=.15,"even full-width birds fly well away from the perch");
    assert.ok((destination-near)*motion.direction>=.30,"the loop crosses most of its horizontal travel range");
    assert.ok((far-near)*motion.direction>=.24,"the second outward arc travels in the expected direction");
    assert.ok((far-x)*motion.direction>=.10,"return from the second turn faces the perch");
    assert.ok([destination,near,far].every(p=>p>=0&&p<=1),"flight centers stay within the authored area");
    assert.ok(motion.loopLowY-motion.outboundY>.5,"upper and lower arcs visit different depths");
  }
});
