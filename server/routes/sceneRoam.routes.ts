import { attractionRoamSceneId } from "@shared/worlds/worldAttractions";
import { attractionSceneDenial } from "../attractionSceneAccess";
import type {Express,RequestHandler} from "express";
import {and,eq,like} from "drizzle-orm";
import {gameSettings} from "@shared/schema";
import {plantId} from "@shared/animatedPlants";
import {type AnimatedScenery} from "@shared/animatedInsects";
import {EMPTY_ROAM_SCENE,parseRoamAreas,roamKey,roamScope,roamScopeId,type RoamArea,type RoamScope,type RoamKind,type RoamScene} from "@shared/sceneRoam";
import type {db as database} from "../db";
import {tranquilOwnerScope} from "./tranquil.routes";

/** No schema migration: owner-scoped, revision-checked settings records. */
export function registerSceneRoamRoutes(app:Express,{db,isAdmin,isAuthenticated}:{db:typeof database;isAdmin:RequestHandler;isAuthenticated:RequestHandler}){
  const safe=(handler:RequestHandler):RequestHandler=>async(req,res,next)=>{try{await handler(req,res,next);}catch(e){console.error("[scene-roam]",e);if(!res.headersSent)res.status(500).json({message:"Roam scene could not be loaded or saved."});}};
  const nocache:RequestHandler=(_q,res,next)=>{res.setHeader("Cache-Control","private, no-store");next();};
  const keyFor=(scope:unknown,id:unknown)=>roamScope(scope)&&roamScopeId(id)?roamKey(scope,id):null;
  const find=async(key:string)=>{
    const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,key)).limit(1);
    return row?{raw:row.value,scene:JSON.parse(row.value) as RoamScene}:null;
  };
  const decorate=async(scene:RoamScene)=>{
    const catalog:Record<string,AnimatedScenery>={};
    const refs=new Set<string>();
    for(const a of scene.areas)for(const c of a.creatures)refs.add(c.kind+":"+c.assetId);
    for(const ref of refs){
      const [kind,id]=ref.split(":");
      const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,"animated-"+kind+":"+id)).limit(1);
      if(row)catalog[ref]=JSON.parse(row.value) as AnimatedScenery;
    }
    return {...scene,catalog};
  };
  const ownedTranquil=async(req:import("express").Request,scope:string,id:string)=>{
    if(scope!=="tranquil"&&scope!=="decor-tranquil")return true;
    const owner=(req.user as {id:string}).id;
    const [sceneId,decorId]=scope==="decor-tranquil"?id.split("_"):[id,undefined];
    if(!plantId(sceneId)||scope==="decor-tranquil"&&(!plantId(decorId)||id.split("_").length!==2))return false;
    const [source]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,"tranquil-scene:"+tranquilOwnerScope(owner)+":"+sceneId)).limit(1);
    if(!source)return false;
    if(decorId){const scene=JSON.parse(source.value) as {items?:{id:string;kind:string}[]};return !!scene.items?.some(item=>item.kind==="decor"&&item.id===decorId);}
    return true;
  };
  const attractionAccess = async(req:import("express").Request,res:import("express").Response,adminEditor:boolean) => {
    const id=String(req.params.id);
    if(req.params.scope!=="world"||!id.startsWith("attraction--"))return true;
    const sceneId=attractionRoamSceneId(id);
    if(!sceneId){res.sendStatus(404);return false;}
    const denial=await attractionSceneDenial(db,sceneId,req.user as {isAdmin?:boolean},adminEditor);
    if(denial){res.status(denial.status).json({message:denial.message});return false;}
    return true;
  };
  const readHandler:RequestHandler=safe(async(req,res)=>{
    const key=keyFor(req.params.scope,req.params.id);if(!key)return res.status(404).end();
    if(!await attractionAccess(req,res,req.path.startsWith("/api/admin/")))return;
    if((req.params.scope==="tranquil"||req.params.scope==="decor-tranquil")&&!req.path.startsWith("/api/admin/"))return res.status(404).end();
    if(!await ownedTranquil(req,String(req.params.scope),String(req.params.id)))return res.status(404).end();
    const existing=await find(key);
    res.json(await decorate(existing?.scene??EMPTY_ROAM_SCENE));
  });
  app.get("/api/admin/scene-roam/:scope/:id",isAdmin,nocache,readHandler);
  // Same read model is safe for authenticated game views: no raw image data.
  app.get("/api/scene-roam/:scope/:id",isAuthenticated,nocache,readHandler);
  app.put("/api/admin/scene-roam/:scope/:id",isAdmin,nocache,safe(async(req,res)=>{
    const key=keyFor(req.params.scope,req.params.id);if(!key)return res.status(404).end();
    if(!await attractionAccess(req,res,req.path.startsWith("/api/admin/")))return;
    if(!await ownedTranquil(req,String(req.params.scope),String(req.params.id)))return res.status(404).end();
    const scope=req.params.scope;
    if(!roamScope(scope))return res.status(404).end();
    const areas=parseRoamAreas(req.body?.areas,scope);
    if(!areas)return res.status(400).json({message:"Invalid roam areas, creature size or artwork reference."});
    const old=await find(key);
    if(req.body?.revision!==(old?.scene.revision??0))return res.status(409).json({message:"Roam areas changed in another editor. Reload before saving."});
    // Only permit catalog entries already authored by an admin.
    for(const c of areas.flatMap(a=>a.creatures)){
      const [asset]=await db.select({key:gameSettings.key}).from(gameSettings).where(eq(gameSettings.key,"animated-"+c.kind+":"+c.assetId)).limit(1);
      if(!asset)return res.status(400).json({message:"A bird or insect is no longer in the catalog."});
    }
    const next:RoamScene={revision:(old?.scene.revision??0)+1,areas};
    if(old){
      const updated=await db.update(gameSettings).set({value:JSON.stringify(next)}).where(and(eq(gameSettings.key,key),eq(gameSettings.value,old.raw))).returning({key:gameSettings.key});
      if(!updated.length)return res.status(409).json({message:"Roam areas changed. Reload before saving."});
    }else{
      try{await db.insert(gameSettings).values({key,value:JSON.stringify(next)});}catch(error){
        if((error as {code?:string})?.code==="23505")return res.status(409).json({message:"Roam areas were saved in another window. Reload."});
        throw error;
      }
    }
    res.json(await decorate(next));
  }));
  // Render *only* artwork that an admin has used in a saved roam area. Never
  // expose the private image catalog or unplaced draft uploads.
  app.get("/api/scene-roam/artwork/:kind/:id/:layer",isAuthenticated,nocache,safe(async(req,res)=>{
    const {kind,id,layer}=req.params;
    if((kind!=="bird"&&kind!=="insect")||!plantId(id)||(layer!=="still"&&!plantId(layer)))return res.status(404).end();
    const rows=await db.select({key:gameSettings.key,value:gameSettings.value}).from(gameSettings).where(like(gameSettings.key,"scene-roam:%")).limit(2000);
    let used=false;
    for(const row of rows){
      if(row.key.startsWith("scene-roam:tranquil:")||row.key.startsWith("scene-roam:decor-tranquil:"))continue;
      const scene=JSON.parse(row.value) as RoamScene;
      if(scene.areas.some(a=>a.creatures.some(c=>c.kind===kind&&c.assetId===id))){used=true;break;}
    }
    if(!used)return res.status(404).end();
    const [meta]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,"animated-"+kind+":"+id)).limit(1);
    if(!meta)return res.status(404).end();
    const asset=JSON.parse(meta.value) as AnimatedScenery;
    if(layer!=="still"&&!asset.layers.some(l=>l.id===layer))return res.status(404).end();
    const [image]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,"animated-"+kind+"-art:"+id+":"+layer)).limit(1);
    const data=image?.value.match(/^data:image\/webp;base64,(.+)$/s);
    if(!data)return res.status(404).end();
    res.setHeader("Content-Type","image/webp");res.setHeader("X-Content-Type-Options","nosniff");
    res.send(Buffer.from(data[1],"base64"));
  }));
}
