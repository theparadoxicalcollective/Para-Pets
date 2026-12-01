import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import PlayerCharacterRenderer from "./PlayerCharacterRenderer";
import { ARMOR_BODY_CHOICES, ARMOR_SLOTS, armorSegmentsForBody, type AdminArmorItem, type ArmorArtwork, type ArmorBody } from "@shared/playerArmor";
import { canvasClothingFit, PLAYER_CLOTHING_FREE_SLOTS, type PlayerClothingSlot, type PlayerClothingSegment } from "@shared/playerCharacterClothing";
import { PLAYER_CHARACTER_PART_TYPES, availablePlayerCharacterBody, type PlayerCharacterPartType } from "@shared/playerCharacter";
import type { AvatarClothingLayer } from "@/lib/playerAvatarWardrobe";

type Base = Omit<Parameters<typeof availablePlayerCharacterBody>[0], "publishedAt" | "updatedAt"> & { publishedAt: string | null; updatedAt: string };
type Piece = { slot: PlayerClothingSlot; partType: PlayerCharacterPartType; imageUrl: string; imageData?: string; backImageUrl?: string; backImageData?: string; removeBackImage?: boolean; sizePct: number };
const key = ["/api/admin/player-character/armor"];
const button = "min-h-10 rounded-lg border border-[#b79b55]/70 bg-[#20412b] px-3 py-1.5 text-sm text-[#f3dfac] disabled:opacity-45";
const field = "min-h-10 w-full rounded-lg border border-[#9c854b]/60 bg-[#10291d] px-2 text-sm text-[#f3dfac]";
const card = "rounded-xl border border-[#9c854b]/60 bg-[#10291d]/90 p-3";
const defaultAttachment: Record<string, PlayerCharacterPartType> = {helmet:"head", weapon:"right_arm", armor:"top", boots:"left_foot", charm:"top"};
const attachmentLabel = (part: string) => part.replaceAll("_", " ").replace(/\b\w/g,c=>c.toUpperCase());
const sourcePieces = (artwork: ArmorArtwork, body: ArmorBody): Piece[] =>
  artwork[body].map(piece => ({ slot: piece.slot!, partType: piece.partType, imageUrl: piece.imageUrl, backImageUrl: piece.backImageUrl, sizePct: piece.fit.widthPct }));

export default function PlayerArmorAdminPanel({ bases, onDirtyChange }: {
  bases: Base[]; onDirtyChange: (dirty: boolean) => void;
}) {
  const qc = useQueryClient(), { toast } = useToast();
  const catalog = useQuery<AdminArmorItem[]>({ queryKey: key });
  const [search, setSearch] = useState(""), [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string|null>(null);
  const [body, setBody] = useState<ArmorBody>("shared");
  const [sharedPreview, setSharedPreview] = useState<"fem"|"masc">("fem");
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [revision, setRevision] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [reading, setReading] = useState(false);
  const [animate, setAnimate] = useState(false);
  const [previewRear, setPreviewRear] = useState(false);
  const selected = catalog.data?.find(item => item.id === selectedId);
  const filtered = useMemo(() => (catalog.data ?? []).filter(item =>
    (filter === "all" || item.slot === filter) && item.name.toLowerCase().includes(search.trim().toLowerCase())),
  [catalog.data, filter, search]);
  const previewBase = bases.find(base => base.name.trim().toLowerCase() === (body === "shared" ? sharedPreview : body));
  const available = previewBase && availablePlayerCharacterBody({...previewBase, publishedAt: previewBase.publishedAt ? new Date(previewBase.publishedAt) : null, updatedAt: new Date(previewBase.updatedAt)});
  const busy = reading;
  const save = useMutation({
    mutationFn: async () => {
      if (!selected || pieces.some(piece => !piece.imageUrl)) throw new Error("Choose an image for every armor piece.");
      const result = await apiRequest("PUT", key[0]+"/"+encodeURIComponent(selected.id)+"/"+body, {
        expectedRevision: revision,
        pieces: pieces.map(({slot,partType,imageData,backImageData,removeBackImage,sizePct}) => ({
          slot,partType,sizePct,...(imageData ? { imageData } : {}),
          ...(backImageData ? { backImageData } : {}),
          ...(removeBackImage ? { removeBackImage: true } : {}),
        })),
      });
      return await result.json() as ArmorArtwork;
    },
    onSuccess: artwork => {
      qc.setQueryData<AdminArmorItem[]>(key, old => old?.map(item => item.id === selectedId ? {...item,artwork} : item));
      setRevision(artwork.revision); setPieces(sourcePieces(artwork,body)); setDirty(false);
      void qc.invalidateQueries({ queryKey: ["/api/player-avatar"] });
      toast({title:"Armor artwork saved",description:"Equipped armor will use the new artwork."});
    },
    onError: error => toast({title:"Could not save armor",description: error instanceof Error ? error.message : "Try again.",variant:"destructive"}),
  });
  useEffect(() => { onDirtyChange(dirty || reading || save.isPending); return () => onDirtyChange(false); }, [dirty, reading, save.isPending, onDirtyChange]);
  const choose = (item: AdminArmorItem|null, nextBody: ArmorBody = "shared") => {
    if (dirty && !window.confirm("Discard unsaved armor artwork?")) return;
    setSelectedId(item?.id ?? null); setBody(nextBody); setRevision(item?.artwork.revision ?? 0);
    setPieces(item ? sourcePieces(item.artwork,nextBody) : []); setDirty(false);
    if (item?.id !== selectedId) setPreviewRear(false);
  };
  const changePiece = (slot: PlayerClothingSlot, update: Partial<Piece>) => {
    setPieces(old => old.map(piece => piece.slot === slot ? {...piece,...update} : piece)); setDirty(true);
  };
  const upload = async (slot: PlayerClothingSlot, file: File|undefined, rear = false) => {
    if (!file) return;
    if (!["image/png","image/webp"].includes(file.type) || file.size > 5_000_000) {
      toast({title:"Choose a transparent PNG or WebP under 5 MB",variant:"destructive"}); return;
    }
    setReading(true);
    try {
      const imageData = await new Promise<string>((resolve,reject) => {
        const reader = new FileReader(); reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Invalid image"));
        reader.onerror = () => reject(new Error("Image could not be read")); reader.readAsDataURL(file);
      });
      const bytes = imageData.length + pieces.reduce((sum,piece) => sum
        + (piece.slot===slot && !rear ? 0 : piece.imageData?.length ?? 0)
        + (piece.slot===slot && rear ? 0 : piece.backImageData?.length ?? 0),0);
      if (bytes > 40_000_000) throw new Error("Choose smaller images before saving.");
      changePiece(slot,rear ? {backImageData:imageData,backImageUrl:imageData,removeBackImage:false} : {imageData,imageUrl:imageData});
    } catch(error) { toast({title:"Could not read armor image",description:error instanceof Error ? error.message : undefined,variant:"destructive"}); }
    finally { setReading(false); }
  };
  const add = () => {
    const slot = PLAYER_CLOTHING_FREE_SLOTS.find(slot => !pieces.some(piece=>piece.slot === slot));
    if (!slot) return;
    setPieces(old=>[...old,{slot,partType:defaultAttachment[selected?.slot??"armor"]??"top",imageUrl:"",sizePct:100}]); setDirty(true);
  };
  const previewSegments: readonly PlayerClothingSegment[] = pieces.length || dirty
    ? pieces.filter(piece=>piece.imageUrl).map(piece=>({slot:piece.slot,partType:piece.partType,imageUrl:piece.imageUrl,backImageUrl:piece.backImageUrl,
      fit:{...canvasClothingFit(),widthPct:piece.sizePct},canvasAligned:true,renderPlane:"with_part"}))
    : selected ? armorSegmentsForBody(selected.artwork, body==="shared"?undefined:body) : [];
  const layers: AvatarClothingLayer[] = selected && selected.slot && previewSegments.length ? [{
    category:"accessories", inventoryId:selected.id, armorSlot:selected.slot, segments:previewSegments,
  }] : [];
  const locked = busy || save.isPending;
  return <section data-testid="avatar-armor-admin" className="space-y-3">
    {!selected ? <div className={card}>
      <h2 className="font-fantasy text-lg font-bold">Armor Equipment</h2>
      <p className="mb-3 text-xs text-[#ddc99b]">All armor from the Item Database appears here automatically. Choose an item to attach its wearable artwork; ownership, rarity and bonuses stay on the original item.</p>
      <div className="grid grid-cols-[1fr_auto] gap-2 mb-3">
        <input type="search" className={field} aria-label="Search armor" placeholder="Search armor…" value={search} onChange={event=>setSearch(event.target.value)}/>
        <select className={field} aria-label="Filter armor slot" value={filter} onChange={event=>setFilter(event.target.value)}>
          <option value="all">All slots</option>{ARMOR_SLOTS.map(slot=><option key={slot} value={slot}>{attachmentLabel(slot)}</option>)}
        </select>
      </div>
      {catalog.isLoading ? <p role="status">Loading armor…</p> : catalog.isError ? <button className={button} onClick={()=>void catalog.refetch()}>Retry loading armor</button> :
      <div className="grid gap-2 sm:grid-cols-2">
        {filtered.map(item=><button type="button" key={item.id} data-testid={"avatar-armor-item-"+item.id} onClick={()=>choose(item)}
          className="flex min-h-14 items-center gap-2 rounded-lg border border-[#9c854b]/60 bg-black/20 p-2 text-left">
          {item.imageUrl && <img src={item.imageUrl} alt="" className="h-10 w-10 shrink-0 object-contain"/>}
          <span className="min-w-0 flex-1"><b className="block truncate text-sm">{item.name}</b><span className="text-xs text-[#ddc99b]">{item.slot ? attachmentLabel(item.slot) : "Assign an armor slot in Item Database"}</span></span>
          <span className="shrink-0 text-xs" style={{color:Object.values(item.artwork).some(value=>Array.isArray(value)&&value.length)?"#86efac":"#ddc99b"}}>{item.artwork.shared.length||item.artwork.fem.length||item.artwork.masc.length?"✓ Fitted":"Fit"}</span>
        </button>)}
        {!filtered.length && <p className="text-xs text-[#ddc99b]">No matching armor.</p>}
      </div>}
    </div> : <div className={card+" space-y-3"}>
      <div className="flex items-center justify-between gap-2"><button type="button" className={button} onClick={()=>choose(null)} disabled={locked}>‹ Armor list</button><h2 className="text-sm font-bold text-right">{selected.name}</h2></div>
      <p className="text-xs text-[#ddc99b]">Use transparent artwork aligned to the 1000 × 1000 avatar canvas. Each piece can have an optional back image, using the same attachment and size when walking away. Existing front-only armor remains wearable. Adjust size around the visible artwork without changing the attachment. Shared artwork works on both bodies; a Fem or Masc set overrides it.</p>
      <div role="group" aria-label="Armor artwork body" className="grid grid-cols-3 gap-1">
        {ARMOR_BODY_CHOICES.map(value=><button type="button" key={value} className={button} aria-pressed={body===value} disabled={locked} onClick={()=>choose(selected,value)} style={{borderColor:body===value?"#f1d18c":undefined}}>{value==="shared"?"Both bodies":attachmentLabel(value)}</button>)}
      </div>
      {body==="shared"&&<select aria-label="Preview body" className={field} value={sharedPreview} onChange={event=>setSharedPreview(event.target.value as "fem"|"masc")}><option value="fem">Preview Fem</option><option value="masc">Preview Masc</option></select>}
      {available ? <div className="mx-auto max-w-[240px]">
        <div className="relative aspect-square"><PlayerCharacterRenderer parts={available.parts} clothingLayers={layers} motion={animate?"walk":"static"} rearFacing={previewRear} ariaLabel="Armor artwork preview"/></div>
        <div role="group" aria-label="Preview armor direction" className="grid grid-cols-2 gap-1 mb-2">
          {([false,true] as const).map(rear=><button key={String(rear)} type="button" className={button} aria-pressed={previewRear===rear} onClick={()=>setPreviewRear(rear)} style={{borderColor:previewRear===rear?"#f1d18c":undefined}}>{rear?"Back":"Front"}</button>)}
        </div>
        <button className={button+" mx-auto block"} type="button" aria-pressed={animate} onClick={()=>setAnimate(value=>!value)}>{animate?"Stop motion":"Preview walking"}</button>
      </div>:<p className="text-sm text-[#ddc99b]">Save this avatar body first to preview its armor.</p>}
      {!selected.slot&&<p className="text-sm text-amber-200">Assign this item an armor slot in Item Database before it can be equipped.</p>}
      <div className="space-y-2">{pieces.map((piece,index)=><div key={piece.slot} className="rounded-lg border border-[#9c854b]/50 p-2 space-y-2">
        <div className="flex items-center gap-2">
        <label className="relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded border border-amber-500/50 bg-black/25 grid place-items-center text-[10px]">
          {piece.imageUrl?<img src={piece.imageUrl} alt="" className="h-full w-full object-contain"/>:"Front"}
          <input type="file" accept="image/png,image/webp" aria-label={"Upload armor piece "+(index+1)} className="absolute inset-0 opacity-0 cursor-pointer" disabled={locked} onChange={event=>{void upload(piece.slot,event.currentTarget.files?.[0]);event.currentTarget.value="";}}/>
        </label>
        <label className="min-w-0 flex-1 text-xs">Attach piece {index+1} to<select className={field} aria-label={"Attachment for piece "+(index+1)} value={piece.partType} disabled={locked} onChange={event=>changePiece(piece.slot,{partType:event.target.value as PlayerCharacterPartType})}>{PLAYER_CHARACTER_PART_TYPES.map(part=><option key={part} value={part}>{attachmentLabel(part)}</option>)}</select></label>
        <button className={button+" shrink-0 px-2"} type="button" aria-label={"Remove armor piece "+(index+1)} disabled={locked} onClick={()=>{setPieces(old=>old.filter(p=>p.slot!==piece.slot));setDirty(true);}}>×</button>
        </div>
        <div className="flex items-center gap-2">
          {piece.backImageUrl && <img src={piece.backImageUrl} alt="Back artwork" className="h-9 w-9 shrink-0 rounded border border-[#9c854b]/50 bg-black/25 object-contain"/>}
          <label className={button+" relative flex min-w-0 flex-1 items-center justify-center cursor-pointer text-xs"}>
            {piece.backImageUrl ? "Replace back" : "+ Back image (optional)"}
            <input type="file" accept="image/png,image/webp" aria-label={"Upload back of armor piece "+(index+1)} className="absolute inset-0 w-full opacity-0 cursor-pointer" disabled={locked} onChange={event=>{void upload(piece.slot,event.currentTarget.files?.[0],true);event.currentTarget.value="";}}/>
          </label>
          {piece.backImageUrl && <button type="button" className={button+" shrink-0 px-2"} aria-label={"Remove back of armor piece "+(index+1)} disabled={locked} onClick={()=>changePiece(piece.slot,{backImageUrl:undefined,backImageData:undefined,removeBackImage:true})}>×</button>}
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button type="button" className={button+" min-w-10"} aria-label={"Decrease armor piece "+(index+1)+" size"} disabled={locked||piece.sizePct<=10} onClick={()=>changePiece(piece.slot,{sizePct:Math.max(10,piece.sizePct-5)})}>−</button>
          <label className="min-w-0 flex-1 text-center">Size · {piece.sizePct}%
            <input type="range" min={10} max={150} step={1} value={piece.sizePct} aria-label={"Size of armor piece "+(index+1)} className="block w-full accent-[#e6c477]" disabled={locked} onChange={event=>changePiece(piece.slot,{sizePct:Number(event.target.value)})}/>
          </label>
          <button type="button" className={button+" min-w-10"} aria-label={"Increase armor piece "+(index+1)+" size"} disabled={locked||piece.sizePct>=150} onClick={()=>changePiece(piece.slot,{sizePct:Math.min(150,piece.sizePct+5)})}>+</button>
        </div>
      </div>)}</div>
      <button type="button" className={button+" w-full"} disabled={locked||pieces.length>=12} onClick={add}>+ Add armor piece</button>
      <button type="button" data-testid="save-avatar-armor" className={button+" w-full font-bold"} disabled={locked||!dirty||pieces.some(piece=>!piece.imageUrl)} onClick={()=>save.mutate()}>{save.isPending?"Saving…":"Save Armor Artwork"}</button>
      {dirty&&<button type="button" className="w-full text-xs underline" disabled={locked} onClick={()=>{setPieces(sourcePieces(selected.artwork,body));setRevision(selected.artwork.revision);setDirty(false);}}>Discard changes</button>}
    </div>}
  </section>;
}
