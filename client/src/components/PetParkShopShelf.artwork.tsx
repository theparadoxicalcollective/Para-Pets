import type { SceneShopStockArtwork } from "@shared/sceneShopCatalog";
import { PARA_PETS_COIN_IMAGE } from "@/lib/coinAssets";
import PARK_SHOP_PRICE_TAG_IMAGE from "@assets/price_tag.png?url";
import { parkShopPriceTagPoint, parkShopPriceTagSize, type ParkShopPlacement } from "@shared/petParkShopPlacements";

export type ParkShopItemPreview = SceneShopStockArtwork & {
  price: number;
  fishingType?: string | null;
  description?: string | null; specialType?: string | null; placement?: ParkShopPlacement | null;
};

/** Existing wooden tag artwork, sized relative to the merchandise so small
 * items are not hidden behind a fixed-width price badge. The coin indicates
 * shop availability; the actual price is revealed in the purchase dialog. */
export function ShopPriceTag({ itemBoxSize, placement }: { itemBoxSize: number; placement: ParkShopPlacement }) {
  const tagSize = parkShopPriceTagSize(itemBoxSize, placement.priceTagScale);
  return <span data-testid="pet-park-shop-price-tag" aria-hidden="true"
    className="pointer-events-none relative inline-block shrink-0"
    style={{ width: tagSize, height: tagSize, transform: `rotate(${placement.priceTagRotation ?? 0}deg)` }}>
    <img src={PARK_SHOP_PRICE_TAG_IMAGE} alt="" data-testid="pet-park-shop-tag-art"
      className="absolute inset-0 h-full w-full object-contain" draggable={false} />
    <img src={PARA_PETS_COIN_IMAGE} alt="" data-testid="pet-park-shop-tag-coin"
      className="absolute object-contain drop-shadow-sm" draggable={false}
      style={{ width: "27%", height: "27%", left: "50%", top: "61%", transform: "translate(-50%, -50%)" }} />
  </span>;
}

/** The editor preview and the merchandise use the same saved image-local
 * anchor, without either view introducing a different offset or transform. */
export function priceTagAnchorStyle(placement: ParkShopPlacement) {
  const { xPct, yPct } = parkShopPriceTagPoint(placement);
  return { left: `${xPct * 100}%`, top: `${yPct * 100}%`,
    transform: "translate(-50%, -50%)" };
}
