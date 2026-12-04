import sharp from "sharp";

/** Offline palette swaps of the approved seamless surface. Preserve its
 * caustic pattern and world-space scale without adding runtime effects. */
const source = "client/public/park-water-surface.webp";
const { data, info } = await sharp(source).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const palettes = {
  blue: [[9, 29, 54], [18, 61, 104], [32, 107, 164], [77, 165, 216], [180, 226, 250]],
  emerald: [[9, 34, 25], [18, 67, 46], [38, 113, 77], [76, 166, 117], [167, 231, 185]],
  violet: [[38, 20, 55], [73, 42, 104], [124, 76, 156], [174, 128, 202], [236, 211, 251]],
  haunted: [[21, 22, 45], [39, 41, 76], [65, 68, 125], [113, 119, 187], [190, 197, 239]],
  volcanic: [[40, 9, 17], [92, 20, 24], [157, 43, 26], [222, 91, 33], [255, 196, 95]],
} as const;
for (const [style, colors] of Object.entries(palettes)) {
  const output = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 3) {
    // Green and blue carry the original water's luminous reflections.
    const tone = Math.max(0, Math.min(1, (.7 * data[i + 1] + .3 * data[i + 2] - 35) / 190));
    const position = Math.pow(tone, .85) * (colors.length - 1);
    const segment = Math.min(colors.length - 2, Math.floor(position));
    const blend = position - segment;
    for (let c = 0; c < 3; c++) output[i + c] = Math.round(colors[segment][c] * (1 - blend) + colors[segment + 1][c] * blend);
  }
  await sharp(output, { raw: { width: info.width, height: info.height, channels: 3 } })
    .webp({ quality: 93, effort: 6 }).toFile(`client/public/park-water-${style}.webp`);
}

// Bake the night glow into the same seamless tiles. Preserve hue and the
// caustic detail by rolling bright peaks off instead of hard-clipping RGB.
// No runtime pixel conversion, CSS filter or extra request during daylight.
for (const [style, texture] of Object.entries({ teal: source,
  blue: "client/public/park-water-blue.webp", emerald: "client/public/park-water-emerald.webp",
  violet: "client/public/park-water-violet.webp", haunted: "client/public/park-water-haunted.webp", volcanic: "client/public/park-water-volcanic.webp" })) {
  const { data, info } = await sharp(texture).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    const peak = Math.max(data[i], data[i + 1], data[i + 2]);
    if (!peak) continue;
    const boosted = 255 * (1 - Math.pow(1 - peak / 255, 4.5));
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * boosted / peak);
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
    .webp({ quality: 93, effort: 6 }).toFile(`client/public/park-water-${style}-night.webp`);
}
