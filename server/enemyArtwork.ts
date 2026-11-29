import { sql, type SQLWrapper } from "drizzle-orm";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { enemyParts } from "@shared/schema";
import { ENEMY_ARTWORK_SIZE, orderedEnemyArtworkParts, enemyPartIsAlternate, type EnemyArtworkPart } from "@shared/enemyArtwork";

/** Use a live reference rather than duplicating part artwork into every
 * placement. Legacy flat artwork remains untouched when parts are absent. */
export function effectiveEnemyArtworkSql(id: SQLWrapper, fallback: SQLWrapper) {
  return sql<string | null>`CASE WHEN EXISTS (SELECT 1 FROM ${enemyParts} WHERE ${enemyParts.enemyId} = ${id})
    THEN '/api/enemy-artwork/' || ${id} ELSE ${fallback} END`;
}

export function enemyImageBytes(url: string | null | undefined) {
  const match=url?.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  return match ? {mime:match[1], bytes:Buffer.from(match[2],"base64")} : undefined;
}

const transparent = {r:0,g:0,b:0,alpha:0};
const size=ENEMY_ARTWORK_SIZE;

/** Canonical still artwork for battle, Clearing, legacy placement and cards.
 * Match the editor's contain-fit rectangles and clipping byte-for-byte. */
export async function composeEnemyArtwork(parts: readonly EnemyArtworkPart[]): Promise<Buffer | undefined> {
  const ordered=orderedEnemyArtworkParts(parts);
  const visible=ordered.filter(part=>!enemyPartIsAlternate(part,ordered));
  const overlays=await Promise.all(visible.map(async part=>{
    const source=enemyImageBytes(part.imageUrl);
    const left=Math.max(0,part.posX), top=Math.max(0,part.posY);
    const right=Math.min(size,part.posX+part.width), bottom=Math.min(size,part.posY+part.height);
    if(!source || right<=left || bottom<=top)return null;
    // The editor and renderer use object-fit contain. Do the same before crop.
    const resized=await sharp(source.bytes,{limitInputPixels:16_000_000}).resize(part.width,part.height,{fit:"contain",background:transparent}).ensureAlpha().png().toBuffer();
    const input=await sharp(resized).extract({left:left-part.posX,top:top-part.posY,width:right-left,height:bottom-top}).png().toBuffer();
    return {input,left,top};
  }));
  const layers=overlays.filter(layer=>layer!==null);
  if(!layers.length)return undefined;
  return sharp({create:{width:size,height:size,channels:4,background:transparent}}).composite(layers).png().toBuffer();
}

// Bound the cache by enemy count, and key it by the actual part content so a
// replacement, resize, move, removal or z-order edit is visible immediately.
const artworkCache=new Map<string,{revision:string;promise:Promise<Buffer|undefined>}>();
export async function cachedEnemyArtwork(id:string, parts:readonly EnemyArtworkPart[]) {
  const revision=createHash("sha256").update(JSON.stringify(parts)).digest("hex");
  const existing=artworkCache.get(id);
  if(existing?.revision===revision)return existing.promise;
  const promise=composeEnemyArtwork(parts);
  artworkCache.delete(id);
  artworkCache.set(id,{revision,promise});
  while(artworkCache.size>40)artworkCache.delete(artworkCache.keys().next().value!);
  try{return await promise;}catch(error){if(artworkCache.get(id)?.promise===promise)artworkCache.delete(id);throw error;}
}
