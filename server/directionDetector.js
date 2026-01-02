// server/directionDetector.js
// Determine car orientation using the SAM2 car mask (PNG with alpha).
// Returns: "left-facing" | "right-facing" | "front" | "rear" | "neutral"
//
// For demo-safety: we avoid returning "neutral" unless mask is unusable.
// If we can’t confidently choose left/right, we default to "front" (best studio default).

import { PNG } from "pngjs";

export async function detectCarDirection(carMaskPngBuffer) {
  try {
    if (!carMaskPngBuffer || !Buffer.isBuffer(carMaskPngBuffer)) return "front";

    const png = PNG.sync.read(carMaskPngBuffer);
    const { width: w, height: h, data } = png;

    if (!w || !h || !data || data.length < w * h * 4) return "front";

    // Compute alpha mass distribution
    let totalA = 0;
    let leftA = 0;
    let rightA = 0;

    // Also compute bbox to sanity-check we have a real mask
    let minX = w,
      minY = h,
      maxX = -1,
      maxY = -1;

    const ALPHA_THRESH = 20;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (w * y + x) << 2;
        const a = data[idx + 3];

        if (a >= ALPHA_THRESH) {
          totalA += a;

          if (x < w / 2) leftA += a;
          else rightA += a;

          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    // If mask is basically empty, return front (safe studio default)
    if (totalA < 5000 || maxX < 0 || maxY < 0) return "front";

    // Left vs right confidence
    const diff = Math.abs(leftA - rightA) / Math.max(totalA, 1);

    // If strong left/right signal, pick it
    if (diff >= 0.08) {
      return leftA > rightA ? "left-facing" : "right-facing";
    }

    // Otherwise default to front (not neutral)
    return "front";
  } catch (e) {
    return "front";
  }
}

