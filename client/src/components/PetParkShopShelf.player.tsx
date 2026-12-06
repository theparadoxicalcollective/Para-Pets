import WorldInteriorSparkle from "@/components/world/WorldInteriorSparkle";
import { sceneShopItemArt as itemArt, sceneShopArtworkMotion } from "@shared/sceneShopCatalog";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { PARA_PETS_COIN_IMAGE } from "@/lib/coinAssets";
import { baseGardenToolKind } from "@shared/garden";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import ShopMerchandiseArtwork from "@/components/ShopMerchandiseArtwork";
import { ShopPriceTag, priceTagAnchorStyle, type ParkShopItemPreview } from "@/components/PetParkShopShelf.artwork";
import { withParkShopDefaults, parkShopMerchandiseDepth, type ParkShopPlacement } from "@shared/petParkShopPlacements";

export type PlayerParkShopProps = {
  buildingId: string; itemIds: readonly string[]; placements: readonly ParkShopPlacement[];
  imageWidth: number; imageHeight: number;
  worldShop?: { worldId: string; name: string };
};

/** Read-only display and authenticated checkout. No editing hooks or API
 * routes are loaded by published world interiors. */
export default function PlayerPetParkShopShelf({
  buildingId, itemIds, placements, imageWidth, imageHeight, worldShop,
}: PlayerParkShopProps) {
  const qc = useQueryClient();
  const layout = useMemo(() => withParkShopDefaults(itemIds, placements), [itemIds, placements]);
  const [selectedBuy, setSelectedBuy] = useState<ParkShopItemPreview | null>(null);
  const [purchaseQuantity, setPurchaseQuantity] = useState(1);
  const [purchaseConfirmation, setPurchaseConfirmation] = useState<string | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const purchasing = useRef(false);
  const stockUrl = worldShop
    ? "/api/worlds/" + encodeURIComponent(worldShop.worldId) + "/buildings/" + encodeURIComponent(buildingId) + "/shop-items"
    : "/api/pet-park/buildings/" + encodeURIComponent(buildingId) + "/shop-items";
  const { data: selected = [], isLoading: loading, isError: stockError } = useQuery<ParkShopItemPreview[]>({
    queryKey: worldShop ? [stockUrl] : ["/api/pet-park/buildings", buildingId, "shop-items"],
    queryFn: async () => {
      const result = await apiRequest("GET", stockUrl);
      return result.json();
    },
    staleTime: 30_000,
  });
  const { data: ownedInventory = [], isLoading: inventoryLoading } = useQuery<Array<{ type?: string | null; specialType?: string | null; quantity?: number | null }>>({
    queryKey: ["/api/inventory"], enabled: !!selectedBuy,
  });
  const selectedBaseKind = selectedBuy ? baseGardenToolKind(selectedBuy) : null;
  const selectedToolOwned = !!selectedBaseKind && ownedInventory.some(row =>
    (row.quantity ?? 1) > 0 && baseGardenToolKind(row) === selectedBaseKind);
  // Match the existing server purchase policy: pets and one-per-kind garden
  // tools remain single purchases; other shop merchandise may be bought 1–20.
  const maxPurchaseQuantity = selectedBuy?.type === "clothing" || selectedBuy?.type === "home_bundle" ? 1 : selectedBuy?.type === "pet" || selectedBaseKind ? 1 : 20;
  const totalPurchasePrice = (selectedBuy?.price ?? 0) * purchaseQuantity;
  const { data: viewer } = useQuery<{ coins?: number }>({
    queryKey: ["/api/auth/me"],
  });
  const insufficientCoins = viewer?.coins !== undefined && viewer.coins < totalPurchasePrice;
  useEffect(() => {
    if (!purchaseConfirmation) return;
    const timeout = window.setTimeout(() => setPurchaseConfirmation(null), 2800);
    return () => window.clearTimeout(timeout);
  }, [purchaseConfirmation]);
  const buy = useMutation({
    mutationFn: async ({ item, quantity }: { item: ParkShopItemPreview; quantity: number }) => {
      const response = await apiRequest("POST",
        (worldShop ? "/api/shop/world-scene/buy/" : "/api/shop/pet-park/buy/") + encodeURIComponent(item.id),
        worldShop ? { buildingId, quantity, worldId: worldShop.worldId } : { buildingId, quantity });
      return response.json();
    },
    onSuccess: (result, { item, quantity }) => {
      if (result.user) qc.setQueryData(["/api/auth/me"], result.user);
      qc.invalidateQueries({ queryKey: ["/api/auth/me"] });
      qc.invalidateQueries({ queryKey: ["/api/inventory"] });
      qc.invalidateQueries({ queryKey: ["/api/pet-park/garden"] });
      qc.invalidateQueries({ queryKey: ["/api/pet-park/scene"] });
      if (worldShop) qc.invalidateQueries({ queryKey: ["/api/worlds/" + encodeURIComponent(worldShop.worldId) + "/garden"] });
      // Do not cover the shop with the global, centered success toast.
      // A small scene-local acknowledgement is enough for routine purchases.
      const home = item.type === "home_bundle" || item.type === "home_decor";
      if (home) {
        qc.invalidateQueries({queryKey:["/api/pet-house/decor/inventory"]});
        qc.invalidateQueries({predicate:q=>q.queryKey[0]==="/api/users"&&q.queryKey[2]==="house-bundles"});
      }
      const fish = item.type === "fish" || item.fishingType === "fish";
      if(fish)qc.invalidateQueries({queryKey:["/api/fishing/inventory"]});
      const destination = home ? "Home inventory" : fish ? "Fish inventory" : "Bag";
      setPurchaseConfirmation((quantity === 1 ? item.name : quantity + " × " + item.name) + " added to your " + destination);
      setSelectedBuy(null);
      setPurchaseQuantity(1);
      setBuyError(null);
    },
    onError: (error: Error) => setBuyError(error.message),
    onSettled: () => { purchasing.current = false; },
  });
  useEffect(() => {
    if (!selectedBuy) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !purchasing.current && !buy.isPending) setSelectedBuy(null);
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [selectedBuy, buy.isPending]);
  const byId = new Map(selected.map(item => [item.id, item]));
  return <>
    <div data-testid="pet-park-shop-merchandise" className="pointer-events-none absolute inset-0" style={{ zIndex: 16 }}>
      {layout.map(placement => {
        const item = byId.get(placement.itemId);
        if (!item) return null;
        const dimension = imageHeight * placement.size / 100;
         return <button key={item.id} type="button" data-testid={`pet-park-shop-item-${item.id}`}
          aria-label={"Buy " + item.name}
          disabled={buy.isPending}
          onClick={event => {
            event.stopPropagation();
            setSelectedBuy(item); setPurchaseQuantity(1); setPurchaseConfirmation(null); setBuyError(null);
          }}
          className="pointer-events-auto absolute flex touch-none flex-col items-center justify-center rounded-lg outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200"
          style={{ left: placement.xPct * imageWidth, top: placement.yPct * imageHeight,
            width: dimension, height: dimension, transform: "translate(-50%,-50%)",
            zIndex: parkShopMerchandiseDepth(placement),
            filter: "drop-shadow(0 3px 4px rgba(0,0,0,.42))" }}>
          <ShopMerchandiseArtwork item={item} testId="pet-park-shop-artwork" placement={placement}
            priceTag={<span data-testid="pet-park-shop-price-on-art"
              className="pointer-events-none absolute z-[1]"
              style={priceTagAnchorStyle(placement)}>
              <ShopPriceTag itemBoxSize={dimension} placement={placement} />
            </span>} />
          {worldShop && sceneShopArtworkMotion(item)!=="egg" && <WorldInteriorSparkle id={item.id} small edge/>}
          {/* No floating item names or numeric prices. The coin-only wooden tag
              marks a purchasable item; names and prices appear at checkout. */}
        </button>;
      })}
      {loading && <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 rounded bg-[#10291d]/90 p-2 text-xs text-amber-100">Loading merchandise…</span>}
      {stockError && <span role="alert" className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 rounded bg-[#10291d]/90 p-2 text-xs text-amber-100">Could not load merchandise. Reopen the shop to try again.</span>}
    </div>
    {purchaseConfirmation && <ViewportModalPortal blocking={false}>
      <div data-testid="pet-park-shop-purchase-confirmation" role="status" aria-live="polite"
        className="pointer-events-none absolute inset-x-4 z-[65] flex justify-center"
        style={{ bottom: "max(80px, calc(env(safe-area-inset-bottom, 0px) + 64px))" }}>
        <span className="game-message-box game-message-box--compact max-w-[340px] px-3 py-2 text-center text-xs font-semibold">
          {purchaseConfirmation}
        </span>
      </div>
    </ViewportModalPortal>}
    {selectedBuy && <ViewportModalPortal>
      <div data-testid="pet-park-shop-purchase-dialog" className="pointer-events-auto absolute inset-0 z-[80] flex items-center justify-center px-4">
        <button className="absolute inset-0 bg-black/60" aria-label="Close purchase details"
          onClick={() => { if (!purchasing.current && !buy.isPending) { setSelectedBuy(null); setBuyError(null); } }} />
        <section role="dialog" aria-modal="true" aria-label={"Buy " + selectedBuy.name}
          className="relative max-h-[min(88dvh,660px)] w-full max-w-[286px] overflow-y-auto overscroll-contain game-message-box p-3 text-center"
          onPointerDown={event => event.stopPropagation()}>
          <p className="text-[10px] uppercase tracking-widest game-message-title">{worldShop?.name ?? "Pet Park Shop"}</p>
          {itemArt(selectedBuy) && <img src={itemArt(selectedBuy) ?? ""} alt=""
            className="mx-auto mt-2 h-[86px] w-[86px] object-contain drop-shadow-lg" />}
          <h2 className="mt-1 text-base font-semibold">{selectedBuy.name}</h2>
          {selectedBuy.description && <p className="mt-1 max-h-20 overflow-y-auto text-[11px] opacity-85">{selectedBuy.description}</p>}
          {maxPurchaseQuantity > 1 ? <div data-testid="pet-park-shop-quantity"
            className="mt-3 flex items-center justify-center gap-3" aria-label="Purchase quantity">
            <button type="button" data-testid="pet-park-shop-quantity-minus"
              aria-label="Decrease quantity" disabled={buy.isPending || purchaseQuantity <= 1}
              onClick={() => { setPurchaseQuantity(q => Math.max(1, q - 1)); setBuyError(null); }}
              className="flex min-h-10 min-w-11 items-center justify-center game-message-choice text-xl font-semibold">−</button>
            <output data-testid="pet-park-shop-quantity-value" aria-live="off"
              className="min-w-10 text-center text-lg font-semibold tabular-nums">{purchaseQuantity}</output>
            <button type="button" data-testid="pet-park-shop-quantity-plus"
              aria-label="Increase quantity" disabled={buy.isPending || purchaseQuantity >= maxPurchaseQuantity}
              onClick={() => { setPurchaseQuantity(q => Math.min(maxPurchaseQuantity, q + 1)); setBuyError(null); }}
              className="flex min-h-10 min-w-11 items-center justify-center game-message-choice text-xl font-semibold">+</button>
          </div> : <p className="mt-2 text-[10px] opacity-80">
            {selectedBaseKind ? "One per player" : selectedBuy.type === "clothing" ? "Clothing is purchased individually" : selectedBuy.type === "home_bundle" ? "Home bundles are purchased individually" : "Pets are purchased individually"}
          </p>}
          <p className="mt-2 text-[10px] opacity-80">
            {selectedBuy.price.toLocaleString()} coins each
          </p>
          <div className="my-3 flex items-center justify-center gap-2 game-message-card py-2">
            <img src={PARA_PETS_COIN_IMAGE} alt="" className="h-6 w-6 object-contain" />
            <strong data-testid="pet-park-shop-total-price" className="text-base tabular-nums">{totalPurchasePrice.toLocaleString()}</strong>
            <span className="text-[10px] opacity-80">coins total</span>
          </div>
          {viewer?.coins !== undefined && <p className="text-[10px] opacity-80">
            Your balance: {viewer.coins.toLocaleString()} coins</p>}
          {selectedToolOwned && <p data-testid="pet-park-garden-tool-owned" className="mt-2 text-xs font-semibold game-message-title">Already owned · One per player</p>}
          {buyError && <p role="alert" className="mt-2 game-message-card game-message-note p-2 text-[11px]">{buyError}</p>}
          <button type="button" data-testid="pet-park-confirm-purchase"
            disabled={buy.isPending || selectedToolOwned || (!!selectedBaseKind && inventoryLoading) || insufficientCoins}
            onClick={() => {
              // A ref guard closes the double-tap window before the pending
              // state triggers a rerender; duplicate taps must not place
              // two paid orders.
              if (purchasing.current || buy.isPending || selectedToolOwned || (!!selectedBaseKind && inventoryLoading) || insufficientCoins) return;
              purchasing.current = true;
              buy.mutate({ item: selectedBuy, quantity: purchaseQuantity });
            }}
            className="mt-3 min-h-11 w-full game-message-choice game-message-choice--primary text-sm font-semibold">
            {buy.isPending ? "Purchasing…" : selectedToolOwned ? "Owned" : selectedBaseKind && inventoryLoading ? "Checking tools…" : insufficientCoins ? "Not enough coins" : `Purchase · ${purchaseQuantity} ${purchaseQuantity === 1 ? "item" : "items"}`}
          </button>
          <p className="mt-2 text-[10px] opacity-80">Tap outside to close</p>
        </section>
      </div>
    </ViewportModalPortal>}
  </>;
}
