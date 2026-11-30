import assert from "node:assert/strict";
import test from "node:test";
import {randomUUID} from "node:crypto";
import {GROUND_INSECT_FRONT_PARTS,GROUND_INSECT_SIDE_PARTS,FLYING_INSECT_FRONT_PARTS,FLYING_INSECT_SIDE_PARTS,INSECT_PARTS,insectVariant,insectLayerView,insectPartOptions,hasInsectSideArtwork,parseInsectLayers,initialInsectAttachment,BIRD_FRONT_PARTS,BIRD_SIDE_PARTS,BIRD_LEGACY_PARTS,birdPartOptions,birdHasBlinkFrame,birdLayerView,birdDisplayParts,hasBirdFlightArtwork,parseBirdLayers,parseBirdPlacement,initialBirdAttachment,parseSceneryLayers} from "../shared/animatedInsects";
import {parseRoamAreas,roamArtworkView,roamInsectFlightViews,roamKey,roamScope,roamScopeId} from "../shared/sceneRoam";

const p={x:.5,y:.5,width:.4,height:.4};
test("birds validate separate front and side pose sets with adjustable pivots and preserved older artwork",()=>{
  assert.deepEqual(BIRD_FRONT_PARTS,["tail","body","leftWingUp","rightWingUp","leftWingDown","rightWingDown","head","openEyes"]);
  assert.deepEqual(BIRD_SIDE_PARTS,["tail","backWingUp","backWingDown","body","frontWingUp","frontWingDown","head"]);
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
  assert.equal(parseBirdLayers([front[0],{...front[0],id:randomUUID(),part:"openEyes",view:"side"}]),null,"flying view does not accept blinking eyes");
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
  assert.deepEqual(parseBirdLayers([...layers,...legacy]),[...layers,...legacy]);
  const has=(parts:string[]) => (part:string)=>parts.includes(part);
  assert.equal(birdHasBlinkFrame("openEyes",has(["head","openEyes"])),true,"head art is the new closed frame");
  assert.equal(birdHasBlinkFrame("openEyes",has(["openEyes"])),false,"never blink away the only frame");
  assert.equal(birdHasBlinkFrame("closedEyes",has(["openEyes","closedEyes"])),true,"legacy pair remains supported");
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
  assert.equal(parseRoamAreas([{...area,creatures:[{...one,size:41}]}]),null);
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

test("flying insects alternate authored landing poses and preserve incomplete legacy artwork", () => {
  const front = FLYING_INSECT_FRONT_PARTS.map(part => ({id:randomUUID(), ...p, ...initialInsectAttachment(part,p,"front")}));
  const side = FLYING_INSECT_SIDE_PARTS.map(part => ({id:randomUUID(), ...p, ...initialInsectAttachment(part,p,"side")}));
  assert.deepEqual(roamInsectFlightViews({layers:[...front,...side],variant:"flying"}), {airborne:"front",firstLanding:"side",secondLanding:"front"});
  assert.deepEqual(roamInsectFlightViews({layers:front,variant:"flying"}), {airborne:"front",firstLanding:"front",secondLanding:"front"});
  assert.deepEqual(roamInsectFlightViews({layers:side,variant:"flying"}), {airborne:"side",firstLanding:"side",secondLanding:"side"});
  assert.deepEqual(roamInsectFlightViews({layers:[...front,side[0]],variant:"flying"}), {airborne:"front",firstLanding:"front",secondLanding:"front"});
  assert.deepEqual(roamInsectFlightViews({layers:[front[0],...side],variant:"flying"}), {airborne:"side",firstLanding:"side",secondLanding:"side"});
  assert.deepEqual(roamInsectFlightViews({layers:[],variant:"flying"}), {airborne:"front",firstLanding:"front",secondLanding:"front"});
});
