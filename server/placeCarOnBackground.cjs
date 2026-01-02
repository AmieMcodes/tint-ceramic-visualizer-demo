
// server/placeCarOnBackground.cjs
// Composites the car cutout PNG onto the chosen shop background.
// Fixes "tiny car" + "wrong positioning" by:
// 1) Cropping to alpha bbox (car only) with padding
// 2) Resizing to target width ratio per background key
// 3) Placing at target X/Y ratios per background key

const sharp = require("sharp");
const path = require("path");

// Placement presets (tuned for "demo-defaults")
// Ratios are relative to background dimensions.
const PRESETS = {
  front: {
    targetWidthRatio: 0.44, // bigger (your front studio framing)
    xCenterRatio: 0.50,
    yBottomRatio: 0.88,
    padRatio: 0.06,
  },
  rear: {
    targetWidthRatio: 0.42,
    xCenterRatio: 0.50,
    yBottomRatio: 0.89,
    padRatio: 0.06,
  },
  "left-facing": {
    targetWidthRatio: 0.46,
    xCenterRatio: 0.50,
    yBottomRatio: 0.90,
    padRatio: 0.06,
  },
  "right-facing": {
    targetWidthRatio: 0.46,
    xCenterRatio: 0.50,
    yBottomRatio: 0.90,
    padRatio: 0.06,
  },
  neutral: {
    // Treat neutral like front for stability
    targetWidthRatio: 0.44,
    xCenterRatio: 0.50,
    yBottomRatio: 0.88,
    padRatio: 0.06,
  },
};

function bgKeyFromPath(bgPath) {
  const base = path.basename(bgPath).toLowerCase();
  if (base.includes("left")) return "left-facing";
  if (base.includes("right")) return "right-facing";
  if (base.includes("front")) return "front";
  if (base.includes("rear")) return "rear";
  return "neutral";
}

async function findAlphaBBox(pngBuffer) {
  const { data, info } = await sharp(pngBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;

  let minX = w,
    minY = h,
    maxX = -1,
    maxY = -1;

  const ALPHA_THRESH = 10;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (w * y + x) * 4;
      const a = data[idx + 3];
      if (a > ALPHA_THRESH) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  // If no alpha found, return null (we'll just use original)
  if (maxX < 0 || maxY < 0) return null;

  return { minX, minY, maxX, maxY, w, h };
}

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

async function cropToCar(pngBuffer, preset) {
  const bbox = await findAlphaBBox(pngBuffer);
  if (!bbox) return pngBuffer;

  const padPx = Math.round(Math.min(bbox.w, bbox.h) * (preset.padRatio || 0.05));

  const left = clamp(bbox.minX - padPx, 0, bbox.w - 1);
  const top = clamp(bbox.minY - padPx, 0, bbox.h - 1);
  const right = clamp(bbox.maxX + padPx, 0, bbox.w - 1);
  const bottom = clamp(bbox.maxY + padPx, 0, bbox.h - 1);

  const width = Math.max(1, right - left + 1);
  const height = Math.max(1, bottom - top + 1);

  return sharp(pngBuffer)
    .extract({ left, top, width, height })
    .png()
    .toBuffer();
}

async function placeCarOnBackground(carCutoutBuffer, bgPath) {
  console.log("[BG DEBUG] Using background path:", bgPath);

  const key = bgKeyFromPath(bgPath);
  const preset = PRESETS[key] || PRESETS.neutral;

  // Load background
  const bg = sharp(bgPath).rotate();
  const bgMeta = await bg.metadata();
  const bgW = bgMeta.width;
  const bgH = bgMeta.height;

  if (!bgW || !bgH) {
    throw new Error("Background metadata missing width/height");
  }

  // Crop cutout down to the actual car alpha bbox
  const croppedCar = await cropToCar(carCutoutBuffer, preset);

  // Resize car to target width ratio of the background
  const targetCarW = Math.round(bgW * preset.targetWidthRatio);

  const carResized = await sharp(croppedCar)
    .resize({ width: targetCarW, withoutEnlargement: false })
    .png()
    .toBuffer();

  const carMeta = await sharp(carResized).metadata();
  const carW = carMeta.width;
  const carH = carMeta.height;

  // Compute placement top-left from center/bottom anchors
  const xCenter = Math.round(bgW * preset.xCenterRatio);
  const yBottom = Math.round(bgH * preset.yBottomRatio);

  const left = clamp(Math.round(xCenter - carW / 2), 0, bgW - carW);
  const top = clamp(Math.round(yBottom - carH), 0, bgH - carH);

  console.log("[placeCarOnBackground] placement", {
    bgKey: key,
    bgW,
    bgH,
    carW,
    carH,
    left,
    top,
    preset,
  });

  // Composite
  const out = await bg
    .composite([{ input: carResized, left, top }])
    .png()
    .toBuffer();

  return out;
}

module.exports = { placeCarOnBackground };

