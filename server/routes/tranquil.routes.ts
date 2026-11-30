import { createHash, randomUUID } from "node:crypto";
import type { Express, Request, RequestHandler } from "express";
import { and, eq, like } from "drizzle-orm";
import sharp from "sharp";
import { gameSettings } from "@shared/schema";
import {roamKey} from "@shared/sceneRoam";
import { worldArtworkError, WORLD_ARTWORK_MAX_BASE64 } from "@shared/worlds/worldSceneContent";
import { fishIds, referencedFish } from "./worldSwimAreas.routes";
import { loadSceneMiniPets } from "../sceneMiniPets";
import {
  TRANQUIL_ITEM_LIMIT, TRANQUIL_ROOT, TRANQUIL_SCENE_LIMIT, parseTranquilAreas, parseTranquilItems,
  tranquilDecorChangesValid, tranquilId, tranquilName, validTranquilDarkness,
  type TranquilItem, type TranquilSceneRecord, type TranquilSummary,
} from "@shared/tranquilScene";
import type { db as database } from "../db";

type Store = typeof database;
type Artwork = { data: string; aspect: number };
/** Owner scope comes only from requireAdmin's fresh authenticated user. A fixed
 * hex namespace also makes prefix queries immune to LIKE wildcard injection. */
export const tranquilOwnerScope = (owner: string) => createHash("sha256").update(owner).digest("hex");
const scenePrefix = (owner: string) => `tranquil-scene:${tranquilOwnerScope(owner)}:`;
const sceneKey = (owner: string, id: string) => scenePrefix(owner) + id;
const artKey = (owner: string, id: string, artwork: string) => `tranquil-art:${tranquilOwnerScope(owner)}:${id}:${artwork}`;
const summary = ({id,name,aspect,updatedAt}: TranquilSceneRecord): TranquilSummary => ({id,name,aspect,updatedAt});
const decode = (value: string) => JSON.parse(value) as TranquilSceneRecord;

export async function prepareTranquilArtwork(value: unknown, background: boolean, stillOnly = false): Promise<Artwork> {
  if (worldArtworkError(value)) throw new Error("Choose a valid PNG, JPEG, WebP or GIF image within the upload limit.");
  const bytes = Buffer.from((value as string).split(",")[1], "base64");
  const image = sharp(bytes, { animated:true, limitInputPixels:40_000_000 });
  const meta = await image.metadata();
  if (!meta.width || !meta.height || !meta.format || !["png","jpeg","webp","gif"].includes(meta.format) ||
      meta.width * (meta.pageHeight ?? meta.height) * (meta.pages ?? 1) > 40_000_000) throw new Error("Unsupported or oversized artwork.");
  if (stillOnly && ((meta.pages ?? 1) > 1 || meta.format === "gif")) throw new Error("Upload a still PNG, JPEG or WebP image.");
  const input = image.resize(background ? 4096 : 2000, background ? 4096 : 2000, {fit:"inside", withoutEnlargement:true});
  const animated = (meta.pages ?? 1) > 1;
  const output = meta.format === "gif" ? await input.gif().toBuffer()
    : await input.webp({ quality:96, alphaQuality:100, lossless:background && !animated, effort:3 }).toBuffer();
  const mime = meta.format === "gif" ? "image/gif" : "image/webp";
  const data = output.toString("base64");
  if (data.length > WORLD_ARTWORK_MAX_BASE64) throw new Error("Prepared artwork is too large.");
  const result = await sharp(output, {animated:true, limitInputPixels:40_000_000}).metadata();
  return {data:`data:${mime};base64,${data}`, aspect:result.width! / (result.pageHeight ?? result.height!)};
}

/** Keep metadata and each private image in separate existing setting rows.
 * Listing scenes never downloads images, no schema or public media route
 * changes, and layout saves don't resend image bytes. */
export function registerTranquilRoutes(app: Express, {db,isAdmin}: {db: Store; isAdmin: RequestHandler}) {
  const owner = (req: Request) => (req.user as {id:string}).id;
  async function read(ownerId: string, id: string) {
    const [row] = await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,sceneKey(ownerId,id))).limit(1);
    return row ? {raw:row.value, scene:decode(row.value)} : null;
  }
  async function catalogs(scene: TranquilSceneRecord) {
    const miniPets = await loadSceneMiniPets(db, scene.items.filter(i=>i.kind==="mini_pet").map(i=>i.assetId));
    const swimFish = await referencedFish(db,scene.swimAreas);
    const available = new Set(swimFish.map(f=>f.id));
    return {...scene, miniPets, swimFish, swimAreas:scene.swimAreas.map(a=>({...a,fish:a.fish.filter(f=>available.has(f.fishId))}))};
  }
  function revised(scene: TranquilSceneRecord, patch: Partial<TranquilSceneRecord>): TranquilSceneRecord {
    return {...scene,...patch,revision:scene.revision+1,updatedAt:new Date().toISOString()};
  }
  const save = async (ownerId: string, old: {raw:string;scene:TranquilSceneRecord}, next: TranquilSceneRecord, artwork?: {id:string;data:string}) => {
    return db.transaction(async tx => {
      const updated = await tx.update(gameSettings).set({value:JSON.stringify(next)})
        .where(and(eq(gameSettings.key,sceneKey(ownerId,next.id)),eq(gameSettings.value,old.raw))).returning({key:gameSettings.key});
      if (!updated.length) return false; // stale edit must never overwrite another device
      if (artwork) await tx.insert(gameSettings).values({key:artKey(ownerId,next.id,artwork.id),value:artwork.data});
      const kept = new Set(next.items.map(i=>i.id));
      for (const i of old.scene.items) if (i.kind==="decor" && !kept.has(i.id)){
        await tx.delete(gameSettings).where(eq(gameSettings.key,artKey(ownerId,next.id,i.id)));
        await tx.delete(gameSettings).where(eq(gameSettings.key,roamKey("decor-tranquil",next.id+"_"+i.id)));
      }
      return true;
    });
  };
  const privateResponse: RequestHandler = (_req,res,next) => {res.setHeader("Cache-Control","private, no-store"); next();};
  const safe = (handler: RequestHandler): RequestHandler => async (req,res,next) => {
    try { await handler(req,res,next); }
    catch (error) { console.error("[tranquil]",error); if (!res.headersSent) res.status(500).json({message:"Could not save or load the private scene."}); }
  };
  const conflict = (res: import("express").Response) => res.status(409).json({message:"Scene changed in another window. Reopen it before editing."});

  app.get(TRANQUIL_ROOT,isAdmin,privateResponse,safe(async (req,res)=>{
    const rows = await db.select({value:gameSettings.value}).from(gameSettings).where(like(gameSettings.key,scenePrefix(owner(req))+"%")).limit(TRANQUIL_SCENE_LIMIT+1);
    res.json(rows.map(row=>summary(decode(row.value))).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));
  }));
  app.post(TRANQUIL_ROOT,isAdmin,privateResponse,safe(async (req,res)=>{
    const {name,imageData}=req.body??{};
    if (!tranquilName(name)) return res.status(400).json({message:"Enter a scene name."});
    if (worldArtworkError(imageData)) return res.status(400).json({message:"Choose a valid scene background."});
    const ownerId=owner(req);
    const rows=await db.select({key:gameSettings.key}).from(gameSettings).where(like(gameSettings.key,scenePrefix(ownerId)+"%")).limit(TRANQUIL_SCENE_LIMIT);
    if (rows.length>=TRANQUIL_SCENE_LIMIT) return res.status(409).json({message:"Tranquil scene limit reached."});
    let artwork: Artwork;
    try { artwork=await prepareTranquilArtwork(imageData,true); }
    catch { return res.status(400).json({message:"Could not prepare that scene background. Try a smaller PNG, JPEG, WebP or GIF."}); }
    const scene:TranquilSceneRecord={id:randomUUID(),name:name.trim(),aspect:artwork.aspect,revision:0,updatedAt:new Date().toISOString(),darkness:0,items:[],swimAreas:[]};
    await db.transaction(async tx=>{
      await tx.insert(gameSettings).values([{key:sceneKey(ownerId,scene.id),value:JSON.stringify(scene)},{key:artKey(ownerId,scene.id,"background"),value:artwork.data}]);
    });
    res.status(201).json({...scene,miniPets:[],swimFish:[]});
  }));
  app.get(TRANQUIL_ROOT+"/:id",isAdmin,privateResponse,safe(async (req,res)=>{
    if (!tranquilId(req.params.id)) return res.status(404).end();
    const old=await read(owner(req),req.params.id);
    if (!old) return res.status(404).json({message:"Scene not found."});
    res.json(await catalogs(old.scene));
  }));
  app.delete(TRANQUIL_ROOT+"/:id",isAdmin,privateResponse,safe(async(req,res)=>{
    if (!tranquilId(req.params.id)) return res.status(404).end();
    const ownerId=owner(req),id=req.params.id,old=await read(ownerId,id);
    if (!old) return res.status(404).json({message:"Scene not found."});
    const removed=await db.transaction(async tx=>{
      const rows=await tx.delete(gameSettings).where(and(eq(gameSettings.key,sceneKey(ownerId,id)),eq(gameSettings.value,old.raw))).returning({key:gameSettings.key});
      if (!rows.length) return false;
      await tx.delete(gameSettings).where(like(gameSettings.key,artKey(ownerId,id,"")+"%"));
      await tx.delete(gameSettings).where(eq(gameSettings.key,roamKey("tranquil",id)));
      await tx.delete(gameSettings).where(like(gameSettings.key,"scene-roam:decor-tranquil:"+id+"_%"));
      return true;
    });
    if (!removed) return conflict(res);
    res.status(204).end();
  }));
  app.get(TRANQUIL_ROOT+"/:id/artwork/:artwork",isAdmin,privateResponse,safe(async(req,res)=>{
    const {id,artwork}=req.params;
    if (!tranquilId(id) || !(artwork==="background" || tranquilId(artwork))) return res.status(404).end();
    const ownerId=owner(req),old=await read(ownerId,id);
    if (!old || (artwork!=="background" && !old.scene.items.some(i=>i.kind==="decor"&&i.id===artwork))) return res.status(404).end();
    const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,artKey(ownerId,id,artwork))).limit(1);
    const match=row?.value.match(/^data:(image\/(?:webp|gif));base64,(.+)$/s);
    if (!match) return res.status(404).end();
    res.setHeader("Content-Type",match[1]); res.setHeader("X-Content-Type-Options","nosniff");
    res.send(Buffer.from(match[2],"base64"));
  }));
  app.put(TRANQUIL_ROOT+"/:id/background",isAdmin,privateResponse,safe(async(req,res)=>{
    if (!tranquilId(req.params.id)) return res.status(404).end();
    const ownerId=owner(req),id=req.params.id,old=await read(ownerId,id);
    if (!old) return res.status(404).json({message:"Scene not found."});
    if (req.body?.revision!==old.scene.revision) return conflict(res);
    let artwork: Artwork;
    try { artwork=await prepareTranquilArtwork(req.body?.imageData,true); }
    catch { return res.status(400).json({message:"Choose a valid replacement background."}); }
    const next=revised(old.scene,{aspect:artwork.aspect,items:[],swimAreas:[],darkness:0});
    const replaced=await db.transaction(async tx=>{
      const rows=await tx.update(gameSettings).set({value:JSON.stringify(next)})
        .where(and(eq(gameSettings.key,sceneKey(ownerId,id)),eq(gameSettings.value,old.raw))).returning({key:gameSettings.key});
      if (!rows.length) return false;
      // Replace only this scene's artwork. A failed upload or stale edit
      // must leave the previous scene and every other scene intact.
      await tx.delete(gameSettings).where(like(gameSettings.key,artKey(ownerId,id,"")+"%"));
      await tx.insert(gameSettings).values({key:artKey(ownerId,id,"background"),value:artwork.data});
      await tx.delete(gameSettings).where(eq(gameSettings.key,roamKey("tranquil",id)));
      await tx.delete(gameSettings).where(like(gameSettings.key,"scene-roam:decor-tranquil:"+id+"_%"));
      return true;
    });
    if (!replaced) return conflict(res);
    res.json({...next,miniPets:[],swimFish:[]});
  }));
  app.put(TRANQUIL_ROOT+"/:id/layout",isAdmin,privateResponse,safe(async(req,res)=>{
    if (!tranquilId(req.params.id)) return res.status(404).end();
    const items=parseTranquilItems(req.body?.items),darkness=req.body?.darkness;
    if (!items || !validTranquilDarkness(darkness)) return res.status(400).json({message:"Invalid scene placement."});
    const ownerId=owner(req),old=await read(ownerId,req.params.id);
    if (!old) return res.status(404).end();
    if (req.body.revision!==old.scene.revision) return conflict(res);
    if (!tranquilDecorChangesValid(old.scene.items,items)) return res.status(400).json({message:"Upload decoration artwork before placing it."});
    const newPets=items.filter(i=>i.kind==="mini_pet"&&!old.scene.items.some(p=>p.id===i.id&&p.assetId===i.assetId));
    const miniPets=await loadSceneMiniPets(db,newPets.map(i=>i.assetId));
    if (newPets.some(i=>!miniPets.some(p=>p.shopItemId===i.assetId))) return res.status(400).json({message:"Unknown Mini Pet."});
    const next=revised(old.scene,{items,darkness});
    if (!await save(ownerId,old,next)) return conflict(res);
    res.json(await catalogs(next));
  }));
  app.post(TRANQUIL_ROOT+"/:id/decor",isAdmin,privateResponse,safe(async(req,res)=>{
    if (!tranquilId(req.params.id)) return res.status(404).end();
    const {name,imageData,xPct,yPct,revision}=req.body??{};
    const id=randomUUID();
    const item=parseTranquilItems([{id,name,kind:"decor",assetId:null,effectType:null,effectColor:null,xPct,yPct,size:100,flipped:false,rotation:0}])?.[0];
    if (!item || worldArtworkError(imageData)) return res.status(400).json({message:"Invalid decoration upload."});
    const ownerId=owner(req),old=await read(ownerId,req.params.id);
    if (!old) return res.status(404).end();
    if (revision!==old.scene.revision) return conflict(res);
    if (old.scene.items.length>=TRANQUIL_ITEM_LIMIT) return res.status(409).json({message:"Scene item limit reached."});
    let artwork: Artwork;
    try { artwork=await prepareTranquilArtwork(imageData,false); }
    catch { return res.status(400).json({message:"Could not prepare decoration artwork."}); }
    const next=revised(old.scene,{items:[...old.scene.items,item]});
    if (!await save(ownerId,old,next,{id,data:artwork.data})) return conflict(res);
    res.status(201).json(await catalogs(next));
  }));
  app.put(TRANQUIL_ROOT+"/:id/swim-areas",isAdmin,privateResponse,safe(async(req,res)=>{
    if (!tranquilId(req.params.id)) return res.status(404).end();
    const areas=parseTranquilAreas(req.body?.areas);
    if (!areas) return res.status(400).json({message:"Invalid swim areas or fish limit exceeded."});
    const ownerId=owner(req),old=await read(ownerId,req.params.id);
    if (!old) return res.status(404).end();
    if (req.body.revision!==old.scene.revision) return conflict(res);
    const fish=await referencedFish(db,areas);
    if (fish.length!==fishIds(areas).length) return res.status(400).json({message:"Unknown or unavailable fish."});
    const next=revised(old.scene,{swimAreas:areas});
    if (!await save(ownerId,old,next)) return conflict(res);
    res.json(await catalogs(next));
  }));
}
