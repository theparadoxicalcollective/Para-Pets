/** Catalog rarity is an integer 1–5. Invalid/unknown values are unranked.
 * Fine grains are limited to ten even for the rarest egg. */
export function eggRarityPresentation(rarity: number | null | undefined) {
  const stars = typeof rarity === "number" && Number.isInteger(rarity) && rarity >= 1 && rarity <= 5 ? rarity : 0;
  return {stars, grains:[0,0,2,4,7,10][stars]};
}
