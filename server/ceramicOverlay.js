import Jimp from "jimp";
const { intToRGBA } = Jimp;

/**
 * LEVEL 3 — Ceramic Coating Gloss Effect
 *
 * Includes:
 *  - OPX → OP9 strength mapping
 *  - Bronze/Silver/Gold/Platinum mapping
 *  - Global gloss across the entire image
 *  - Highlight bloom + clarity enhancement
 *  - ESM exports
 */

/**
 * Step 3.3 — Map ceramic package to gloss strength (0–0.45)
 */
function mapCeramicToStrength(ceramicPackage) {
  if (!ceramicPackage) return 0;

  const raw = String(ceramicPackage).trim().toLowerCase();
  if (raw === "none") return 0;

  // Client-facing labels → OP-style equivalents
  switch (raw) {
    case "bronze":     // OPX ~ 1-year entry protection
      return 0.05;
    case "silver":     // OP3
      return 0.15;
    case "gold":       // OP5
      return 0.25;
    case "platinum":   // OP9
      return 0.45;
  }

  // OP-grade labels
  switch (raw) {
    case "opx":
      return 0.05;
    case "op3":
      return 0.15;
    case "op5":
      return 0.25;
    case "op7":
      return 0.35;
    case "op9":
      return 0.45;
  }

  // Default: subtle gloss
  return 0.1;
}

/**
 * Core gloss algorithm — highlight bloom + micro-contrast
 */
function applyGlossToPixel(r, g, b, glossStrength) {
  if (glossStrength <= 0) {
    return { r, g, b };
  }

  // Normalize channels
  let rr = r / 255;
  let gg = g / 255;
  let bb = b / 255;

  // Brightest channel ~ perceived brightness
  const brightness = Math.max(rr, gg, bb);
  const highlightWeight = brightness * brightness; // stronger bloom for bright areas

  // 1) Clarity / micro-contrast
  const mid = 0.5;
  const clarityAmount = glossStrength * 0.35;

  rr = rr + clarityAmount * (rr - mid);
  gg = gg + clarityAmount * (gg - mid);
  bb = bb + clarityAmount * (bb - mid);

  // 2) Highlight bloom
  const bloomAmount = glossStrength * 0.65 * highlightWeight;

  rr = rr + bloomAmount * (1 - rr);
  gg = gg + bloomAmount * (1 - gg);
  bb = bb + bloomAmount * (1 - bb);

  // Clamp
  rr = Math.max(0, Math.min(1, rr));
  gg = Math.max(0, Math.min(1, gg));
  bb = Math.max(0, Math.min(1, bb));

  return {
    r: Math.round(rr * 255),
    g: Math.round(gg * 255),
    b: Math.round(bb * 255),
  };
}

/**
 * Step 3.2/3.4 — Apply ceramic coating globally to the tinted image
 */
export async function applyCeramicOverlay(tintedBuffer, ceramicPackage = null) {
  if (!tintedBuffer || !Buffer.isBuffer(tintedBuffer)) {
    return {
      success: false,
      error: "[ceramicOverlay] tintedBuffer must be a Buffer",
      coatedBuffer: null,
    };
  }

  const strength = mapCeramicToStrength(ceramicPackage);
  console.log("[ceramicOverlay] package:", ceramicPackage, "strength:", strength);

  // If no ceramic selected — passthrough
  if (strength <= 0.001) {
    const passthrough = await Jimp.read(tintedBuffer);
    const out = await passthrough.getBufferAsync(Jimp.MIME_PNG);
    return { success: true, error: null, coatedBuffer: out };
  }

  // Load tinted image
  const image = await Jimp.read(tintedBuffer);
  const { width, height } = image.bitmap;

  // Apply gloss globally
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = image.getPixelColor(x, y);
      const { r, g, b, a } = intToRGBA(color);

      const { r: nr, g: ng, b: nb } = applyGlossToPixel(r, g, b, strength);

      const newColor = Jimp.rgbaToInt(nr, ng, nb, a);
      image.setPixelColor(newColor, x, y);
    }
  }

  const coatedBuffer = await image.getBufferAsync(Jimp.MIME_PNG);

  return {
    success: true,
    error: null,
    coatedBuffer,
  };
}

export { mapCeramicToStrength };

