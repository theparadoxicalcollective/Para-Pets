import { Suspense, useMemo, useState } from "react";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import PlayerCharacterPartsPreview from "./PlayerCharacterPartsPreview";
import {
  PLAYER_CHARACTER_PART_LABELS,
  SIMPLE_AVATAR_BODY_ORDER,
  canvasAlignedAvatarBodyTransform,
  completePlayerCharacterParts,
  requiredPlayerCharacterPartsForBody,
  supportsPlayerCharacterBack,
  resolvePlayerCharacterParts,
  type PlayerCharacterPart,
  type StoredPlayerCharacterPart,
  type PlayerCharacterPartType,
} from "@shared/playerCharacter";

const PlayerPickupAdminPanel = lazyWithRetry(() => import("./PlayerPickupAdminPanel"));
const PlayerArmorAdminPanel = lazyWithRetry(() => import("./PlayerArmorAdminPanel"));
const PlayerClothingAdminPanel = lazyWithRetry(() => import("./PlayerClothingAdminPanel"));

interface CharacterBase {
  id: string;
  name: string;
  draftParts: StoredPlayerCharacterPart[];
  publishedParts: StoredPlayerCharacterPart[] | null;
  isDefault: boolean;
  revision: number;
  publishedAt: string | null;
  updatedAt: string;
}
type BodyKind = "Masc" | "Fem";
type PendingImages = Partial<Record<PlayerCharacterPartType, string>>;
type PendingBackImages = Partial<Record<PlayerCharacterPartType, string | null>>;

const LIST_KEY = ["/api/admin/player-character/bases"];
const buttonClass = "min-h-[44px] rounded-lg border border-[#b79b55]/70 bg-[#20412b] px-3 py-2 text-sm font-bold text-[#f2da99] disabled:opacity-45";
const cardClass = "rounded-xl border border-[#9c854b]/60 bg-[#10291d]/90 p-3";

const dataFromFile = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => typeof reader.result === "string"
    ? resolve(reader.result) : reject(new Error("Image could not be read"));
  reader.onerror = () => reject(new Error("Image could not be read"));
  reader.readAsDataURL(file);
});

async function requestJson<T>(method: string, url: string, body?: unknown): Promise<T> {
  return (await apiRequest(method, url, body)).json();
}

/** One compact body editor; the clothing editor and shared renderer stay intact. */
export default function PlayerCharacterAdminPanel() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [bodyKind, setBodyKind] = useState<BodyKind>("Fem");
  const [pendingImages, setPendingImages] = useState<PendingImages>({});
  const [pendingBackImages, setPendingBackImages] = useState<PendingBackImages>({});
  const [rearFacing, setRearFacing] = useState(false);
  const [readingParts, setReadingParts] = useState(0);
  const [editorTab, setEditorTab] = useState<"base" | "clothing" | "armor" | "pickup">("base");
  const [clothingOpened, setClothingOpened] = useState(false);
  const [clothingDirty, setClothingDirty] = useState(false);
  const [armorDirty, setArmorDirty] = useState(false);
  const [pickupDirty,setPickupDirty] = useState(false);

  const query = useQuery<CharacterBase[]>({
    queryKey: LIST_KEY,
    queryFn: () => requestJson<CharacterBase[]>("GET", "/api/admin/player-character/bases"),
  });
  const bases = query.data ?? [];
  // Existing Masc and Fem drafts are reused, not silently recreated or deleted.
  const selected = bases.find(base => base.name.trim().toLowerCase() === bodyKind.toLowerCase());
  const changedTypes = SIMPLE_AVATAR_BODY_ORDER.filter(type => !!pendingImages[type]);
  const dirty = changedTypes.length > 0 || Object.keys(pendingBackImages).length > 0;
  // Older saves used anatomy-specific offsets and widths. Show the correct
  // common-canvas composition immediately, even before those drafts are saved
  // again. The existing published snapshot stays completely untouched.
  const savedParts = useMemo(
    () => selected ? resolvePlayerCharacterParts(selected.draftParts) : [],
    [selected],
  );
  const needsAlignment = savedParts.some(part => {
    const aligned = canvasAlignedAvatarBodyTransform(part.partType);
    return part.xPct !== aligned.xPct || part.yPct !== aligned.yPct
      || part.widthPct !== aligned.widthPct
      || part.pivotXPct !== aligned.pivotXPct
      || part.pivotYPct !== aligned.pivotYPct
      || part.rotationDeg !== aligned.rotationDeg
      || part.zIndex !== aligned.zIndex;
  });
  const previewParts = useMemo(() => {
    let draft: PlayerCharacterPart[] = savedParts.map(part => ({
      ...part, ...canvasAlignedAvatarBodyTransform(part.partType),
    }));
    for (const type of SIMPLE_AVATAR_BODY_ORDER) {
      const upload = pendingImages[type];
      const backUpload = pendingBackImages[type];
      if (!upload && backUpload === undefined) continue;
      const existing = draft.find(part => part.partType === type);
      const imageUrl = upload ?? existing?.imageUrl ?? null;
      const backImageUrl = backUpload === null ? undefined : backUpload ?? existing?.backImageUrl;
      draft = draft.filter(part => part.partType !== type);
      if (imageUrl || backImageUrl) draft.push({
        ...canvasAlignedAvatarBodyTransform(type),
        partType: type,
        imageUrl,
        backImageUrl,
      });
    }
    return draft.sort((a, b) => a.zIndex - b.zIndex);
  }, [savedParts, pendingImages, pendingBackImages]);

  const updateCache = (base: CharacterBase) => {
    qc.setQueryData<CharacterBase[]>(LIST_KEY, old => {
      const values = old ?? [];
      return values.some(item => item.id === base.id)
        ? values.map(item => item.id === base.id ? base : item)
        : [...values, base];
    });
  };
  const reportError = (error: unknown) => {
    toast({
      title: "Avatar body not saved",
      description: error instanceof Error ? error.message : "Please retry.",
      variant: "destructive",
    });
    void qc.invalidateQueries({ queryKey: LIST_KEY });
  };

  // Create the selected base if needed, then commit every new part in one
  // version-checked update. Failure keeps uploads visible for retry.
  const saveBody = useMutation({
    mutationFn: async (input: { kind: BodyKind; base?: CharacterBase; images: PendingImages; backImages: PendingBackImages }) => {
      const base = input.base ?? await requestJson<CharacterBase>(
        "POST", "/api/admin/player-character/bases", { name: input.kind },
      );
      // A new empty base may be created even if the later image save fails.
      // Cache its ID immediately so retry does not create a duplicate body.
      if (!input.base) updateCache(base);
      const parts = SIMPLE_AVATAR_BODY_ORDER
        .filter(type => !!input.images[type] || input.backImages[type] !== undefined)
        .map(type => ({
          partType: type,
          imageData: input.images[type],
          backImageData: input.backImages[type] ?? undefined,
          removeBackImage: input.backImages[type] === null ? true : undefined,
        }));
      return requestJson<CharacterBase>(
        "PUT", "/api/admin/player-character/bases/" + base.id + "/body",
        { expectedRevision: base.revision, parts },
      );
    },
    onSuccess: base => {
      updateCache(base);
      setPendingImages({});
      setPendingBackImages({});
      void qc.invalidateQueries({ queryKey: ["/api/admin/player-character/clothing"] });
      toast({
        title: bodyKind + " body saved",
        description: completePlayerCharacterParts(base.draftParts, base.name)
          ? "Players can choose this body now."
          : "Save the remaining body parts before players can select it or create clothing.",
      });
    },
    onError: reportError,
  });

  const busy = saveBody.isPending || readingParts > 0;

  const openImage = async (partType: PlayerCharacterPartType, file: File | undefined, back = false) => {
    if (!file) return;
    if (!["image/png", "image/webp"].includes(file.type) || file.size > 5_000_000) {
      toast({ title: "Unsupported image", description: "Choose a PNG or WebP under 5 MB.", variant: "destructive" });
      return;
    }
    setReadingParts(value => value + 1);
    try {
      const imageData = await dataFromFile(file);
      // The server accepts up to 50 MB of JSON; cap all pending artwork at
      // 40 MB encoded so one Save Body cannot exceed the request limit.
      const fronts = back ? pendingImages : { ...pendingImages, [partType]: imageData };
      const backs = back ? { ...pendingBackImages, [partType]: imageData } : pendingBackImages;
      const pendingBytes = [...Object.values(fronts), ...Object.values(backs)]
        .reduce<number>((sum, data) => sum + (data?.length ?? 0), 0);
      if (pendingBytes > 40_000_000) {
        toast({ title: "Body images are too large together",
          description: "Choose smaller images before saving.", variant: "destructive" });
        return;
      }
      if (back) {
        setPendingBackImages(previous => ({ ...previous, [partType]: imageData }));
        setRearFacing(true);
      } else setPendingImages(previous => ({ ...previous, [partType]: imageData }));
    } catch (error) {
      reportError(error);
    } finally {
      setReadingParts(value => value - 1);
    }
  };

  const chooseBody = (kind: BodyKind) => {
    if (busy || dirty) return;
    setBodyKind(kind);
    setRearFacing(false);
  };
 
  return (
    <section data-testid="player-character-admin-panel" className="space-y-3 text-[#f3dfac]">
      <div role="tablist" aria-label="Avatar administration" className="grid grid-cols-2 sm:grid-cols-4 gap-1">
        <button type="button" role="tab" aria-selected={editorTab === "base"}
          disabled={clothingDirty || armorDirty || pickupDirty} className={buttonClass}
          onClick={() => setEditorTab("base")}
          style={{ borderColor: editorTab === "base" ? "#f1d18c" : "#816f43" }}>
          Base Body
        </button>
        <button type="button" role="tab" aria-selected={editorTab === "clothing"}
          disabled={dirty || busy || armorDirty || pickupDirty} className={buttonClass}
          data-testid="avatar-open-create-clothing"
          onClick={() => { setClothingOpened(true); setEditorTab("clothing"); }}
          style={{ borderColor: editorTab === "clothing" ? "#f1d18c" : "#816f43" }}>
          Create Clothing
        </button>
        <button type="button" role="tab" aria-selected={editorTab === "armor"}
          disabled={dirty || busy || clothingDirty || pickupDirty} className={buttonClass}
          onClick={() => setEditorTab("armor")} style={{borderColor: editorTab === "armor" ? "#f1d18c" : "#816f43"}}>Equipment</button>
        <button type="button" role="tab" aria-selected={editorTab==="pickup"} className={buttonClass}
          disabled={dirty||busy||clothingDirty||armorDirty}
          onClick={()=>setEditorTab("pickup")} style={{borderColor:editorTab==="pickup"?"#f1d18c":"#816f43"}}>Pickup</button>
      </div>

      {editorTab === "base" && (
        <div className="space-y-3">
          <div className={cardClass}>
            <div role="group" aria-label="Avatar body type" className="grid grid-cols-2 gap-2">
              {(["Masc", "Fem"] as const).map(kind => (
                <button key={kind} type="button"
                  data-testid={"avatar-body-" + kind.toLowerCase()}
                  aria-pressed={bodyKind === kind}
                  disabled={busy || (dirty && bodyKind !== kind)}
                  className={buttonClass}
                  style={{ borderColor: bodyKind === kind ? "#f7d58f" : "#816f43",
                    background: bodyKind === kind ? "#28553a" : "#102b1e" }}
                  onClick={() => chooseBody(kind)}>
                  {kind}
                </button>
              ))}
            </div>
          </div>

          <div className={cardClass}>
            <h2 className="mb-2 text-center font-fantasy text-lg font-bold text-[#f6da92]">{bodyKind} Body</h2>
            <div role="group" aria-label="Body preview facing" className="mb-2 grid grid-cols-2 gap-2">
              {([false, true] as const).map(back => (
                <button key={String(back)} type="button" className={buttonClass}
                  aria-pressed={rearFacing === back} data-testid={back ? "avatar-preview-back" : "avatar-preview-front"}
                  style={{ background: rearFacing === back ? "#28553a" : "#102b1e" }}
                  onClick={() => setRearFacing(back)}>{back ? "Back" : "Front"}</button>
              ))}
            </div>
            {rearFacing && <p className="mb-2 text-center text-[11px] text-[#dcca91]">
              Parts without back artwork use the front image.
            </p>}
            <div className="mx-auto w-full max-w-[360px]" data-testid="avatar-body-preview-box">
              <PlayerCharacterPartsPreview parts={previewParts} rearFacing={rearFacing} />
            </div>
          </div>

          <div className={cardClass}>
            <div role="group" aria-label="Body part image uploads"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SIMPLE_AVATAR_BODY_ORDER.map(type => {
                const part = previewParts.find(part => part.partType === type);
                const image = part?.imageUrl;
                const backImage = part?.backImageUrl;
                const label = type === "top" ? "Torso" : PLAYER_CHARACTER_PART_LABELS[type];
                return (
                  <div key={type} className="flex min-w-0 flex-col gap-1">
                    <label
                      data-testid={"avatar-body-upload-tile-" + type}
                      className="relative flex min-h-[90px] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-[#b79b55]/65 bg-[#123425] px-2 py-2 text-center text-xs text-[#f4dda4] focus-within:outline focus-within:outline-2 focus-within:outline-[#f7d58f]">
                      {image
                        ? <img src={image} alt="" draggable={false} className="h-10 w-12 object-contain" />
                        : <span aria-hidden="true" className="text-2xl leading-none">+</span>}
                      <span>{label}</span>
                      {type === "top" && <span className="text-[10px] text-[#dcca91]">
                        {bodyKind === "Masc" ? "Optional for Masc" : "Required for Fem"}
                      </span>}
                      {pendingImages[type] && <span className="text-[10px] text-[#ffe58f]">New</span>}
                      <input type="file" accept="image/png,image/webp"
                        aria-label={"Upload " + (type === "top" ? "Torso" : PLAYER_CHARACTER_PART_LABELS[type])}
                        data-testid={"avatar-upload-" + type}
                        className="sr-only"
                        disabled={busy}
                        onChange={event => {
                          void openImage(type, event.currentTarget.files?.[0]);
                          event.currentTarget.value = "";
                        }} />
                    </label>
                    {supportsPlayerCharacterBack(bodyKind, type) && (
                      <div className="rounded-lg border border-[#b79b55]/65 bg-[#102b1e] px-2 py-1 text-center text-xs">
                        <label className="flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-1 focus-within:outline focus-within:outline-2 focus-within:outline-[#f7d58f]"
                          data-testid={"avatar-body-back-tile-" + type}>
                          {backImage && <img src={backImage} alt="" draggable={false} className="h-10 w-12 object-contain" />}
                          <span>{backImage ? "Replace Back" : "+ Back"}</span>
                          <span className="text-[10px] text-[#dcca91]">{pendingBackImages[type] ? "New" : "Optional"}</span>
                          <input type="file" accept="image/png,image/webp"
                            aria-label={"Upload " + label + " back"}
                            data-testid={"avatar-upload-back-" + type} className="sr-only" disabled={busy}
                            onChange={event => {
                              void openImage(type, event.currentTarget.files?.[0], true);
                              event.currentTarget.value = "";
                            }} />
                        </label>
                        {backImage && <button type="button" className="min-h-[44px] w-full text-[11px] text-[#ddc99b] underline"
                          aria-label={"Remove " + label + " back"} data-testid={"avatar-remove-back-" + type}
                          disabled={busy} onClick={() => setPendingBackImages(previous => ({ ...previous, [type]: null }))}>
                          Remove Back
                        </button>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-center text-[11px] text-[#cbbb91]">
              Transparent PNG or WebP · {previewParts.filter(part => part.imageUrl).length}/8 front slots · {requiredPlayerCharacterPartsForBody(bodyKind).length} required
            </p>
            <p className="mt-1 text-center text-[11px] text-[#cbbb91]">
              {previewParts.filter(part => part.backImageUrl && supportsPlayerCharacterBack(bodyKind, part.partType)).length}/{SIMPLE_AVATAR_BODY_ORDER.filter(type => supportsPlayerCharacterBack(bodyKind, type)).length} optional back slots
            </p>
            <button type="button" data-testid="avatar-save-body"
              className={buttonClass + " mt-3 w-full"}
              disabled={busy || (!dirty && !needsAlignment)}
              onClick={() => saveBody.mutate({ kind: bodyKind, base: selected, images: { ...pendingImages }, backImages: { ...pendingBackImages } })}>
              {saveBody.isPending ? "Saving Body…" : "Save Body"}
            </button>
            {dirty && (
              <button type="button" className="mt-2 min-h-[44px] w-full text-xs text-[#ddc99b] underline"
                disabled={busy} onClick={() => { setPendingImages({}); setPendingBackImages({}); }}>
                Discard unsaved uploads
              </button>
            )}
          </div>

          {selected && completePlayerCharacterParts(selected.draftParts, selected.name) && (
            <p role="status" className="text-center text-xs text-[#decb99]">
              Complete body saved. Players can choose this body; no publishing step needed.
            </p>
          )}
          {query.isLoading && <p role="status" className="text-center text-xs">Loading bodies…</p>}
          {query.isError && (
            <button type="button" className={buttonClass} onClick={() => void query.refetch()}>
              Retry loading bodies
            </button>
          )}
        </div>
      )}

      {editorTab === "armor" && <Suspense fallback={<p>Loading armor editor…</p>}>
        <PlayerArmorAdminPanel bases={bases} onDirtyChange={setArmorDirty} />
      </Suspense>}
      {editorTab==="pickup" && <Suspense fallback={<p>Loading pickup editor…</p>}>
        <PlayerPickupAdminPanel bases={bases} onDirtyChange={setPickupDirty}/>
      </Suspense>}
      {clothingOpened && (
        <div className={editorTab === "clothing" ? "" : "hidden"}>
          <Suspense fallback={<p className="p-3 text-sm text-[#e3cc9a]">Loading clothing editor…</p>}>
            <PlayerClothingAdminPanel onDirtyChange={setClothingDirty} />
          </Suspense>
        </div>
      )}
    </section>
  );
}
