import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parkOutdoorLightEffects, parkOutdoorFireflyFields, parkOutdoorLightRadius } from "../shared/petParkAtmosphere";
import { isNightInteriorArtworkActive, getParkFireflyStrength, getParkLampStrength } from "../client/src/lib/homeOutdoorLighting";
import { parkSceneLampMaskChannel, parkSceneFireflyMaskChannel } from "../client/src/lib/parkSceneLighting";

import { WORLD_INTERIOR_LAMP_FALLOFF, worldInteriorLampRadius, worldInteriorLights, isWorldInteriorRoomLight, worldInteriorNightLightMask, WORLD_INTERIOR_NIGHT_BRIGHTNESS } from "../client/src/lib/worldInteriorLighting";

const src=(path:string)=>readFileSync(path,"utf8");

test("World building and decor forms keep every tool but fold optional sections",()=>{
  const c=src("client/src/components/world-editor/WorldSceneCreateForm.tsx");
  for(const key of ["world-create-shop-options","world-create-building-effects",
    "world-create-interior-artwork","world-create-decor-tap-image","world-create-decor-effects",
    "world-create-decor-behavior"]) assert.match(c,new RegExp(key));
  for(const field of ["Building Name","Building starting size","Building interior image",
    "New world nighttime interior image","Decoration Tap Image",
    "WorldDecorEffectEditor","button-create-world-building","button-create-world-decoration"])
    assert.ok(c.includes(field),field+" is still available");
  assert.match(c,/onCreated\(placed, inside\)/);
  const roles = src("client/src/components/DecorSurfaceSelector.tsx");
  for(const label of ["Barrier","Grass","Ground","Water Source"])
    assert.match(roles,new RegExp(`label: "${label}"`));
});
test("building/decor editing keeps placement, stock, retirement and lighting actions",()=>{
  const c=src("client/src/components/world-editor/WorldSceneControls.tsx");
  for(const key of ["world-edit-decor-effects","world-decoration-tap-image-editor",
    "world-edit-original-hotspot","world-edit-building-effects","world-edit-building-artwork",
    "world-water-effect-options"])assert.ok(c.includes(key));
  assert.match(src("client/src/components/world-editor/WorldCostumeShopControls.tsx"), /\+ Add Item/);
  for(const key of ["Enter Building","Add world effects","Duplicate",
    "useWorldLegacyPages","onInteriorDarknessCommit","onInteriorPreviewClockChange",
    "patchInterior","world-editor-interior-darkness-slider"])assert.ok(c.includes(key),key);
  assert.ok(!c.includes("390×844"));
});
test("interior colored lamps use the same darkness cutouts as indoor lamp lights",()=>{
  const s=src("client/src/lib/worldInteriorLighting.ts");
  assert.match(s,/item\.effectType === "colored_light"/);
  assert.match(s,/type: \(item\.effectType === "colored_light" \? "lamp_light"/);
  for (const page of ["WorldSceneEditorPage", "WorldScenePlayerPage"]) {
    const component = src("client/src/pages/" + page + ".tsx");
    assert.match(component, /worldInteriorLights\(/);
    assert.match(component, /<HomeInteriorDarknessLayer[\s\S]{0,400}worldRoomCutouts/);
    assert.match(component, /<WorldInteriorNightArtwork[\s\S]{0,350}effects=\{/);
    assert.match(component, /zIndex: kind === "decor" \? 1 : 3/);
  }
});
test("world room lamps fully reveal a neighborhood and gradually fade with authored size",()=>{
  const lamp={id:"lamp",type:"lamp_light" as const,x:.5,y:.5,size:10};
  assert.equal(worldInteriorLampRadius(lamp,800),280);
  assert.equal(worldInteriorLampRadius({...lamp,size:20},800),560);
  assert.equal(worldInteriorLampRadius(lamp,400),140);
  assert.equal(WORLD_INTERIOR_LAMP_FALLOFF[0][1],1);
  assert.equal(WORLD_INTERIOR_LAMP_FALLOFF[1][1],1);
  for(let i=1;i<WORLD_INTERIOR_LAMP_FALLOFF.length;i++){
    assert.ok(WORLD_INTERIOR_LAMP_FALLOFF[i][0]>WORLD_INTERIOR_LAMP_FALLOFF[i-1][0]);
    assert.ok(WORLD_INTERIOR_LAMP_FALLOFF[i][1]<=WORLD_INTERIOR_LAMP_FALLOFF[i-1][1]);
  }
  assert.deepEqual(WORLD_INTERIOR_LAMP_FALLOFF.at(-1),[100,0]);
  // Existing Park and Pet Home callers do not opt into this profile.
  assert.match(src("client/src/components/HomeInteriorEffect.tsx"),/worldRoomCutouts = false/);
  assert.doesNotMatch(src("client/src/components/PetParkInteriorRoom.tsx"),/worldRoomCutouts/);
  assert.doesNotMatch(src("client/src/pages/PetHousePage.tsx"),/worldRoomCutouts/);
});
test("campfire and lamp night illumination share the exact authored room geometry and a capped light field",()=>{
  const make=(effectType:string)=>({id:effectType,worldId:"swamp",buildingId:"room",
    kind:"effect" as const,assetId:null,effectType,xPct:.25,yPct:.5,size:85,flipped:false});
  const lights=worldInteriorLights([make("lamp_light"),make("colored_light"),make("fire"),make("sleep"),make("warm_glow"),make("sparkles")],850,425);
  assert.deepEqual(lights.map(l=>l.type),["lamp_light","lamp_light","fire","warm_glow"]);
  assert.equal(lights[0].size,20);
  assert.equal(worldInteriorLampRadius(lights[0],425),297.5);
  assert.equal(worldInteriorLampRadius(lights[2],425),318.75);
  assert.equal(isWorldInteriorRoomLight(lights[3]),false,"sunlight is not a night lamp");
  const mask=worldInteriorNightLightMask(lights,850,425)!;
  assert.equal(mask.match(/radial-gradient/g)?.length,3);
  assert.match(mask,/circle 297\.5px at 25% 50%/);
  assert.match(mask,/circle 318\.75px at 25% 50%/);
  assert.match(mask,/rgba\(0,0,0,1\) 18%/);
  assert.match(mask,/rgba\(0,0,0,0\) 100%/);
  assert.equal(worldInteriorNightLightMask([lights[3]],850,425),null);
  assert.equal(worldInteriorNightLightMask(lights,0,425),null);
  assert.ok(WORLD_INTERIOR_NIGHT_BRIGHTNESS>1 && WORLD_INTERIOR_NIGHT_BRIGHTNESS<=2);
  const component=src("client/src/components/world/WorldInteriorNightArtwork.tsx");
  assert.match(component,/image.currentSrc/,"share already loaded source, including responsive fallback");
  assert.match(component,/maskComposite: "add"/,"overlapping light pools never multiply the brightness of the same pixels");
  assert.match(component,/filter: `brightness/);
  assert.doesNotMatch(component,/requestAnimationFrame|setInterval|createElement\("canvas"/);
});

test("World and Pet Park lights and fireflies retain aligned size and scene coordinates",()=>{
  const scene={width:1000,height:1000,scale:1};
  const fields=[{id:"house",kind:"building",xPct:.45,yPct:.55,size:200,flipped:false,
    decorEffects:[{id:"porch",type:"lamp_light" as const,x:.75,y:.35,size:40},
      {id:"swarm",type:"fireflies" as const,x:.4,y:.45,size:70}]}];
  const lights=parkOutdoorLightEffects(fields,scene,{x:0,y:0},{width:600,height:800});
  const fireflies=parkOutdoorFireflyFields(fields,scene,{x:0,y:0},{width:600,height:800});
  assert.equal(lights[0].id,"house-porch");
  assert.equal(fireflies[0].id,"house-swarm");
  assert.ok(lights[0].x>.45&&lights[0].y<.55);
  assert.ok(parkOutdoorLightRadius(lights[0],scene.height,true)>0);
  assert.ok(parkSceneLampMaskChannel(1,1)<255);
  assert.ok(parkSceneFireflyMaskChannel(1,1)<255);
  const local=(h:number)=>new Date(2026,10,12,h,0);
  assert.equal(getParkFireflyStrength("auto",local(6)),0);
  assert.equal(getParkLampStrength("auto",local(6)),0);
  assert.equal(isNightInteriorArtworkActive("auto",local(6)),false);
});
