import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { and, eq, like } from "drizzle-orm";
import { gameSettings } from "@shared/schema";
import { ANIMATED_PLANT_LIMIT, ANIMATED_PLANT_LAYER_LIMIT, plantId, plantName, parsePlantPlacement } from "@shared/animatedPlants";
import { FLYING_INSECT_FRONT_PARTS, FLYING_INSECT_SIDE_PARTS, GROUND_INSECT_FRONT_PARTS, GROUND_INSECT_SIDE_PARTS, insectVariant, insectLayerView, insectPartOptions, BIRD_FRONT_PARTS, BIRD_SIDE_PARTS, BIRD_LEGACY_PARTS, birdLayerView, parseBirdPlacement, parseInsectPlacement, parseSceneryLayers, sceneryRoot, type SceneryKind, type AnimatedScenery, type InsectVariant } from "@shared/animatedInsects";
import { prepareTranquilArtwork } from "./tranquil.routes";
import type { db as database } from "../db";

type Store=typeof database;

export function registerAnimatedPlantRoutes(app:Express,deps:{db:Store;isAdmin:RequestHandler}){
  registerSceneryRoutes(app,deps,"plant");
}
export function registerAnimatedInsectRoutes(app:Express,deps:{db:Store;isAdmin:RequestHandler}){
  registerSceneryRoutes(app,deps,"insect");
}
export function registerAnimatedBirdRoutes(app:Express,deps:{db:Store;isAdmin:RequestHandler}){
  registerSceneryRoutes(app,deps,"bird");
}
function registerSceneryRoutes(app:Express,{db,isAdmin}:{db:Store;isAdmin:RequestHandler},kind:SceneryKind){
  const root=sceneryRoot(kind), insect=kind==="insect", bird=kind==="bird", structured=insect||bird;
  const prefix="animated-"+kind+":";
  const key=(id:string)=>prefix+id;
  const artKey=(id:string,part:string)=>"animated-"+kind+"-art:"+id+":"+part;
  const layerLimit=bird?BIRD_FRONT_PARTS.length+BIRD_SIDE_PARTS.length+BIRD_LEGACY_PARTS.length:insect?FLYING_INSECT_FRONT_PARTS.length+FLYING_INSECT_SIDE_PARTS.length:ANIMATED_PLANT_LAYER_LIMIT;
  const label=bird?"Bird":insect?"Insect":"Plant";
  const noCache:RequestHandler=(_req,res,next)=>{res.setHeader("Cache-Control","private, no-store");next();};
  const safe=(handler:RequestHandler):RequestHandler=>async(req,res,next)=>{
    try{await handler(req,res,next);}catch(error){console.error("[animated-"+kind+"s]",error);if(!res.headersSent)res.status(500).json({message:"Could not save or load animated "+kind+"."});}
  };
  const read=async(id:string)=>{
    const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,key(id))).limit(1);
    return row?{raw:row.value,plant:JSON.parse(row.value) as AnimatedScenery}:null;
  };
  const conflict=(res:import("express").Response)=>res.status(409).json({message:label+" changed in another window. Reopen it before editing."});

  app.get(root,isAdmin,noCache,safe(async(_req,res)=>{
    const rows=await db.select({value:gameSettings.value}).from(gameSettings).where(like(gameSettings.key,prefix+"%")).limit(ANIMATED_PLANT_LIMIT);
    res.json(rows.map(row=>JSON.parse(row.value) as AnimatedScenery).sort((a,b)=>a.name.localeCompare(b.name)));
  }));
  app.post(root,isAdmin,noCache,safe(async(req,res)=>{
    const {name,imageData}=req.body??{};
    const variant:InsectVariant|undefined=insect?(req.body?.variant??"flying"):undefined;
    if(insect&&variant!=="ground"&&variant!=="flying")return res.status(400).json({message:"Select a regular or flying insect."});
    if(!plantName(name))return res.status(400).json({message:"Enter a "+kind+" name."});
    const rows=await db.select({key:gameSettings.key}).from(gameSettings).where(like(gameSettings.key,prefix+"%")).limit(ANIMATED_PLANT_LIMIT);
    if(rows.length>=ANIMATED_PLANT_LIMIT)return res.status(409).json({message:"Animated "+kind+" catalog limit reached."});
    let artwork:Awaited<ReturnType<typeof prepareTranquilArtwork>>;
    try{artwork=await prepareTranquilArtwork(imageData,false,true);}catch{return res.status(400).json({message:"Choose a valid still PNG, JPEG or WebP "+kind+" image."});}
    const plant:AnimatedScenery={id:randomUUID(),name:name.trim(),aspect:artwork.aspect,revision:0,layers:[],...(insect?{variant}:{})};
    await db.transaction(async tx=>{await tx.insert(gameSettings).values([{key:key(plant.id),value:JSON.stringify(plant)},{key:artKey(plant.id,"still"),value:artwork.data}]);});
    res.status(201).json(plant);
  }));
  app.get(root+"/:id",isAdmin,noCache,safe(async(req,res)=>{
    if(!plantId(req.params.id))return res.status(404).end();
    const old=await read(req.params.id);
    if(!old)return res.status(404).end();
    res.json(old.plant);
  }));
  app.get(root+"/:id/artwork/:part",isAdmin,noCache,safe(async(req,res)=>{
    const {id,part}=req.params;
    if(!plantId(id)||!(part==="still"||plantId(part)))return res.status(404).end();
    const old=await read(id);
    if(!old||(part!=="still"&&!old.plant.layers.some(layer=>layer.id===part)))return res.status(404).end();
    const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,artKey(id,part))).limit(1);
    const data=row?.value.match(/^data:image\/webp;base64,(.+)$/s);
    if(!data)return res.status(404).end();
    res.setHeader("Content-Type","image/webp");res.setHeader("X-Content-Type-Options","nosniff");res.send(Buffer.from(data[1],"base64"));
  }));
  app.post(root+"/:id/layers",isAdmin,noCache,safe(async(req,res)=>{
    if(!plantId(req.params.id))return res.status(404).end();
    const placement=bird?parseBirdPlacement(req.body?.placement):insect?parseInsectPlacement(req.body?.placement):parsePlantPlacement(req.body?.placement);
    if(!placement)return res.status(400).json({message:"Invalid layer placement."});
    if(bird&&"part" in placement&&placement.part==="closedEyes")
      return res.status(400).json({message:"Paint the closed eyes on the bird head and upload Open Eyes separately."});
    const old=await read(req.params.id);
    if(!old)return res.status(404).end();
    if(req.body?.revision!==old.plant.revision)return conflict(res);
    const maxLayers=insect?(insectVariant(old.plant)==="ground"?GROUND_INSECT_FRONT_PARTS.length+GROUND_INSECT_SIDE_PARTS.length:layerLimit):layerLimit;
    if(old.plant.layers.length>=maxLayers)return res.status(409).json({message:label+" layer limit reached."});
    const insectView=insect&&"part" in placement?insectLayerView({
      part:typeof placement.part==="string"?placement.part:undefined,
      view:"view" in placement&&(placement.view==="side"||placement.view==="front")?placement.view:undefined,
    }):"front";
    if(insect&&"part" in placement&&
      !insectPartOptions(insectVariant(old.plant),insectView).some(part=>part===placement.part))
      return res.status(400).json({message:"This insect part does not belong to the selected insect type/view."});
    if(structured&&"part" in placement&&old.plant.layers.some(layer=>
      layer.part===placement.part&&
      (bird?"view" in placement&&birdLayerView(layer)===placement.view:
        insect?insectLayerView(layer)===insectView:true)))
      return res.status(409).json({message:"This "+kind+" part already exists in this view."});
    let artwork:Awaited<ReturnType<typeof prepareTranquilArtwork>>;
    try{artwork=await prepareTranquilArtwork(req.body?.imageData,false,true);}catch{return res.status(400).json({message:"Choose a valid still PNG, JPEG or WebP layer."});}
    const layer={id:randomUUID(),...placement};
    const nextLayers=[...old.plant.layers,layer];
    if(structured&&(!parseSceneryLayers(kind,nextLayers,insect?insectVariant(old.plant):undefined)||
      ("jointParentId" in layer&&layer.jointParentId&&!old.plant.layers.some(p=>p.id===layer.jointParentId))))
      return res.status(400).json({message:"Choose a valid parent layer in this view."});
    const next:AnimatedScenery={...old.plant,revision:old.plant.revision+1,layers:nextLayers};
    const changed=await db.transaction(async tx=>{
      const rows=await tx.update(gameSettings).set({value:JSON.stringify(next)}).where(and(eq(gameSettings.key,key(next.id)),eq(gameSettings.value,old.raw))).returning({key:gameSettings.key});
      if(!rows.length)return false;
      await tx.insert(gameSettings).values({key:artKey(next.id,layer.id),value:artwork.data});
      return true;
    });
    if(!changed)return conflict(res);
    res.status(201).json(next);
  }));
  app.put(root+"/:id/layers",isAdmin,noCache,safe(async(req,res)=>{
    if(!plantId(req.params.id))return res.status(404).end();
    const old=await read(req.params.id);
    if(!old)return res.status(404).end();
    const layers=parseSceneryLayers(kind,req.body?.layers,insect?insectVariant(old.plant):undefined);
    if(!layers)return res.status(400).json({message:"Invalid "+kind+" layers."});
    if(req.body?.revision!==old.plant.revision)return conflict(res);
    const existing=new Set(old.plant.layers.map(layer=>layer.id));
    if(layers.some(layer=>!existing.has(layer.id)))return res.status(400).json({message:"Upload the layer before placing it."});
    if(structured&&layers.some(layer=>{const previous=old.plant.layers.find(oldLayer=>oldLayer.id===layer.id);return previous?.part!==layer.part||(bird&&previous&&birdLayerView(previous)!==birdLayerView(layer))||(insect&&previous&&insectLayerView(previous)!==insectLayerView(layer));}))return res.status(400).json({message:"Layer roles cannot be changed. Remove and upload the new part instead."});
    const next={...old.plant,revision:old.plant.revision+1,layers};
    const kept=new Set(layers.map(layer=>layer.id));
    const changed=await db.transaction(async tx=>{
      const rows=await tx.update(gameSettings).set({value:JSON.stringify(next)}).where(and(eq(gameSettings.key,key(next.id)),eq(gameSettings.value,old.raw))).returning({key:gameSettings.key});
      if(!rows.length)return false;
      for(const id of existing)if(!kept.has(id))await tx.delete(gameSettings).where(eq(gameSettings.key,artKey(next.id,id)));
      return true;
    });
    if(!changed)return conflict(res);
    res.json(next);
  }));
  app.delete(root+"/:id",isAdmin,noCache,safe(async(req,res)=>{
    if(!plantId(req.params.id))return res.status(404).end();
    const old=await read(req.params.id);
    if(!old)return res.status(404).end();
    const removed=await db.transaction(async tx=>{
      const rows=await tx.delete(gameSettings).where(and(eq(gameSettings.key,key(old.plant.id)),eq(gameSettings.value,old.raw))).returning({key:gameSettings.key});
      if(!rows.length)return false;
      await tx.delete(gameSettings).where(like(gameSettings.key,artKey(old.plant.id,"")+"%"));
      return true;
    });
    if(!removed)return conflict(res);
    res.status(204).end();
  }));
}
