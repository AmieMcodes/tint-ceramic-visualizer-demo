import Jimp from "jimp";

/**
 * Composite the tinted + ceramic image (with car mask)
 * over the chosen background.
 */
export async function replaceBackground(
  tintedBuffer,
  backgroundBuffer,
  carMaskBuffer
) {
  try {
    const carImg = await Jimp.read(tintedBuffer);
    const bgImg = await Jimp.read(backgroundBuffer);
    const mask = await Jimp.read(carMaskBuffer);

    const w = carImg.bitmap.width;
    const h = carImg.bitmap.height;

    // Resize background to match car image
    bgImg.resize(w, h, Jimp.RESIZE_BILINEAR);

    // New blank image for final composite
    const final = new Jimp(w, h);

    // Paste background first
    final.blit(bgImg, 0, 0);

    // Paste car with mask
    final.composite(carImg, 0, 0, {
      mode: Jimp.BLEND_SOURCE_OVER,
      opacitySource: 1.0,
      opacityDest: 1.0,
      mask: mask,
    });

    // Add subtle shadow under car
    await addCarShadow(final, carMaskBuffer);

    const out = await final.getBufferAsync(Jimp.MIME_PNG);
    return { success: true, resultBuffer: out };
  } catch (err) {
    console.error("[bgReplace] error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Simulated shadow under the car:
 * - Gaussian blur of the car mask
 * - Multiplicative darkening beneath the car
 */
async function addCarShadow(finalImg, carMaskBuffer) {
  const mask = await Jimp.read(carMaskBuffer);
  mask.blur(25);

  const w = mask.bitmap.width;
  const h = mask.bitmap.height;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const alpha = Jimp.intToRGBA(mask.getPixelColor(x, y)).a / 255;
      if (alpha < 0.05) continue;

      const pixel = finalImg.getPixelColor(x, y);
      const { r, g, b, a } = Jimp.intToRGBA(pixel);

      const darken = 1 - alpha * 0.25;

      const nr = Math.round(r * darken);
      const ng = Math.round(g * darken);
      const nb = Math.round(b * darken);

      finalImg.setPixelColor(Jimp.rgbaToInt(nr, ng, nb, a), x, y);
    }
  }
}

