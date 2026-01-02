// server/segmentationClient.cjs
//
// Improved local heuristic window mask generator.
// - Tighter vertical window band
// - Hard cut against doors / body panels
// - Keeps windshield + front windows together
//
// STRATEGY
//   1. Define a much higher window band (glass lives high!)
//   2. For each pixel inside band:
//        - low saturation  → likely reflection/glass
//        - dark brightness → interior behind glass
//   3. SECOND FILTER: only keep top 40% of the band
//      (this removes body panels / doors / handles)
//   4. Final mask = white for glass, black for everything else.

const Jimp = require("jimp");
const { PNG } = require("pngjs");

/**
 * Convert RGB → brightness + saturation
 */
function rgbToBrightnessAndSaturation(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  const brightness = max; // simple and effective
  const sat = max > 0 ? delta / max : 0;

  return { brightness, sat };
}

/**
 * getWindowMaskFromSegmentation
 */
async function getWindowMaskFromSegmentation(normalizedBuffer) {
  console.log("[seg] start getWindowMaskFromSegmentation");

  if (!normalizedBuffer || !Buffer.isBuffer(normalizedBuffer)) {
    throw new Error("input must be a Buffer");
  }

  const image = await Jimp.read(normalizedBuffer);
  const { width, height } = image.bitmap;
  const data = image.bitmap.data;

  console.log("[seg] image loaded", { width, height });

  // ---------------------------------------------------------------------------
  // 1) HIGH window band
  //
  // Glass lives ABOVE the beltline → around 0.10–0.48 in normalized vertical space.
  // This is tuned for 3/4 phone shots where body panels dominate the mid-lower half.
  // ---------------------------------------------------------------------------

  const bandTop = Math.round(height * 0.10);
  const bandBottom = Math.round(height * 0.48);
  const bandLeft = Math.round(width * 0.05);
  const bandRight = Math.round(width * 0.95);

  const satThresh = 0.22; // glass is low saturation (reflections/desaturated interior)

  console.log("[seg] window band heuristics", {
    bandTop,
    bandBottom,
    bandLeft,
    bandRight,
    satThresh,
  });

  // Gather brightness of low-saturation pixels within the band
  const lowSatBrightness = [];

  for (let y = bandTop; y < bandBottom; y++) {
    for (let x = bandLeft; x < bandRight; x++) {
      const idx = (width * y + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const { brightness, sat } = rgbToBrightnessAndSaturation(r, g, b);
      if (sat < satThresh) {
        lowSatBrightness.push(brightness);
      }
    }
  }

  if (!lowSatBrightness.length) {
    console.warn("[seg] No low-sat pixels → empty mask.");
    const empty = new PNG({ width, height });
    empty.data.fill(0xff);
    return PNG.sync.write(empty);
  }

  const meanBrightness = 
    lowSatBrightness.reduce((acc, v) => acc + v, 0) / lowSatBrightness.length;

  // DARKER than this = likely interior behind glass
  const glassBrightnessCutoff = meanBrightness * 0.90;

  console.log("[seg] brightness stats", {
    count: lowSatBrightness.length,
    meanBrightness: meanBrightness.toFixed(2),
    glassBrightnessCutoff: glassBrightnessCutoff.toFixed(2),
  });

  // ---------------------------------------------------------------------------
  // 2) Create PNG mask
  // ---------------------------------------------------------------------------

  const maskPng = new PNG({ width, height });
  const out = maskPng.data;

  // Limit mask to only the TOP 40% of the already-high window band.
  const windowHeight = bandBottom - bandTop;
  const bandFineBottom = bandTop + Math.round(windowHeight * 0.40);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const { brightness, sat } = rgbToBrightnessAndSaturation(r, g, b);

      // Must be inside the high, narrow window band
      const inHighBand =
        y >= bandTop &&
        y < bandFineBottom &&
        x >= bandLeft &&
        x < bandRight;

      const looksLikeGlass =
        sat < satThresh &&
        brightness < glassBrightnessCutoff;

      const isGlass = inHighBand && looksLikeGlass;

      if (isGlass) {
        // White pixel = tint this area
        out[idx] = 255;
        out[idx + 1] = 255;
        out[idx + 2] = 255;
        out[idx + 3] = 255;
      } else {
        // Black pixel everywhere else
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 255;
      }
    }
  }

  const outBuf = PNG.sync.write(maskPng);
  console.log("[seg] PNG mask created, bytes:", outBuf.length);
  return outBuf;
}

module.exports = {
  getWindowMaskFromSegmentation,
};

