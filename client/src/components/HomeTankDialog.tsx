import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fish, X } from "lucide-react";
import type { DecorSwimScene } from "@shared/decorSwimAreas";
import { DEFAULT_HOME_TANK_FISH, homeTankSlot } from "@shared/homeDecorHabitat";
import { apiRequest } from "@/lib/queryClient";
import DecorSwimFish from "./DecorSwimFish";
import ViewportModalPortal from "./ViewportModalPortal";

type OwnedFish = {
  id: string;
  inAquarium: boolean;
  aquariumSlot: string;
  item: { name: string; imageUrl: string | null } | null;
};
type Direction = "add" | "remove";
type FishMove = { fish: OwnedFish; action: Direction };
type Drag = FishMove & { pointerId: number; startX: number; startY: number };

const bagKey = ["/api/fishing/inventory"];
const placedKey = ["/api/pet-house/decor/placed"];
const fishTile = "flex min-w-16 flex-col items-center gap-1 rounded-lg border border-[#9d854b]/60 bg-[#173b2c] p-1.5 text-[11px] text-[#f6e3a9] touch-none disabled:opacity-50 aria-pressed:border-[#ffdd85]";
function FishImage({ fish }: { fish: OwnedFish }) {
  return fish.item?.imageUrl
    ? <img src={fish.item.imageUrl} alt="" draggable={false} loading="lazy" className="h-9 w-12 object-contain" />
    : <Fish aria-hidden="true" size={26} className="my-1" />;
}
function within(node: HTMLElement | null, x: number, y: number) {
  const bounds = node?.getBoundingClientRect();
  return !!bounds && x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
}

export function HomeTankButton({ name, onOpen }: { name: string; onOpen: () => void }) {
  return <button type="button" data-testid="home-tank-edit" aria-label={"Manage fish in " + name}
    className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#d0aa58] bg-[#0d2c21] text-[#f8df95] shadow-md"
    onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); onOpen(); }}>
    <Fish aria-hidden="true" size={19} />
  </button>;
}

export default function HomeTankDialog({ placementId, name, imageUrl, scene, flipped, capacity = DEFAULT_HOME_TANK_FISH, onClose }: {
  placementId: string; name: string; imageUrl: string | null; scene: DecorSwimScene; flipped: boolean;
  capacity?: number; onClose: () => void;
}) {
  const cache = useQueryClient();
  const inventory = useQuery<OwnedFish[]>({ queryKey: bagKey, staleTime: 0 });
  const [chosen, setChosen] = useState<FishMove | null>(null);
  const [ghost, setGhost] = useState<{ fish: OwnedFish; x: number; y: number } | null>(null);
  const [size, setSize] = useState(0);
  const artwork = useRef<HTMLDivElement>(null), tank = useRef<HTMLElement>(null), bag = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const submitting = useRef(false);
  const transfer = useMutation({
    mutationFn: ({ fish, action }: FishMove) => apiRequest("PATCH", "/api/pet-house/decor/placed/" + placementId + "/fish", { fishId: fish.id, action }),
    onSettled: async () => {
      await Promise.all([cache.invalidateQueries({ queryKey: bagKey }), cache.invalidateQueries({ queryKey: placedKey })]);
      submitting.current = false;
    },
  });
  const fishInTank = (inventory.data ?? []).filter(fish => fish.inAquarium && fish.aquariumSlot === homeTankSlot(placementId));
  const bagFish = (inventory.data ?? []).filter(fish => !fish.inAquarium && fish.item);
  const full = fishInTank.length >= capacity;

  useEffect(() => {
    const node = artwork.current;
    if (!node) return;
    const measure = () => setSize(node.clientWidth);
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(node);
    return () => resize.disconnect();
  }, []);

  const move = (move: FishMove) => {
    if (submitting.current || (move.action === "add" && full)) return;
    submitting.current = true;
    setChosen(null);
    transfer.mutate(move);
  };
  const pointerDown = (event: PointerEvent<HTMLButtonElement>, fish: OwnedFish, action: Direction) => {
    if (!event.isPrimary || event.button !== 0 || submitting.current) return;
    suppressClick.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, fish, action, startX: event.clientX, startY: event.clientY };
  };
  const pointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (current?.pointerId !== event.pointerId) return;
    if (!suppressClick.current && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 8) return;
    suppressClick.current = true;
    setGhost({ fish: current.fish, x: event.clientX, y: event.clientY });
  };
  const pointerEnd = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setGhost(null);
    if (event.type !== "pointerup" || !suppressClick.current) return;
    if (within(current.action === "add" ? tank.current : bag.current, event.clientX, event.clientY)) move(current);
  };
  const renderFish = (fish: OwnedFish, action: Direction) => <button key={fish.id} type="button"
    aria-pressed={chosen?.fish.id === fish.id}
    aria-label={(action === "add" ? "Bag fish: " : "Tank fish: ") + (fish.item?.name ?? "Fish")}
    disabled={transfer.isPending || (action === "add" && full)} className={fishTile}
    onPointerDown={event => pointerDown(event, fish, action)} onPointerMove={pointerMove}
    onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onLostPointerCapture={pointerEnd}
    onClick={event => { if (!event.detail || !suppressClick.current) setChosen({ fish, action }); }}>
    <FishImage fish={fish}/><span className="max-w-20 truncate">{fish.item?.name ?? "Fish"}</span>
  </button>;

  return <ViewportModalPortal>
    <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/70 px-3 py-[max(12px,env(safe-area-inset-top))]"
      onKeyDown={event => { if (event.key === "Escape") onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label={name + " aquarium"} data-testid="home-tank-dialog"
        className="flex max-h-full w-full max-w-md flex-col gap-2 overflow-y-auto rounded-2xl border border-[#a98c4d] bg-[#10291f] p-3 text-[#f8e3a9] shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-2">
          <div><h2 className="font-fantasy text-lg">{name}</h2><p className="text-xs">{fishInTank.length} / {capacity} player fish</p></div>
          <button autoFocus type="button" aria-label="Close aquarium" className="grid h-11 w-11 place-items-center rounded-full border border-[#a98c4d]" onClick={onClose}><X size={19}/></button>
        </header>
        <p className="text-xs text-[#e7d4a6]">Drag fish between your tank and fish bag, or select a fish to move it.</p>
        <section ref={tank} aria-label="Tank" data-testid="home-tank-drop"
          className="shrink-0 rounded-xl border border-[#a98c4d]/60 bg-[#071c16] p-2">
          <div ref={artwork} className="relative mx-auto aspect-square w-[min(100%,38dvh,320px)]">
            {imageUrl && <img src={imageUrl} alt="" className="h-full w-full object-contain" draggable={false} style={{ transform: flipped ? "scaleX(-1)" : undefined }} />}
            <DecorSwimFish scene={scene} size={size} flipped={flipped}/>
          </div>
          {fishInTank.length > 0 && <div className="flex gap-1 overflow-x-auto py-1">{fishInTank.map(fish => renderFish(fish, "remove"))}</div>}
        </section>
        {chosen && <button type="button" className="min-h-11 rounded-lg border border-[#e5bd63] bg-[#28513a] text-sm"
          disabled={transfer.isPending || (chosen.action === "add" && full)} onClick={() => move(chosen)}>
          {chosen.action === "add" ? "Move to tank" : "Return to fish bag"}
        </button>}
        <section ref={bag} aria-label="Fish bag" data-testid="home-tank-bag" className="min-h-20 shrink-0 rounded-xl border border-[#a98c4d]/60 bg-[#0b2018] p-2">
          <h3 className="mb-1 flex items-center gap-1 text-sm"><Fish aria-hidden="true" size={15}/> Fish bag</h3>
          {inventory.isPending ? <p role="status" className="text-xs">Opening fish bag…</p> :
            inventory.isError ? <button type="button" onClick={() => void inventory.refetch()} className="text-xs underline">Retry fish bag</button> :
              bagFish.length ? <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">{bagFish.map(fish => renderFish(fish, "add"))}</div> :
                <p className="text-xs">Your fish bag is empty.</p>}
        </section>
        {transfer.isError && <p role="alert" className="text-xs text-red-200">{transfer.error.message}</p>}
        {transfer.isPending && <p role="status" className="text-xs">Moving fish…</p>}
      </section>
      {ghost && <div aria-hidden="true" className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-[#f8dd94] bg-[#173b2c] p-1"
        style={{ left: ghost.x, top: ghost.y }}><FishImage fish={ghost.fish}/></div>}
    </div>
  </ViewportModalPortal>;
}
