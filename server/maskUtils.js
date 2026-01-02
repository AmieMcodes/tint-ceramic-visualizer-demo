import Jimp from "jimp";
import { PNG } from "pngjs";

/**
 * LEVEL 4 — Main Car Detection & Mask Cleanup
 *
 * Included in this file:
 *  4.1 — Largest car blob detection
 *  4.2 — Horizontal suppression
 *  4.3 — Vertical suppression
 *  4.4 — Quad-tree micro-noise culling
 *  4.5 — Final mask cleanup (tiny-blob removal)
 *
 * Exports:
 *  export function generateWindowMask(buffer)
 */

export async function generateWindowMask(originalBuffer) {
  console.log("[maskUtils] generateWindowMask start");

  if (!originalBuffer || !Buffer.isBuffer(originalBuffer)) {
    throw new Error("generateWindowMask requires a Buffer");
  }

  // ---------------------------------------------
  // 1) Load & normalize
  // ---------------------------------------------
  const original = await Jimp.read(originalBuffer);
  const ow = original.bitmap.width;
  const oh = original.bitmap.height;

  console.log("[maskUtils] original size:", { width: ow, height: oh });

  const targetWidth = 1024;
  const scale = targetWidth / ow;
  const nh = Math.round(oh * scale);

  const normalized = original.clone().resize(targetWidth, nh, Jimp.RESIZE_BILINEAR);

  const w = normalized.bitmap.width;
  const h = normalized.bitmap.height;

  console.log("[maskUtils] normalized size:", {
    width: w,
    height: h,
    bytes: normalized.bitmap.data.length,
  });

  const normalizedBuffer = await normalized.getBufferAsync(Jimp.MIME_PNG);
  console.log("[maskUtils] normalized image ready, bytes:", normalizedBuffer.length);

  // ---------------------------------------------
  // 2) Window-band heuristics
  // ---------------------------------------------
  const bandTop = Math.round(h * 0.10);
  const bandBottom = Math.round(h * 0.48);
  const bandLeft = Math.round(w * 0.05);
  const bandRight = Math.round(w * 0.95);
  const satThresh = 0.22;

  let brightnessSum = 0;
  let brightnessCount = 0;

  for (let y = bandTop; y < bandBottom; y++) {
    for (let x = bandLeft; x < bandRight; x++) {
      const c = normalized.getPixelColor(x, y);
      const { r, g, b } = Jimp.intToRGBA(c);
      const br = (r + g + b) / 3;
      brightnessSum += br;
      brightnessCount++;
    }
  }

  const meanBrightness = brightnessSum / brightnessCount;
  const glassBrightnessCutoff = meanBrightness * 0.9;

  // ---------------------------------------------
  // 3) Initial RAW mask
  // ---------------------------------------------
  const mask = new PNG({ width: w, height: h });

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (w * y + x) << 2;
      const color = normalized.getPixelColor(x, y);
      const { r, g, b } = Jimp.intToRGBA(color);

      const br = (r + g + b) / 3;
      const sat = computeSaturation(r, g, b);

      const isGlass =
        y >= bandTop &&
        y <= bandBottom &&
        br >= glassBrightnessCutoff &&
        sat < satThresh;

      const alpha = isGlass ? 255 : 0;

      mask.data[idx] = 255;
      mask.data[idx + 1] = 255;
      mask.data[idx + 2] = 255;
      mask.data[idx + 3] = alpha;
    }
  }

  console.log("[seg] Initial mask complete");

  // ---------------------------------------------
  // 4.1 — Detect largest blob (main car)
  // ---------------------------------------------
  const blobs = detectBlobs(mask);
  const largestBlob =
    blobs.length > 0 ? blobs.reduce((a, b) => (b.area > a.area ? b : a)) : null;

  let carBox = null;
  if (largestBlob) {
    carBox = {
      left: largestBlob.minX,
      right: largestBlob.maxX,
      top: largestBlob.minY,
      bottom: largestBlob.maxY,
      area: largestBlob.area,
    };
    console.log("[seg] Largest car blob:", carBox);
  } else {
    console.log("[seg] No blobs found");
  }

  // ---------------------------------------------
  // 4.2 — Horizontal suppression
  // ---------------------------------------------
  if (carBox) {
    const carWidth = carBox.right - carBox.left;
    const marginX = Math.round(carWidth * 0.20);

    const safeLeft = Math.max(0, carBox.left - marginX);
    const safeRight = Math.min(w - 1, carBox.right + marginX);

    console.log("[seg] Horizontal suppression:", { safeLeft, safeRight });

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (x < safeLeft || x > safeRight) {
          setAlpha(mask, x, y, 0);
        }
      }
    }
  }

  // ---------------------------------------------
  // 4.3 — Vertical suppression
  // ---------------------------------------------
  if (carBox) {
    const carHeight = carBox.bottom - carBox.top;

    const safeTop = carBox.top + Math.round(carHeight * 0.10);
    const safeBottom = carBox.bottom - Math.round(carHeight * 0.10);

    console.log("[seg] Vertical suppression:", { safeTop, safeBottom });

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (y < safeTop || y > safeBottom) {
          setAlpha(mask, x, y, 0);
        }
      }
    }
  }

  // ---------------------------------------------
  // 4.4 — Quad-tree micro-noise elimination
  // ---------------------------------------------
  quadTreeCulling(mask, 8);

  // ---------------------------------------------
  // 4.5 — Final de-speckle (remove tiny blobs)
  // ---------------------------------------------
  finalDeSpeckle(mask, 200);

  // ---------------------------------------------
  // Encode final mask
  // ---------------------------------------------
  const finalMaskBuffer = PNG.sync.write(mask);
  console.log("[maskUtils] Mask cleaned and ready:", finalMaskBuffer.length);

  return {
    success: true,
    error: null,
    hasNormal: true,
    hasMask: true,
    normalizedBuffer,
    windowMaskBuffer: finalMaskBuffer,
    detectorSummary: {
      carBox,
      blobCount: blobs.length,
    },
  };
}

///////////////////////////////////////////////////////
// Helpers
///////////////////////////////////////////////////////

function computeSaturation(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

function getAlpha(maskPng, x, y) {
  return maskPng.data[(maskPng.width * y + x) * 4 + 3];
}

function setAlpha(maskPng, x, y, value) {
  maskPng.data[(maskPng.width * y + x) * 4 + 3] = value;
}

///////////////////////////////////////////////////////
// 4.4 — Quad-tree culling
///////////////////////////////////////////////////////
function quadTreeCulling(maskPng, tileSize) {
  const { width, height } = maskPng;

  for (let ty = 0; ty < height; ty += tileSize) {
    for (let tx = 0; tx < width; tx += tileSize) {
      let nonZero = 0;

      for (let y = ty; y < ty + tileSize && y < height; y++) {
        for (let x = tx; x < tx + tileSize && x < width; x++) {
          if (getAlpha(maskPng, x, y) > 0) nonZero++;
        }
      }

      // If fewer than 8 pixels in tile, wipe it
      if (nonZero < 8) {
        for (let y = ty; y < ty + tileSize && y < height; y++) {
          for (let x = tx; x < tx + tileSize && x < width; x++) {
            setAlpha(maskPng, x, y, 0);
          }
        }
      }
    }
  }
}

///////////////////////////////////////////////////////
// 4.5 — Remove blobs smaller than minArea
///////////////////////////////////////////////////////
function finalDeSpeckle(maskPng, minArea) {
  const blobs = detectBlobs(maskPng);

  for (const blob of blobs) {
    if (blob.area < minArea) {
      for (let y = blob.minY; y <= blob.maxY; y++) {
        for (let x = blob.minX; x <= blob.maxX; x++) {
          setAlpha(maskPng, x, y, 0);
        }
      }
    }
  }
}

///////////////////////////////////////////////////////
// BFS Blob Detection
///////////////////////////////////////////////////////
function detectBlobs(maskPng) {
  const { width, height, data } = maskPng;
  const visited = new Uint8Array(width * height);
  const blobs = [];

  const alphaAt = (x, y) => data[(width * y + x) * 4 + 3];
  const idx = (x, y) => y * width + x;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = idx(x, y);

      if (visited[index]) continue;
      if (alphaAt(x, y) === 0) continue;

      let queue = [[x, y]];
      visited[index] = 1;

      let minX = x,
        maxX = x,
        minY = y,
        maxY = y;
      let area = 0;

      while (queue.length > 0) {
        const [cx, cy] = queue.pop();
        area++;

        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];

        for (const [nx, ny] of neighbors) {
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;

          const nindex = idx(nx, ny);
          if (visited[nindex]) continue;
          if (alphaAt(nx, ny) === 0) continue;

          visited[nindex] = 1;
          queue.push([nx, ny]);
        }
      }

      blobs.push({ minX, maxX, minY, maxY, area });
    }
  }

  return blobs;
}

