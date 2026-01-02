import Jimp from "jimp";
const { intToRGBA } = Jimp;

/**
 * Map tint level to tint strength
 * (Realistic automotive curve)
 */
function mapTintLevelToStrength(level) {
  const n = Number(level);
  if (Number.isNaN(n)) return 0.38;

  switch (n) {
    case 5:
      return 0.18;
    case 15:
      return 0.32;
    case 20:
      return 0.42;
    case 35:
      return 0.60;
    case 50:
      return 0.80;
    default:
      const minS = 0.15;
      const maxS = 0.8;
      const t = Math.max(0, Math.min(1, n / 100));
      return minS + (maxS - minS) * t;
  }
}

/**
 * Extract tint level from tintConfig
 */
function getTintLevelFromConfig(tintConfig) {
  if (tintConfig == null) return 20;

  if (typeof tintConfig === "number") return tintConfig;

  if (typeof tintConfig === "object") {
    if (typeof tintConfig.tintPercentage === "number")
      return tintConfig.tintPercentage;
    if (typeof tintConfig.level === "number") return tintConfig.level;
    if (typeof tintConfig.overall === "number") return tintConfig.overall;
  }

  return 20;
}

/**
 * Smooth mask factor (Step 2.5)
 * Kills speckle, softens transitions
 */
function smoothMaskFactor(raw) {
  let m = Math.max(0, Math.min(1, raw));

  if (m < 0.05) return 0;
  if (m > 0.95) return 1;

  // normalize 0.05–0.95 → 0–1
  const t = (m - 0.05) / 0.9;

  // smoothstep
  return t * t * (3 - 2 * t);
}

/**
 * Tint overlay
 */
export async function applyTintOverlay(
  normalizedBuffer,
  windowMaskBuffer,
  tintConfig,
  ceramicPackage = null
) {
  if (!normalizedBuffer || !Buffer.isBuffer(normalizedBuffer)) {
    return {
      success: false,
      error: "[tintOverlay] normalizedBuffer must be Buffer",
      tintedBuffer: null,
    };
  }

  if (!windowMaskBuffer || !Buffer.isBuffer(windowMaskBuffer)) {
    return {
      success: false,
      error: "[tintOverlay] windowMaskBuffer must be Buffer",
      tintedBuffer: null,
    };
  }

  const baseImage = await Jimp.read(normalizedBuffer);
  const maskImage = await Jimp.read(windowMaskBuffer);

  const width = baseImage.bitmap.width;
  const height = baseImage.bitmap.height;

  if (
    maskImage.bitmap.width !== width ||
    maskImage.bitmap.height !== height
  ) {
    maskImage.resize(width, height, Jimp.RESIZE_BILINEAR);
  }

  const level = getTintLevelFromConfig(tintConfig);
  const baseTintStrength = mapTintLevelToStrength(level);

  // Vertical gradient (2.2)
  const topFactor = 1.0;
  const bottomFactor = 0.8;
  const heightMinusOne = Math.max(1, height - 1);

  // Neutral / soft blue tone (2.3)
  const biasR = 120;
  const biasG = 140;
  const biasB = 170;

  console.log("[tintOverlay] level:", level, "tintStrength:", baseTintStrength);

  for (let y = 0; y < height; y++) {
    const t = y / heightMinusOne;
    const verticalFactor =
      topFactor + (bottomFactor - topFactor) * t;

    for (let x = 0; x < width; x++) {
      const maskColor = maskImage.getPixelColor(x, y);
      const { a: maskAlpha } = intToRGBA(maskColor);

      const rawMaskFactor = maskAlpha / 255;
      const maskFactor = smoothMaskFactor(rawMaskFactor);

      if (maskFactor <= 0) continue;

      const pixel = baseImage.getPixelColor(x, y);
      const { r, g, b, a } = intToRGBA(pixel);

      const effectiveStrength =
        baseTintStrength * maskFactor * verticalFactor;

      const s = Math.max(0, Math.min(1, effectiveStrength));

      // Neutral darkening
      const dr = Math.round(r * (1 - s));
      const dg = Math.round(g * (1 - s));
      const db = Math.round(b * (1 - s));

      const biasFactor = s * 0.35;

      const nr = Math.round(dr * (1 - biasFactor) + biasR * biasFactor);
      const ng = Math.round(dg * (1 - biasFactor) + biasG * biasFactor);
      const nb = Math.round(db * (1 - biasFactor) + biasB * biasFactor);

      const newColor = Jimp.rgbaToInt(
        Math.max(0, Math.min(255, nr)),
        Math.max(0, Math.min(255, ng)),
        Math.max(0, Math.min(255, nb)),
        a
      );

      baseImage.setPixelColor(newColor, x, y);
    }
  }

  const tintedBuffer = await baseImage.getBufferAsync(Jimp.MIME_PNG);

  return {
    success: true,
    error: null,
    tintedBuffer,
  };
}

