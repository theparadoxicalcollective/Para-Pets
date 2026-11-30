import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { and, eq, like } from "drizzle-orm";
import { gameSettings } from "@shared/schema";
import { ANIMATED_PLANT_ROOT, ANIMATED_PLANT_LIMIT, ANIMATED_PLANT_LAYER_LIMIT, plantId, plantName, parsePlantPlacement, parsePlantLayers, type AnimatedPlant } from "@shared/animatedPlants";
import { prepareTranquilArtwork } from "./tranquil.routes";
import type { db as database } from "../db";

const prefix="animated-plant:";
const key=(id:string)=>prefix+id;
const artKey=(id:string,part:string)=>"animated-plant-art:"+id+":"+part;
type Store=typeof database;

export function registerAnimatedPlantRoutes(app:Express,{db,isAdmin}:{db:Store;isAdmin:RequestHandler}){
  const noCache:RequestHandler=(_req,res,next)=>{res.setHeader("Cache-Control","private, no-store");next();};
  const safe=(handler:RequestHandler):RequestHandler=>async(req,res,next)=>{
    try{await handler(req,res,next);}catch(error){console.error("[animated-plants]",error);if(!res.headersSent)res.status(500).json({message:"Could not save or load animated plant."});}
  };
  const read=async(id:string)=>{
    const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,key(id))).limit(1);
    return row?{raw:row.value,plant:JSON.parse(row.value) as AnimatedPlant}:null;
  };
  const conflict=(res:import("express").Response)=>res.status(409).json({message:"Plant changed in another window. Reopen it before editing."});

  app.get(ANIMATED_PLANT_ROOT,isAdmin,noCache,safe(async(_req,res)=>{
    const rows=await db.select({value:gameSettings.value}).from(gameSettings).where(like(gameSettings.key,prefix+"%")).limit(ANIMATED_PLANT_LIMIT);
    res.json(rows.map(row=>JSON.parse(row.value) as AnimatedPlant).sort((a,b)=>a.name.localeCompare(b.name)));
  }));
  app.post(ANIMATED_PLANT_ROOT,isAdmin,noCache,safe(async(req,res)=>{
    const {name,imageData}=req.body??{};
    if(!plantName(name))return res.status(400).json({message:"Enter a plant name."});
    const rows=await db.select({key:gameSettings.key}).from(gameSettings).where(like(gameSettings.key,prefix+"%")).limit(ANIMATED_PLANT_LIMIT);
    if(rows.length>=ANIMATED_PLANT_LIMIT)return res.status(409).json({message:"Animated plant catalog limit reached."});
    let artwork:Awaited<ReturnType<typeof prepareTranquilArtwork>>;
    try{artwork=await prepareTranquilArtwork(imageData,false,true);}catch{return res.status(400).json({message:"Choose a valid still PNG, JPEG or WebP plant image."});}
    const plant:AnimatedPlant={id:randomUUID(),name:name.trim(),aspect:artwork.aspect,revision:0,layers:[]};
    await db.transaction(async tx=>{await tx.insert(gameSettings).values([{key:key(plant.id),value:JSON.stringify(plant)},{key:artKey(plant.id,"still"),value:artwork.data}]);});
    res.status(201).json(plant);
  }));
  app.get(ANIMATED_PLANT_ROOT+"/:id",isAdmin,noCache,safe(async(req,res)=>{
    if(!plantId(req.params.id))return res.status(404).end();
    const old=await read(req.params.id);
    if(!old)return res.status(404).end();
    res.json(old.plant);
  }));
  app.get(ANIMATED_PLANT_ROOT+"/:id/artwork/:part",isAdmin,noCache,safe(async(req,res)=>{
    const {id,part}=req.params;
    if(!plantId(id)||!(part==="still"||plantId(part)))return res.status(404).end();
    const old=await read(id);
    if(!old||(part!=="still"&&!old.plant.layers.some(layer=>layer.id===part)))return res.status(404).end();
    const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,artKey(id,part))).limit(1);
    const data=row?.value.match(/^data:image\/webp;base64,(.+)$/s);
    if(!data)return res.status(404).end();
    res.setHeader("Content-Type","image/webp");res.setHeader("X-Content-Type-Options","nosniff");res.send(Buffer.from(data[1],"base64"));
  }));
  app.post(ANIMATED_PLANT_ROOT+"/:id/layers",isAdmin,noCache,safe(async(req,res)=>{
    if(!plantId(req.params.id))return res.status(404).end();
    const placement=parsePlantPlacement(req.body?.placement);
    if(!placement)return res.status(400).json({message:"Invalid layer placement."});
    const old=await read(req.params.id);
    if(!old)return res.status(404).end();
    if(req.body?.revision!==old.plant.revision)return conflict(res);
    if(old.plant.layers.length>=ANIMATED_PLANT_LAYER_LIMIT)return res.status(409).json({message:"Plant layer limit reached."});
    let artwork:Awaited<ReturnType<typeof prepareTranquilArtwork>>;
    try{artwork=await prepareTranquilArtwork(req.body?.imageData,false,true);}catch{return res.status(400).json({message:"Choose a valid still PNG, JPEG or WebP layer."});}
    const layer={id:randomUUID(),...placement};
    const next:AnimatedPlant={...old.plant,revision:old.plant.revision+1,layers:[...old.plant.layers,layer]};
    const changed=await db.transaction(async tx=>{
      const rows=await tx.update(gameSettings).set({value:JSON.stringify(next)}).where(and(eq(gameSettings.key,key(next.id)),eq(gameSettings.value,old.raw))).returning({key:gameSettings.key});
      if(!rows.length)return false;
      await tx.insert(gameSettings).values({key:artKey(next.id,layer.id),value:artwork.data});
      return true;
    });
    if(!changed)return conflict(res);
    res.status(201).json(next);
  }));
  app.put(ANIMATED_PLANT_ROOT+"/:id/layers",isAdmin,noCache,safe(async(req,res)=>{
    if(!plantId(req.params.id))return res.status(404).end();
    const layers=parsePlantLayers(req.body?.layers);
    if(!layers)return res.status(400).json({message:"Invalid plant layers."});
    const old=await read(req.params.id);
    if(!old)return res.status(404).end();
    if(req.body?.revision!==old.plant.revision)return conflict(res);
    const existing=new Set(old.plant.layers.map(layer=>layer.id));
    if(layers.some(layer=>!existing.has(layer.id)))return res.status(400).json({message:"Upload the layer before placing it."});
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
  app.delete(ANIMATED_PLANT_ROOT+"/:id",isAdmin,noCache,safe(async(req,res)=>{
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
