import { useRef, useState } from "react";
import { X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { readFileAsDataUrl } from "@/lib/utils";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import { useToast } from "@/hooks/use-toast";

export default function CoinBundleEggArtworkEditor({ packLabel, rewardName, catalogItemId, imageUrl, onSave, onRefresh, onClose }: {
  packLabel: string;
  rewardName: string;
  catalogItemId: string | null;
  imageUrl: string | null;
  onSave: (imageUrl: string) => void;
  onRefresh: () => Promise<unknown>;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);

  const save = useMutation({
    mutationFn: async (eggImageData: string) => {
      if (!catalogItemId) throw new Error("The reward pet is not available in the catalog.");
      // Use the existing authorized pet artwork editor. The catalog pet
      // uses the same egg art as its general shop image.
      const response = await apiRequest("PATCH", `/api/admin/shop/${encodeURIComponent(catalogItemId)}`, {
        eggImageData, imageData: eggImageData,
      });
      const item = await response.json();
      if (!item.eggImageUrl) throw new Error("Egg artwork was not returned after saving.");
      return item.eggImageUrl as string;
    },
    onSuccess: (url) => {
      onSave(url);
      void queryClient.invalidateQueries({ queryKey: ["/api/coins/packs"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/admin/shop-items-all"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/shop"] });
      toast({ title: "Reward egg artwork saved!" });
      onClose();
    },
    onError: () => setError("Could not confirm the save. Reload the current catalog artwork or try again."),
  });

  const busy = save.isPending || reading || refreshing;
  const selectFile = async (file?: File) => {
    if (!file) return;
    setError(null);
    if (file.type !== "image/png" || file.size > 20 * 1024 * 1024) {
      setError("Choose a PNG image up to 20 MB.");
      return;
    }
    setReading(true);
    try { setDraft(await readFileAsDataUrl(file)); }
    catch { setError("Could not read that image. Please choose another file."); }
    finally { setReading(false); }
  };

  return <ViewportModalPortal>
    <div className="absolute inset-0 z-[9991] flex items-center justify-center p-3 bg-black/80" onClick={event => { if (!busy && event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label={`Edit ${rewardName} artwork`} data-testid="coin-bundle-egg-editor"
        className="game-message-box w-full max-w-sm max-h-[85%] overflow-y-auto p-4 text-center text-amber-100 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-fantasy text-sm font-bold">Edit bundle egg artwork</h2>
          <button type="button" aria-label="Close egg editor" onClick={onClose} disabled={busy} className="min-w-10 min-h-10 flex items-center justify-center"><X size={20}/></button>
        </div>
        <p className="text-xs">{packLabel} · {rewardName}</p>
        {(draft || imageUrl) ? <img src={draft || imageUrl!} alt={rewardName} className="mx-auto w-36 h-36 object-contain" data-testid="coin-bundle-egg-preview"/>
          : <div className="mx-auto w-36 h-36 grid place-items-center border border-amber-400/40 rounded-lg text-xs">No egg artwork</div>}
        <p className="text-xs text-amber-100/80">Updates this pet’s egg artwork everywhere it appears. The bundle’s reward pet and price stay the same.</p>
        {!catalogItemId && <p role="status" className="text-xs text-amber-200">The configured reward pet could not be matched uniquely in the catalog. Reload its artwork after correcting the pet record.</p>}
        <input ref={uploadRef} type="file" accept="image/png" aria-label="Upload egg PNG" data-testid="coin-bundle-egg-upload" className="hidden" disabled={busy || !catalogItemId}
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void selectFile(file); }}/>
        <button type="button" disabled={busy || !catalogItemId} className="game-message-choice w-full disabled:opacity-50" onClick={() => uploadRef.current?.click()}>{reading ? "Reading…" : "Choose new PNG"}</button>
        <button type="button" disabled={busy} className="game-message-choice w-full disabled:opacity-50" onClick={async () => {
          setRefreshing(true); setError(null);
          try { await onRefresh(); setDraft(null); } catch { setError("Could not reload the catalog. Please try again."); }
          finally { setRefreshing(false); }
        }}>{refreshing ? "Reloading…" : "Reload current catalog artwork"}</button>
        {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
        <button type="button" disabled={!draft || !catalogItemId || busy} data-testid="coin-bundle-egg-save" className="game-message-choice game-message-choice--primary w-full disabled:opacity-50"
          onClick={() => { if (draft) save.mutate(draft); }}>{save.isPending ? "Saving…" : "Save egg artwork"}</button>
      </section>
    </div>
  </ViewportModalPortal>;
}
