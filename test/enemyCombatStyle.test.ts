import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_ENEMY_COMBAT_STYLE, ENEMY_ATTACK_EFFECTS, enemyCombatStyleSchema, enemyConfiguredStats, enemyHealthBarVisible, enemyStatSchema, readEnemyCombatStyle } from "../shared/enemyCombatStyle";
import { enemyLimbPivot } from "../shared/enemyArtwork";
import { birdEditorLayers, mergeBirdEditorLayers } from "../shared/animatedInsects";
import { createClearingSession, advanceClearingBossEncounter } from "../server/elysianClearingCombat";
import { CLEARING_BOSS_ENCOUNTER } from "../shared/clearingConfig";

test("enemy effects round-trip with a safe, customizable color", () => {
  for (const {id} of ENEMY_ATTACK_EFFECTS) {
    const style={effect:id,color:"#52f4bd"};
    assert.deepEqual(readEnemyCombatStyle(JSON.stringify(style)),style);
  }
  for (const raw of [null,undefined,"{",{}, {effect:"invalid",color:"#ffffff"}, {effect:"slash",color:"red"}, {effect:"slash",color:"#fff"}, {effect:"slash",color:"#ffffff",unknown:true}]) {
    assert.equal(readEnemyCombatStyle(raw),undefined);
  }
  assert.ok(enemyCombatStyleSchema.safeParse(DEFAULT_ENEMY_COMBAT_STYLE).success);
  for (const stat of [0,-1,1.5,Infinity,1_000_001,"10"]) assert.equal(enemyStatSchema.safeParse(stat).success,false);
});

test("configuration opts catalog enemies into explicit health and attack without changing legacy scaling", () => {
  const style={effect:"orb_beam",color:"#52f4bd"} as const;
  assert.deepEqual(enemyConfiguredStats(27,160,style),{attack:27,maxHealth:160});
  assert.equal(enemyConfiguredStats(27,160,undefined),undefined);
  assert.equal(enemyConfiguredStats(0,160,style),undefined);
  const base={enemy_id:"regular",is_boss:false,name:"Mireling",image_url:null,atk:27,health:160};
  const boss={...base,enemy_id:"boss",is_boss:true,atk:45,health:800,combat_style:JSON.stringify(style)};
  const pet={level:1,hp:1000,atk:50};
  const legacy=createClearingSession("style-legacy","pet",pet,1000,()=>0,[{...base,natural_facing:"left"}]);
  assert.ok(legacy.enemies.every(e=>e.attack===120&&e.maxHealth===600&&!e.combatStyle&&e.naturalFacing==="left"));
  const configured=createClearingSession("style-configured","pet",pet,1000,()=>0,[{...base,combat_style:style},boss]);
  assert.ok(configured.enemies.every(e=>e.attack===27&&e.maxHealth===160&&e.health===160&&e.combatStyle?.effect==="orb_beam"));
  configured.clearingBossProgress={regularDefeats:CLEARING_BOSS_ENCOUNTER.regularDefeatThreshold,bossPhase:"preparing",bossReadyAt:2000};
  const spawned=advanceClearingBossEncounter({sessionId:configured.id,userId:"style-configured",now:2000});
  assert.equal(spawned?.maxHealth,800);
  assert.equal(spawned?.attack,45);
  assert.deepEqual(spawned?.combatStyle,style);
  const special=createClearingSession("style-special","pet",pet,1000,()=>0,[{...base,combat_style:style}],[{pet_shop_item_id:"special",name:"Special",rarity:1,egg_image_url:null,hatched_image_url:null,image_url:null}]).enemies.at(-1)!;
  assert.equal(special.specialPetShopItemId,"special");
  assert.equal(special.attack,120);
  assert.ok(special.maxHealth>600);
  assert.equal(special.combatStyle,undefined);
});

test("health bars only display on damaged living enemies", () => {
  assert.equal(enemyHealthBarVisible(160,160),false);
  assert.equal(enemyHealthBarVisible(159,160),true);
  assert.equal(enemyHealthBarVisible(1,160),true);
  assert.equal(enemyHealthBarVisible(0,160),false);
});

test("limb pivots account for transparent padding and letterboxing", () => {
  const part={id:"leg",partType:"left_leg",imageUrl:"a",posX:0,posY:0,width:400,height:400,zIndex:1};
  assert.equal(enemyLimbPivot(part), "50% 0%");
  assert.equal(enemyLimbPivot(part,{left:.25,top:.5,width:.25,height:.5},1),"37.5% 50%");
  assert.equal(enemyLimbPivot(part,{left:0,top:0,width:1,height:1},2),"50% 25%");
  assert.equal(enemyLimbPivot({...part,partType:"left_arm"}), "75% 12%");
});

test("retired closed-eye bird art is not editable, but remains intact when other layers are saved", () => {
  const layers=[{part:"head",view:"front",id:1},{part:"closedEyes",view:"front",id:2},{part:"body",view:"side",id:3}] as const;
  assert.deepEqual(birdEditorLayers(layers,"front"),[layers[0]]);
  assert.deepEqual(birdEditorLayers(layers,"side"),[layers[2]]);
  const edited={...layers[0],id:4};
  assert.deepEqual(mergeBirdEditorLayers< {part:string;view:"front"|"side";id:number} >(layers,"front",[edited]),[edited,layers[1],layers[2]]);
});
