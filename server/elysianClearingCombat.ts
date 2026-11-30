import { readEnemyFacing, type EnemyFacing } from "@shared/enemyArtwork";
import crypto from "crypto";
import { enemyConfiguredStats, readEnemyCombatStyle, type EnemyCombatStyle } from "@shared/enemyCombatStyle";
import { CLEARING_BLESSING_DEFEATS, clearingBlessedBasicDamage, isClearingBlessing, type ClearingHuntBlessingState } from "@shared/clearingBlessings";
import { CLEARING_BALANCE, CLEARING_BOSS_ENCOUNTER } from "@shared/clearingConfig";
import { selectClearingSpecialMob, type ClearingSpecialMobTemplate } from "./clearingSpecialMobs";
import { CLEARING_AIM_GEOMETRY, CLEARING_PET_COMBAT_RADIUS, clearingCollisionGapDistance, clearingDistanceToRay, clearingHitboxEdgeDistance, clearingPointInDirection, isFiniteClearingPoint, normalizeClearingDirection, type ClearingDirection, type ClearingPoint } from "@shared/clearingCombatGeometry";
import type { ClearingAttackStyle } from "@shared/clearingCombat";
import { layoutClearingEncounter } from "@shared/clearingEncounterLayout";

export const ELYSIAN_CLEARING_COMBAT = {
  locationId: "a1b2c3d4-0011-4000-8000-000000000011",
  baseEnemyPopulation: 8,
  maxEnemyPopulation: 10,
  enemyCount: 10,
  expReward: 5,
  sessionLifetimeMs: 30 * 60_000,
} as const;

export interface ClearingPetStats { level: number; hp: number; atk: number; def?: number; rarity?: number | null }
export interface ClearingEnemyRecord {
  instanceId: string;
  slot: number;
  maxHealth: number;
  health: number;
  attack: number;
  defeated: boolean;
  lastHitAt: number;
  x: number; y: number; positionUpdatedAt: number;
  isBoss: boolean;
  engagedByPlayer: boolean;
  templateId?: string; name?: string; imageUrl?: string | null; combatStyle?: EnemyCombatStyle; naturalFacing?: EnemyFacing;
  specialPetShopItemId?:string; specialRarity?:number;
}
export type ClearingBossPhase = "regular" | "preparing" | "active";
export interface ClearingBossProgress { regularDefeats:number; bossPhase:ClearingBossPhase; bossReadyAt:number|null }
export interface ClearingSession { huntBlessing:ClearingHuntBlessingState; id: string; userId: string; petId: string; expiresAt: number; effectiveStats: { hp: number; atk: number; def: number }; enemies: ClearingEnemyRecord[]; position:{x:number;y:number;updatedAt:number}; worldPixels?:{width:number;height:number}; lockedTargetInstanceId:string|null; processedAttacks:Map<string,ClearingHitResult>; clearingBossProgress:ClearingBossProgress; bossTemplate?:ClearingEnemyTemplate; regularTemplates:ClearingEnemyTemplate[]; scaledEnemy:ReturnType<typeof scaleClearingEnemy> }
type ClearingHitResult={status:"invalid"|"target_locked"|"defeated"|"direction"|"desync"|"range"|"hit"|"killed";enemy?:ClearingEnemyRecord;damage?:number;lockedTargetInstanceId?:string|null;diagnostic?:ClearingAttackDiagnostic};
export type ClearingAttackDiagnostic={enemyInstanceId:string;playerPosition:ClearingPoint;clientTargetPosition:ClearingPoint;serverEnemyPosition:ClearingPoint;edgeDistance:number;allowedRange:number;rejectionReason:string};

type ClearingEnemyTemplate = {enemy_id:string;is_boss:boolean;name:string;image_url:string|null;atk?:number;health?:number;combat_style?:unknown;natural_facing?:unknown};
/** Explicit admin values apply to the selected template only. Legacy
 * templates and special pets retain the existing encounter scaling. */
function templateCombat(template:ClearingEnemyTemplate|undefined, scaled:{maxHealth:number;attack:number}, boss=false, special=false) {
  const combatStyle=special?undefined:readEnemyCombatStyle(template?.combat_style);
  const configured=enemyConfiguredStats(template?.atk,template?.health,combatStyle);
  return {
    maxHealth: configured?.maxHealth ?? Math.round(scaled.maxHealth*(boss?CLEARING_BALANCE.bossHealthMultiplier:special?CLEARING_BALANCE.specialPetMobHealthMultiplier:1)),
    attack: configured?.attack ?? Math.round(scaled.attack*(boss?CLEARING_BALANCE.bossDamageMultiplier:1)),
    ...(combatStyle?{combatStyle}:{}),
    naturalFacing:special?undefined:readEnemyFacing(template?.natural_facing),
  };
}
export const ELYSIAN_CLEARING_FALLBACK_BOSS:ClearingEnemyTemplate={enemy_id:"elysian-bayou-wraith-boss",is_boss:true,name:"Bayou Wraith",image_url:"/world-assets/generated_images/enemy_bayou_wraith.png"};
export function resolveClearingBossTemplate(templates:ClearingEnemyTemplate[]){
  const configured=templates.find(template=>template.is_boss);
  if(configured)return configured;
  const wraith=templates.find(template=>template.name.toLowerCase()==="bayou wraith"||(template.image_url??"").includes("enemy_bayou_wraith.png"));
  return wraith?{...wraith,is_boss:true}:ELYSIAN_CLEARING_FALLBACK_BOSS;
}

const sessions = new Map<string, ClearingSession>();
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function scaleClearingEnemy(pet: ClearingPetStats) {
  const levelFactor = 1 + Math.min(0.25, Math.max(0, pet.level - 1) * 0.008);
  const rarityFactor = 1 + Math.min(0.12, Math.max(0, Number(pet.rarity || 1) - 1) * 0.025);
  const petDamage = clamp(Math.round(pet.atk), 20, 5_000);
  return {
    petDamage,
    maxHealth: clamp(Math.round(petDamage * CLEARING_BALANCE.regularEnemyHealthPerPetDamage * levelFactor * rarityFactor), 100, CLEARING_BALANCE.maxRegularEnemyHealth),
    attack: Math.max(1, Math.round(pet.hp * CLEARING_BALANCE.enemyDamagePercent)),
  };
}

/** Builds the regular Clearing population as readable same-species packs.
 * Bosses are deliberately excluded here: the only boss path is the server-owned
 * defeat threshold below, so a random roll can never bypass progression. */
export function selectClearingEncounterTemplates(count:number,templates:ClearingEnemyTemplate[],random=Math.random){
  const regulars=templates.filter(template=>!template.is_boss),selected:(ClearingEnemyTemplate|undefined)[]=[];
  let previousTemplate:ClearingEnemyTemplate|undefined;
  while(selected.length<count){const choices=regulars.length>1?regulars.filter(template=>template!==previousTemplate):regulars,template=choices.length?choices[Math.floor(random()*choices.length)]:undefined,roll=random(),requested=roll<.18?1:roll<.43?2:roll<.72?3:roll<.93?4:5,packSize=Math.min(requested,count-selected.length);for(let member=0;member<packSize;member++)selected.push(template);previousTemplate=template;}
  return selected;
}

export function createClearingSession(userId: string, petId: string, stats: ClearingPetStats, now = Date.now(), random=Math.random, templates:ClearingEnemyTemplate[]=[], specialTemplates:ClearingSpecialMobTemplate[]=[], scalingStats:ClearingPetStats=stats, enableBossEncounter=true): ClearingSession {
  for (const [id, session] of sessions) if (session.expiresAt <= now || session.userId === userId) sessions.delete(id);
  // Gear improves this encounter rather than increasing enemy stats alongside it.
  const scaled=scaleClearingEnemy(scalingStats),special=selectClearingSpecialMob(specialTemplates,random),bossTemplate=enableBossEncounter?resolveClearingBossTemplate(templates):undefined,regularTemplates=templates.filter(template=>!template.is_boss&&template.enemy_id!==bossTemplate?.enemy_id),encounterTemplates=selectClearingEncounterTemplates(ELYSIAN_CLEARING_COMBAT.enemyCount,regularTemplates,random);if(special)encounterTemplates[encounterTemplates.length-1]=undefined;const encounterPositions=layoutClearingEncounter(encounterTemplates,random);
  const session: ClearingSession = {
    id: crypto.randomUUID(), userId, petId, expiresAt: now + ELYSIAN_CLEARING_COMBAT.sessionLifetimeMs,
    huntBlessing: { huntId: crypto.randomUUID(), selected: null },
    effectiveStats: { hp: stats.hp, atk: stats.atk, def: stats.def ?? 0 },
    clearingBossProgress:{regularDefeats:0,bossPhase:"regular",bossReadyAt:null},
    bossTemplate,regularTemplates,scaledEnemy:scaled,
    // A rolled special replaces the final regular slot. The boss is created only
    // after the server-owned regular-defeat threshold is reached.
    position:{x:.5,y:.7,updatedAt:now}, lockedTargetInstanceId:null,processedAttacks:new Map(), enemies: encounterTemplates.map((template,slot) => {const isBoss=Boolean(template?.is_boss),specialPetShopItemId=slot===encounterTemplates.length-1?special?.pet_shop_item_id:undefined,isSpecial=Boolean(specialPetShopItemId),combat=templateCombat(template,scaled,isBoss,isSpecial),maxHealth=combat.maxHealth,spawn=encounterPositions[slot];return{
      instanceId: crypto.randomUUID(), slot, ...combat, health:maxHealth,
      isBoss,engagedByPlayer:false,templateId:template?.enemy_id,name:slot===encounterTemplates.length-1&&special?special.name:template?.name,imageUrl:slot===encounterTemplates.length-1&&special?(special.hatched_image_url||special.image_url):template?.image_url,specialPetShopItemId,specialRarity:slot===encounterTemplates.length-1?Number(special?.rarity||1):undefined, defeated: false, lastHitAt: 0, x:spawn?.x??.5, y:spawn?.y??.6, positionUpdatedAt:now,
    }}),
  };
  sessions.set(session.id, session);
  return session;
}

export function recordClearingRegularDefeat(sessionId:string,instanceId:string,now=Date.now()){
  const session=sessions.get(sessionId),enemy=session?.enemies.find(candidate=>candidate.instanceId===instanceId);
  // Free fights and NPC quest defeats do not begin a boss hunt. A future NPC
  // can explicitly opt a session into the encounter when that quest exists.
  if(!session?.bossTemplate)return session?.clearingBossProgress??null;
  if(!session||!enemy||enemy.isBoss||!enemy.defeated||session.clearingBossProgress.bossPhase!=="regular")return session?.clearingBossProgress??null;
  const key=`defeat:${instanceId}`;
  if(session.processedAttacks.has(key))return session.clearingBossProgress;
  session.processedAttacks.set(key,{status:"defeated"});
  session.clearingBossProgress.regularDefeats++;
  if(session.bossTemplate&&session.clearingBossProgress.regularDefeats>=CLEARING_BOSS_ENCOUNTER.regularDefeatThreshold){
    session.clearingBossProgress={regularDefeats:session.clearingBossProgress.regularDefeats,bossPhase:"preparing",bossReadyAt:now+CLEARING_BOSS_ENCOUNTER.preparationMs};
    session.enemies.forEach(candidate=>{candidate.defeated=true;candidate.engagedByPlayer=false;});
    session.lockedTargetInstanceId=null;
  }
  return session.clearingBossProgress;
}

/** Advances only a server-prepared encounter; request data cannot select or construct a boss. */
export function advanceClearingBossEncounter(input:{sessionId:string;userId:string;now?:number}){
  const now=input.now??Date.now(),session=sessions.get(input.sessionId);
  if(!session||session.userId!==input.userId||session.clearingBossProgress.bossPhase!=="preparing"||!session.bossTemplate||now<(session.clearingBossProgress.bossReadyAt??Infinity))return null;
  const template=session.bossTemplate,combat=templateCombat(template,session.scaledEnemy,true),maxHealth=combat.maxHealth;
  const boss:ClearingEnemyRecord={instanceId:crypto.randomUUID(),slot:0,...combat,health:maxHealth,defeated:false,lastHitAt:0,x:.5,y:.42,positionUpdatedAt:now,isBoss:true,engagedByPlayer:false,templateId:template.enemy_id,name:template.name,imageUrl:template.image_url};
  session.enemies=[boss];session.clearingBossProgress={...session.clearingBossProgress,bossPhase:"active",bossReadyAt:null};return boss;
}

export function completeClearingBossEncounter(sessionId:string,instanceId:string,now=Date.now(),random=Math.random){
  const session=sessions.get(sessionId),boss=session?.enemies.find(enemy=>enemy.instanceId===instanceId);
  if(!session||!boss?.isBoss||!boss.defeated||session.clearingBossProgress.bossPhase!=="active")return null;
  const templates=selectClearingEncounterTemplates(ELYSIAN_CLEARING_COMBAT.enemyCount,session.regularTemplates,random),positions=layoutClearingEncounter(templates,random);
  session.enemies=templates.map((template,slot)=>{const spawn=positions[slot],combat=templateCombat(template,session.scaledEnemy);return{instanceId:crypto.randomUUID(),slot,...combat,health:combat.maxHealth,defeated:false,lastHitAt:0,x:spawn?.x??.5,y:spawn?.y??.6,positionUpdatedAt:now,isBoss:false,engagedByPlayer:false,templateId:template?.enemy_id,name:template?.name,imageUrl:template?.image_url};});
  session.huntBlessing={huntId:crypto.randomUUID(),selected:null};
  session.clearingBossProgress={regularDefeats:0,bossPhase:"regular",bossReadyAt:null};session.lockedTargetInstanceId=null;return session.enemies;
}

/** A choice belongs to one server-created hunt. Retrying it cannot stack or change it. */
export function selectClearingBlessing(input: { sessionId: string; userId: string; petId: string; huntId: string; blessing: unknown; now?: number }) {
  const session = sessions.get(input.sessionId);
  if (!session || session.userId !== input.userId || session.petId !== input.petId || session.expiresAt <= (input.now ?? Date.now())) return null;
  if (session.huntBlessing.huntId !== input.huntId || !isClearingBlessing(input.blessing) || session.clearingBossProgress.regularDefeats < CLEARING_BLESSING_DEFEATS) return null;
  if (session.huntBlessing.selected && session.huntBlessing.selected !== input.blessing) return null;
  session.huntBlessing = { huntId: input.huntId, selected: input.blessing };
  return session.huntBlessing;
}

export function getClearingSession(sessionId:string){return sessions.get(sessionId)??null;}
export function updateClearingPosition(input:{sessionId:string;userId:string;x:number;y:number;worldPixels?:{width:number;height:number};now?:number}){
  const now=input.now??Date.now(),session=sessions.get(input.sessionId);
  if(!session||session.userId!==input.userId||session.expiresAt<=now)return null;
  if(!Number.isFinite(input.x)||!Number.isFinite(input.y)||input.x<.08||input.x>.92||input.y<.05||input.y>.94)return null;
  const elapsed=Math.max(.1,(now-session.position.updatedAt)/1000),distance=Math.hypot(input.x-session.position.x,input.y-session.position.y);
  if(distance>.17*elapsed+.08)return null;
  session.position={x:input.x,y:input.y,updatedAt:now};if(input.worldPixels&&Number.isFinite(input.worldPixels.width)&&Number.isFinite(input.worldPixels.height)&&input.worldPixels.width>0&&input.worldPixels.height>0)session.worldPixels=input.worldPixels;return session.position;
}

export function updateClearingEnemyPositions(input:{sessionId:string;userId:string;positions:unknown;worldPixels:unknown;now?:number}){
  const now=input.now??Date.now(),session=sessions.get(input.sessionId),world=input.worldPixels as {width?:unknown;height?:unknown};
  if(!session||session.userId!==input.userId||session.expiresAt<=now||!Array.isArray(input.positions)||input.positions.length>ELYSIAN_CLEARING_COMBAT.enemyCount||!Number.isFinite(world?.width)||!Number.isFinite(world?.height)||Number(world.width)<=0||Number(world.height)<=0)return false;
  const seen=new Set<string>();
  for(const value of input.positions){const p=value as {enemyInstanceId?:unknown;x?:unknown;y?:unknown};if(typeof p?.enemyInstanceId!=="string"||seen.has(p.enemyInstanceId)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Number(p.x)<.08||Number(p.x)>.92||Number(p.y)<.05||Number(p.y)>.94)return false;seen.add(p.enemyInstanceId);const enemy=session.enemies.find(e=>e.instanceId===p.enemyInstanceId);if(!enemy||enemy.defeated)return false;const elapsed=Math.max(.1,(now-enemy.positionUpdatedAt)/1000),distance=Math.hypot((Number(p.x)-enemy.x)*Number(world.width),(Number(p.y)-enemy.y)*Number(world.height));if(distance>90*elapsed+24)return false;}
  for(const value of input.positions){const p=value as {enemyInstanceId:string;x:number;y:number},enemy=session.enemies.find(e=>e.instanceId===p.enemyInstanceId)!;enemy.x=p.x;enemy.y=p.y;enemy.positionUpdatedAt=now;}return true;
}

export function validateAndUpdateClearingCombatPosition(input:{session:ClearingSession;playerPosition:ClearingPoint;worldPixels:{width:number;height:number};now?:number}){const now=input.now??Date.now(),{session,playerPosition,worldPixels}=input;if(!isFiniteClearingPoint(playerPosition)||!Number.isFinite(worldPixels.width)||!Number.isFinite(worldPixels.height)||worldPixels.width<=0||worldPixels.height<=0||playerPosition.x<.08||playerPosition.x>.92||playerPosition.y<.05||playerPosition.y>.94)return false;const elapsed=Math.max(0,(now-session.position.updatedAt)/1000),deltaX=(playerPosition.x-session.position.x)*worldPixels.width,deltaY=(playerPosition.y-session.position.y)*worldPixels.height,maxDistance=CLEARING_AIM_GEOMETRY.playerMovementSpeedPixelsPerSecond*elapsed+CLEARING_AIM_GEOMETRY.positionJitterAllowancePixels;if(Math.hypot(deltaX,deltaY)>maxDistance)return false;session.position={...playerPosition,updatedAt:now};return true;}

export function validateClearingAttackGeometry(input:{style:ClearingAttackStyle;playerPosition:ClearingPoint;aimDirection:ClearingDirection;aimPoint:ClearingPoint;enemyPosition:ClearingPoint;enemyRadiusPixels?:number;worldPixels:{width:number;height:number}}){
  const {worldPixels}=input,n=normalizeClearingDirection(input.aimDirection);
  if(!n||!isFiniteClearingPoint(input.playerPosition)||!isFiniteClearingPoint(input.aimPoint)||!isFiniteClearingPoint(input.enemyPosition)||!Number.isFinite(worldPixels?.width)||!Number.isFinite(worldPixels?.height)||worldPixels.width<=0||worldPixels.height<=0)return false;
  const acquisitionRange=input.style==="staff_orb"?CLEARING_AIM_GEOMETRY.staffAttackRangePixels:CLEARING_AIM_GEOMETRY.meleeAttackRangePixels;
  const expected=clearingPointInDirection(input.playerPosition,n,acquisitionRange,worldPixels);
  if(!expected||Math.hypot((expected.x-input.aimPoint.x)*worldPixels.width,(expected.y-input.aimPoint.y)*worldPixels.height)>CLEARING_AIM_GEOMETRY.serverAimPointTolerancePixels)return false;
  const radius=Math.max(0,Number(input.enemyRadiusPixels)||0);
  if(input.style!=="staff_orb"){const delta={dx:(input.enemyPosition.x-input.playerPosition.x)*worldPixels.width,dy:(input.enemyPosition.y-input.playerPosition.y)*worldPixels.height},distance=Math.hypot(delta.dx,delta.dy),edge=clearingCollisionGapDistance(input.playerPosition,input.enemyPosition,CLEARING_PET_COMBAT_RADIUS,radius,worldPixels),alignment=distance?(delta.dx*n.dx+delta.dy*n.dy)/distance:1;return edge<=CLEARING_AIM_GEOMETRY.meleeTargetAssistRadiusPixels&&alignment>=Math.cos(CLEARING_AIM_GEOMETRY.meleePreferredConeDegrees*Math.PI/360)||edge<=CLEARING_AIM_GEOMETRY.meleeFallbackRadiusPixels;}
  const ray=clearingDistanceToRay(input.playerPosition,n,input.enemyPosition,acquisitionRange+radius,worldPixels);
  const lane=input.style==="staff_orb"?CLEARING_AIM_GEOMETRY.staffCapsuleRadiusPixels:CLEARING_AIM_GEOMETRY.meleeCapsuleRadiusPixels;
  const edgeDistance=clearingHitboxEdgeDistance(input.playerPosition,input.enemyPosition,radius,worldPixels);
  return Boolean(ray&&ray.along>=0&&edgeDistance<=acquisitionRange&&ray.distance<=lane+radius);
}

export function applyClearingHit(input: { sessionId: string; instanceId: string; userId: string; petId: string; petDamage?: number; enemyPosition?:{x:number;y:number}; maxRangePixels?:number; attackGeometry?:Parameters<typeof validateClearingAttackGeometry>[0]; attackActionId?:string; secondaryStrike?:boolean; now?: number }):ClearingHitResult {
  const now = input.now ?? Date.now();
  const session = sessions.get(input.sessionId);
  if (!session || session.expiresAt <= now || session.userId !== input.userId || session.petId !== input.petId) return { status: "invalid" as const };
  if(input.attackActionId&&session.processedAttacks.has(input.attackActionId))return session.processedAttacks.get(input.attackActionId)!;
  // Older clients may still submit a second target. Keep the request safe during
  // rollout by rejecting every secondary strike before geometry or health work.
  if(input.secondaryStrike===true)return {status:"direction" as const};
  if(session.lockedTargetInstanceId&&input.attackGeometry){const locked=session.enemies.find(candidate=>candidate.instanceId===session.lockedTargetInstanceId),world=input.attackGeometry.worldPixels,radius=locked?.isBoss?25:19,staff=input.attackGeometry.style==="staff_orb",lockRange=staff?CLEARING_AIM_GEOMETRY.staffAttackRangePixels+CLEARING_AIM_GEOMETRY.staffLockHysteresisPixels:CLEARING_AIM_GEOMETRY.meleeAttackRangePixels+CLEARING_AIM_GEOMETRY.meleeLockHysteresisPixels,lockDistance=staff?clearingHitboxEdgeDistance(session.position,locked??session.position,radius,world):clearingCollisionGapDistance(session.position,locked??session.position,CLEARING_PET_COMBAT_RADIUS,radius,world);if(!locked||locked.defeated||lockDistance>lockRange)session.lockedTargetInstanceId=null;}
  const enemy = session.enemies.find((candidate) => candidate.instanceId === input.instanceId);
  if (!enemy || enemy.defeated) return { status: "defeated" as const };
  const target=input.enemyPosition??enemy;
  const world=input.attackGeometry?.worldPixels??{width:CLEARING_AIM_GEOMETRY.worldWidthPixels,height:CLEARING_AIM_GEOMETRY.worldHeightPixels};
  if(input.attackGeometry&&!validateAndUpdateClearingCombatPosition({session,playerPosition:input.attackGeometry.playerPosition,worldPixels:world,now}))return {status:"direction" as const,enemy};
  const targetRadius=Math.max(0,input.attackGeometry?.enemyRadiusPixels??0),allowedEdgeRange=!input.attackGeometry?(input.maxRangePixels??CLEARING_AIM_GEOMETRY.meleeAttackRangePixels):input.attackGeometry.style==="staff_orb"?(input.maxRangePixels??CLEARING_AIM_GEOMETRY.staffAttackRangePixels):CLEARING_AIM_GEOMETRY.meleeAttackRangePixels+(session.lockedTargetInstanceId===input.instanceId?CLEARING_AIM_GEOMETRY.meleeLockHysteresisPixels:0);
  const edgeDistance=input.attackGeometry?.style==="staff_orb"?clearingHitboxEdgeDistance(session.position,target,targetRadius,world):clearingCollisionGapDistance(session.position,target,CLEARING_PET_COMBAT_RADIUS,targetRadius,world),coordinateDelta=Math.hypot((target.x-enemy.x)*world.width,(target.y-enemy.y)*world.height);
  const diagnostic=(reason:string):ClearingAttackDiagnostic=>({enemyInstanceId:enemy.instanceId,playerPosition:{x:session.position.x,y:session.position.y},clientTargetPosition:{x:target.x,y:target.y},serverEnemyPosition:{x:enemy.x,y:enemy.y},edgeDistance,allowedRange:allowedEdgeRange,rejectionReason:reason});
  if(!Number.isFinite(target.x)||!Number.isFinite(target.y)||coordinateDelta>CLEARING_AIM_GEOMETRY.serverEnemyPositionTolerancePixels)return {status:"desync" as const,enemy,diagnostic:diagnostic("enemy_position_desync")};
  if(input.attackGeometry){const geometry=input.attackGeometry;if(!validateClearingAttackGeometry(geometry)||!normalizeClearingDirection(geometry.aimDirection)||!isFiniteClearingPoint(geometry.aimPoint))return {status:"direction" as const,enemy};}
  if(edgeDistance>allowedEdgeRange)return {status:"range" as const,enemy,diagnostic:diagnostic("target_too_far")};
  // Persist the validated client simulation coordinate so rewards use the
  // enemy's exact final world position rather than its original spawn point.
  enemy.x=target.x;enemy.y=target.y;
  // A successful new strike may replace the previous visual target. This keeps
  // retargeting responsive while damage remains limited to this one enemy.
  session.lockedTargetInstanceId=enemy.instanceId;
  enemy.lastHitAt = now;
  const previousHealth=enemy.health;
  enemy.health = Math.max(0, enemy.health - clamp(Math.round(input.petDamage ?? clearingBlessedBasicDamage(session.effectiveStats.atk, session.huntBlessing.selected)), 20, 5_000));
  enemy.engagedByPlayer = enemy.health > 0;
  enemy.defeated = enemy.health === 0;
  if(enemy.defeated&&session.lockedTargetInstanceId===enemy.instanceId)session.lockedTargetInstanceId=null;
  const result:ClearingHitResult={ status: enemy.defeated ? "killed" : "hit", enemy, damage:previousHealth-enemy.health,lockedTargetInstanceId:session.lockedTargetInstanceId };if(input.attackActionId){session.processedAttacks.set(input.attackActionId,result);while(session.processedAttacks.size>64)session.processedAttacks.delete(session.processedAttacks.keys().next().value!);}return result;
}

export function respawnClearingEnemy(sessionId: string, instanceId: string) {
  const session = sessions.get(sessionId);
  const enemy = session?.enemies.find((candidate) => candidate.instanceId === instanceId && candidate.defeated);
  if (!enemy || session?.clearingBossProgress.bossPhase!=="regular") return null;
  if(session?.lockedTargetInstanceId===instanceId)session.lockedTargetInstanceId=null;
  // A special mob is a one-off encounter for this session; it must not turn
  // into an endlessly farmable egg source after its guaranteed drop.
  if (enemy.specialPetShopItemId) return null;
  enemy.instanceId = crypto.randomUUID(); enemy.health = enemy.maxHealth; enemy.defeated = false; enemy.engagedByPlayer=false; enemy.lastHitAt = 0;
  return enemy;
}

export function synchronizeClearingSessions(userId:string,stats:{hp:number;atk:number;def:number}){for(const session of sessions.values())if(session.userId===userId){session.effectiveStats={...stats};}}

export function removeClearingSession(sessionId: string, userId?: string) {
  const session = sessions.get(sessionId);
  if (session && (!userId || session.userId === userId)) sessions.delete(sessionId);
}
