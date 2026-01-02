// server/carSegmentation.js
//
// Calls SAM2 on Replicate to get a full-car mask,
// then converts that mask into a clean PNG alpha mask for compositing.
//
// IMPORTANT (Reality check):
// SAM2 masks are NOT consistent.
// - Some masks come back as white/black in RGB with alpha=255 everywhere (alpha useless).
// - Other masks come back with RGB=255 everywhere and the REAL mask lives in the alpha channel.
// - Some come as traditional white-on-black with meaningful RGB.
//
// So: we auto-detect which channel is meaningful per-mask:
//   1) If alpha has variance (i.e., not "all 255"), use ALPHA.
//   2) Else fallback to RGB brightness.
//
// Step 4.3 focus:
// - Fail fast on junk masks (near full-frame, thin floor slabs, tiny parts).
// - Prefer masks that look like a car: decent size, centered-ish, not hugging edges.
// - Keep stability: never block previews; fallback cleanly.
//
// Returns { success, error, carMaskBuffer }.

import Replicate from "replicate";
import Jimp from "jimp";
import { PNG } from "pngjs";
import sharp from "sharp";

const replicate = new Replicate({
  auth: process.env.REPLICATE_API_TOKEN,
});

// Model identifier (optionally with pinned version)
const SAM2_MODEL =
  "lucataco/segment-anything-2:be7cbde9fdf0eecdc8b20ffec9dd0d1cfeace0832d4d0b58a071d993182e1be0";
const SAM2_VERSION = process.env.REPLICATE_SAM2_VERSION || "";

// iPhone / high-res safety knobs
const SAM2_MAX_EDGE = parseInt(process.env.SAM2_MAX_EDGE || "1024", 10);
const SAM2_JPEG_QUALITY = parseInt(process.env.SAM2_JPEG_QUALITY || "85", 10);

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

function hasMeaningfulAlpha(sample) {
  // If alpha is basically constant (all near 255 or all near 0), it's not useful.
  // We treat "variance" as meaningful.
  return sample.alphaMin < 200 || sample.alphaMax > sample.alphaMin + 20;
}

async function readMaskToBuffer(item) {
  // Replicate output items may be:
  // - ReadableStream (web stream)
  // - Buffer / Uint8Array
  // - data URL string
  if (item && typeof item.getReader === "function") {
    const reader = item.getReader();
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }

  if (Buffer.isBuffer(item)) return item;
  if (item instanceof Uint8Array) return Buffer.from(item);

  if (typeof item === "string") {
    const clean = item.replace(/^data:image\/png;base64,/, "");
    return Buffer.from(clean, "base64");
  }

  return null;
}

/**
 * Downscale/normalize image before sending to SAM2.
 * Prevents PyTorch INT_MAX tensor overflow on huge phone photos.
 *
 * We output JPEG to reduce payload size (SAM2 does not require PNG).
 */
async function prepForSam2(inputBuffer) {
  return sharp(inputBuffer)
    .rotate() // honor EXIF orientation (very common from phones)
    .resize({
      width: SAM2_MAX_EDGE,
      height: SAM2_MAX_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: clamp(SAM2_JPEG_QUALITY, 40, 95) })
    .toBuffer();
}

// --- Step 4.3 guardrail tuning knobs (cheap + effective) ---
// Key fixes vs prior version:
// - Add HARD rejection for "thin slabs" using bboxHeightRatio.
// - Add HARD rejection for ultra-low fgRatio (usually lines/strips/noise).
// - Add HARD rejection when bboxWidthRatio ~ 1.0 (full width slabs / mats).
// - Reduce scoring dominance of touchesFloor.
const GUARDRAILS = {
  // bbox area ratio (bboxArea / fullArea) for near-full-frame rejection
  maxAreaRatioHardReject: 0.90,
  maxAreaRatioSoftPenalty: 0.78,

  // foreground pixel ratio (fgCount / fullArea)
  maxFgRatioHardReject: 0.82,
  maxFgRatioSoftPenalty: 0.65,

  // NEW: minimum fg ratio (reject tiny part masks even if bbox looks OK)
  minFgRatio: 0.035, // rejects strips/lines that fooled bbox

  // centroid sanity (normalized 0..1)
  centroidXMin: 0.18,
  centroidXMax: 0.82,

  // cars should not have centroid too high; too low can also be "floor slab"
  centroidYMin: 0.35,
  centroidYMax: 0.88, // NEW: reject super-low centroid (often floor)

  // edge hugging
  maxEdgeTouchRatioHardReject: 0.55,

  // aspect sanity (bboxW / bboxH)
  aspectMin: 0.80,
  aspectMax: 3.40,

  // minimum bbox size
  minAreaRatio: 0.06,

  // NEW: reject masks that are basically "a floor strip"
  minBboxHeightRatio: 0.28, // if bbox height < 28% of image, it's usually not a full car
  minBboxWidthRatio: 0.35, // must span at least some meaningful width
  maxBboxWidthRatio: 0.96, // reject full-width slabs/mats
};

async function runReplicateWithRetry(modelIdentifier, payload, tries = 2) {
  let lastErr = null;

  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      return await replicate.run(modelIdentifier, payload);
    } catch (err) {
      lastErr = err;

      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.error ||
        err?.message ||
        "";

      const isRetryable =
        String(msg).includes("502") ||
        String(msg).includes("503") ||
        String(msg).includes("504") ||
        String(msg).includes("Bad Gateway") ||
        String(msg).includes("Service Unavailable") ||
        String(msg).includes("Gateway Timeout");

      if (!isRetryable || attempt === tries) throw err;

      console.warn(
        `[carSeg] Replicate transient error, retrying (${attempt}/${tries})…`,
        msg
      );
      await new Promise((r) => setTimeout(r, 650));
    }
  }

  throw lastErr;
}

/**
 * Calls SAM2 and returns a PNG mask of the entire car (alpha mask PNG).
 */
export async function generateCarMask(buffer, opts = {}) {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    console.error("[carSeg] generateCarMask called with invalid buffer");
    return {
      success: false,
      error: "Invalid image buffer for SAM2",
      carMaskBuffer: null,
    };
  }

  // Emergency switch: lets you disable car cutout without code changes.
  if (process.env.ENABLE_CAR_CUTOUT === "false") {
    console.log("[carSeg] Car cutout disabled via ENABLE_CAR_CUTOUT=false");
    return {
      success: false,
      error: "Car cutout disabled",
      carMaskBuffer: null,
    };
  }

  const maskLimit = typeof opts.mask_limit === "number" ? opts.mask_limit : 6;

  try {
    const modelIdentifier =
      SAM2_VERSION && SAM2_VERSION.trim().length > 0
        ? `${SAM2_MODEL}:${SAM2_VERSION}`
        : SAM2_MODEL;

    console.log("[carSeg] Calling SAM2 (lucataco/segment-anything-2)…", {
      mask_limit: maskLimit,
    });

    // Preprocess before base64 to prevent SAM2 INT_MAX tensor overflow from huge phone images.
    let sam2Input = buffer;
    try {
      sam2Input = await prepForSam2(buffer);
      console.log("[carSeg] Prepped image for SAM2:", {
        originalBytes: buffer.length,
        sam2Bytes: sam2Input.length,
        maxEdge: SAM2_MAX_EDGE,
        jpegQuality: SAM2_JPEG_QUALITY,
      });
    } catch (e) {
      console.warn(
        "[carSeg] Failed to preprocess image for SAM2; using original buffer.",
        e?.message || e
      );
    }

    const base64 = sam2Input.toString("base64");

    const output = await runReplicateWithRetry(modelIdentifier, {
      input: {
        // Use JPEG data URI; SAM2 does not require PNG and JPEG is much smaller.
        image: `data:image/jpeg;base64,${base64}`,
        mask_limit: maskLimit,
      },
    });

    if (!output || !Array.isArray(output) || output.length === 0) {
      console.warn("[carSeg] SAM2 returned no outputs.");
      return {
        success: false,
        error: "SAM2 did not return any masks",
        carMaskBuffer: null,
      };
    }

    console.log("[carSeg] Raw output summary:", {
      type: typeof output,
      isArray: Array.isArray(output),
      length: output.length,
    });

    const candidates = [];

    for (let i = 0; i < output.length; i++) {
      const item = output[i];
      const maskBuf = await readMaskToBuffer(item);

      if (!maskBuf || maskBuf.length < 100) {
        candidates.push({
          idx: i,
          valid: false,
          reason: "rejected(invalid-buffer)",
          score: -999,
          buf: null,
          mode: "none",
          areaRatio: 0,
          fgRatio: 0,
          touchesFloor: false,
          aspect: 0,
          bboxArea: 0,
          bbox: null,
          centroid: null,
          edgeTouchRatio: 0,
          bboxWidthRatio: 0,
          bboxHeightRatio: 0,
        });
        continue;
      }

      const metrics = await measureMaskAuto(maskBuf);

      const decision = evaluateCandidate(metrics);
      const score = scoreCandidate(metrics, decision);

      candidates.push({
        idx: i,
        buf: maskBuf,
        score,
        ...decision,
        ...metrics,
      });

      console.log(`[carSeg] Candidate ${i}`, {
        mode: metrics.mode,
        valid: decision.valid,
        reason: decision.reason,
        score,
        areaRatio: metrics.areaRatio,
        fgRatio: metrics.fgRatio,
        edgeTouchRatio: metrics.edgeTouchRatio,
        touchesFloor: metrics.touchesFloor,
        aspect: metrics.aspect,
        centroid: metrics.centroid,
        bboxArea: metrics.bboxArea,
        bboxWidthRatio: metrics.bboxWidthRatio,
        bboxHeightRatio: metrics.bboxHeightRatio,
      });
    }

    const usable = candidates.filter((c) => c.buf);
    if (usable.length === 0) {
      console.warn("[carSeg] No usable mask candidates.");
      return {
        success: false,
        error: "No usable SAM2 masks",
        carMaskBuffer: null,
      };
    }

    const validPool = usable.filter((c) => c.valid);

    // If NOTHING is valid, do NOT apply a “best bad mask”.
    if (validPool.length === 0) {
      console.warn(
        "[carSeg] No valid car masks returned (all candidates rejected). Falling back."
      );
      return {
        success: false,
        error: "No valid car mask candidates (all rejected as too-small/invalid)",
        carMaskBuffer: null,
      };
    }

    validPool.sort((a, b) => b.score - a.score);
    const picked = validPool[0];

    console.log("[carSeg] Selected mask", picked.idx, {
      usedValidPool: true,
      mode: picked.mode,
      score: picked.score,
      reason: picked.reason,
      areaRatio: picked.areaRatio,
      fgRatio: picked.fgRatio,
      edgeTouchRatio: picked.edgeTouchRatio,
      touchesFloor: picked.touchesFloor,
      aspect: picked.aspect,
      centroid: picked.centroid,
      bboxWidthRatio: picked.bboxWidthRatio,
      bboxHeightRatio: picked.bboxHeightRatio,
      bbox: picked.bbox,
    });

    // Final sanity hard rejects (belt + suspenders)
    if (
      !picked.bbox ||
      picked.areaRatio >= GUARDRAILS.maxAreaRatioHardReject ||
      picked.fgRatio >= GUARDRAILS.maxFgRatioHardReject ||
      picked.edgeTouchRatio >= GUARDRAILS.maxEdgeTouchRatioHardReject ||
      picked.fgRatio < GUARDRAILS.minFgRatio ||
      picked.bboxWidthRatio > GUARDRAILS.maxBboxWidthRatio ||
      picked.bboxHeightRatio < GUARDRAILS.minBboxHeightRatio
    ) {
      return {
        success: false,
        error: "SAM2 mask rejected by guardrails (full-frame/slab/invalid)",
        carMaskBuffer: null,
      };
    }

    const cleanedMask = await refineCarMaskAuto(picked.buf);
    return { success: true, error: null, carMaskBuffer: cleanedMask };
  } catch (err) {
    const detail =
      err?.response?.data?.detail ||
      err?.response?.data?.error ||
      err?.message ||
      "Unknown SAM2 error";

    console.error("[carSeg] SAM2 failed:", detail);
    return {
      success: false,
      error: `Replicate SAM2 failed: ${detail}`,
      carMaskBuffer: null,
    };
  }
}

/**
 * Auto-detect mask type:
 * - If alpha is meaningful, use alpha
 * - Else use RGB brightness
 */
async function measureMaskAuto(maskBuffer) {
  const img = await Jimp.read(maskBuffer);

  const sample = sampleAlphaStats(img);
  const useAlpha = hasMeaningfulAlpha(sample);

  if (useAlpha) {
    const metrics = await measureMaskFromAlpha(img);
    return { ...metrics, mode: "alpha" };
  }

  const metrics = await measureMaskFromRgbBrightness(img);
  return { ...metrics, mode: "rgb" };
}

function sampleAlphaStats(img) {
  const w = img.bitmap.width;
  const h = img.bitmap.height;

  const stepX = Math.max(1, Math.floor(w / 32));
  const stepY = Math.max(1, Math.floor(h / 32));

  let alphaMin = 255;
  let alphaMax = 0;

  for (let y = 0; y < h; y += stepY) {
    for (let x = 0; x < w; x += stepX) {
      const c = img.getPixelColor(x, y);
      const { a } = Jimp.intToRGBA(c);
      if (a < alphaMin) alphaMin = a;
      if (a > alphaMax) alphaMax = a;
    }
  }

  return { alphaMin, alphaMax };
}

function initBBox(w, h) {
  return { minX: w, minY: h, maxX: -1, maxY: -1 };
}

function finalizeMetrics({ w, h, bbox, fgCount, sumX, sumY, edgeFg, edgeTotal }) {
  if (fgCount === 0 || bbox.maxX < 0 || bbox.maxY < 0) {
    return {
      areaRatio: 0,
      fgRatio: 0,
      touchesFloor: false,
      aspect: 0,
      bboxArea: 0,
      bbox: null,
      centroid: null,
      edgeTouchRatio: 0,
      bboxWidthRatio: 0,
      bboxHeightRatio: 0,
    };
  }

  const bboxW = bbox.maxX - bbox.minX + 1;
  const bboxH = bbox.maxY - bbox.minY + 1;
  const bboxArea = bboxW * bboxH;

  const areaRatio = bboxArea / (w * h);
  const fgRatio = fgCount / (w * h);
  const aspect = bboxW / bboxH;

  const touchesFloor = bbox.maxY >= Math.floor(h * 0.92);

  const cx = sumX / fgCount / w;
  const cy = sumY / fgCount / h;

  const edgeTouchRatio = edgeTotal > 0 ? edgeFg / edgeTotal : 0;

  const bboxWidthRatio = bboxW / w;
  const bboxHeightRatio = bboxH / h;

  return {
    areaRatio: Number(areaRatio.toFixed(3)),
    fgRatio: Number(fgRatio.toFixed(3)),
    touchesFloor,
    aspect: Number(aspect.toFixed(3)),
    bboxArea,
    bbox: { ...bbox, bboxW, bboxH },
    centroid: { cx: Number(cx.toFixed(3)), cy: Number(cy.toFixed(3)) },
    edgeTouchRatio: Number(edgeTouchRatio.toFixed(3)),
    bboxWidthRatio: Number(bboxWidthRatio.toFixed(3)),
    bboxHeightRatio: Number(bboxHeightRatio.toFixed(3)),
  };
}

/**
 * Compute bbox/area metrics from alpha channel.
 */
async function measureMaskFromAlpha(img) {
  const w = img.bitmap.width;
  const h = img.bitmap.height;

  const bbox = initBBox(w, h);
  let fgCount = 0;
  let sumX = 0;
  let sumY = 0;

  const ALPHA_THRESH = 20;

  const edgeStep = Math.max(1, Math.floor(Math.min(w, h) / 200));
  let edgeFg = 0;
  let edgeTotal = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = img.getPixelColor(x, y);
      const { a } = Jimp.intToRGBA(c);

      const isFg = a >= ALPHA_THRESH;

      if (isFg) {
        fgCount++;
        sumX += x;
        sumY += y;

        if (x < bbox.minX) bbox.minX = x;
        if (y < bbox.minY) bbox.minY = y;
        if (x > bbox.maxX) bbox.maxX = x;
        if (y > bbox.maxY) bbox.maxY = y;
      }

      if (
        (y === 0 || y === h - 1 || x === 0 || x === w - 1) &&
        (x % edgeStep === 0 || y % edgeStep === 0)
      ) {
        edgeTotal++;
        if (isFg) edgeFg++;
      }
    }
  }

  return finalizeMetrics({ w, h, bbox, fgCount, sumX, sumY, edgeFg, edgeTotal });
}

/**
 * Compute bbox/area metrics from RGB brightness.
 * Assumes: white/bright = foreground, black/dark = background.
 */
async function measureMaskFromRgbBrightness(img) {
  const w = img.bitmap.width;
  const h = img.bitmap.height;

  const bbox = initBBox(w, h);
  let fgCount = 0;
  let sumX = 0;
  let sumY = 0;

  const LUM_THRESH = 180;

  const edgeStep = Math.max(1, Math.floor(Math.min(w, h) / 200));
  let edgeFg = 0;
  let edgeTotal = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = img.getPixelColor(x, y);
      const { r, g, b } = Jimp.intToRGBA(c);
      const lum = (r + g + b) / 3;

      const isFg = lum >= LUM_THRESH;

      if (isFg) {
        fgCount++;
        sumX += x;
        sumY += y;

        if (x < bbox.minX) bbox.minX = x;
        if (y < bbox.minY) bbox.minY = y;
        if (x > bbox.maxX) bbox.maxX = x;
        if (y > bbox.maxY) bbox.maxY = y;
      }

      if (
        (y === 0 || y === h - 1 || x === 0 || x === w - 1) &&
        (x % edgeStep === 0 || y % edgeStep === 0)
      ) {
        edgeTotal++;
        if (isFg) edgeFg++;
      }
    }
  }

  return finalizeMetrics({ w, h, bbox, fgCount, sumX, sumY, edgeFg, edgeTotal });
}

function evaluateCandidate(m) {
  if (!m.bbox) return { valid: false, reason: "rejected(no-bbox)" };

  // Basic size gates
  if (m.areaRatio < GUARDRAILS.minAreaRatio) {
    return { valid: false, reason: "rejected(too-small)" };
  }

  // NEW: reject “thin slabs / strips”
  if (m.bboxHeightRatio < GUARDRAILS.minBboxHeightRatio) {
    return { valid: false, reason: "rejected(thin-slab)" };
  }

  if (m.bboxWidthRatio < GUARDRAILS.minBboxWidthRatio) {
    return { valid: false, reason: "rejected(too-narrow)" };
  }

  if (m.bboxWidthRatio > GUARDRAILS.maxBboxWidthRatio) {
    return { valid: false, reason: "rejected(full-width-slab)" };
  }

  // Aspect sanity
  if (m.aspect < GUARDRAILS.aspectMin || m.aspect > GUARDRAILS.aspectMax) {
    return { valid: false, reason: "rejected(aspect)" };
  }

  // Full-frame junk
  if (m.areaRatio >= GUARDRAILS.maxAreaRatioHardReject) {
    return { valid: false, reason: "rejected(full-frame-bbox)" };
  }

  if (m.fgRatio >= GUARDRAILS.maxFgRatioHardReject) {
    return { valid: false, reason: "rejected(full-frame-fg)" };
  }

  // NEW: too-little foreground is usually a part / line
  if (m.fgRatio < GUARDRAILS.minFgRatio) {
    return { valid: false, reason: "rejected(fg-too-low)" };
  }

  if (m.edgeTouchRatio >= GUARDRAILS.maxEdgeTouchRatioHardReject) {
    return { valid: false, reason: "rejected(edge-dominant)" };
  }

  // NEW: if centroid is insanely low, it’s often floor/mat
  if (m.centroid && m.centroid.cy > GUARDRAILS.centroidYMax) {
    return { valid: false, reason: "rejected(centroid-too-low)" };
  }

  return { valid: true, reason: "ok" };
}

function scoreCandidate(m, decision) {
  let score = decision.valid ? 100 : -200;

  // REDUCED: touchesFloor should help, but not dominate
  if (m.touchesFloor) score += 18;

  // Prefer medium bbox area
  if (m.areaRatio <= GUARDRAILS.maxAreaRatioSoftPenalty) {
    score += 30 * (1 - Math.abs(m.areaRatio - 0.45));
  } else {
    score -= 80 * (m.areaRatio - GUARDRAILS.maxAreaRatioSoftPenalty);
  }

  // Prefer medium fg ratio (a real car fills a decent amount of fg)
  if (m.fgRatio <= GUARDRAILS.maxFgRatioSoftPenalty) {
    score += 22 * (1 - Math.abs(m.fgRatio - 0.32));
  } else {
    score -= 90 * (m.fgRatio - GUARDRAILS.maxFgRatioSoftPenalty);
  }

  // Penalize edge hugging
  score -= 120 * m.edgeTouchRatio;

  // Centroid scoring (soft)
  if (m.centroid) {
    const cx = m.centroid.cx;
    const cy = m.centroid.cy;

    if (cx < GUARDRAILS.centroidXMin) score -= (GUARDRAILS.centroidXMin - cx) * 200;
    if (cx > GUARDRAILS.centroidXMax) score -= (cx - GUARDRAILS.centroidXMax) * 200;

    if (cy < GUARDRAILS.centroidYMin) score -= (GUARDRAILS.centroidYMin - cy) * 240;

    // Slight reward for lower-ish centroid but NOT extreme (extreme got rejected)
    score += clamp((cy - 0.45) * 35, -18, 18);
  }

  // NEW: reward healthy bbox height (cars are not thin)
  score += clamp((m.bboxHeightRatio - 0.28) * 120, 0, 28);

  // Small tie-breaker
  score += clamp(m.bboxArea / (1024 * 768), 0, 1) * 6;

  return Math.round(score);
}

/**
 * Convert mask to a clean white+alpha PNG.
 * - If alpha meaningful: use source alpha
 * - Else: derive alpha from RGB brightness
 */
async function refineCarMaskAuto(maskBuffer) {
  const mask = await Jimp.read(maskBuffer);
  const w = mask.bitmap.width;
  const h = mask.bitmap.height;

  const png = new PNG({ width: w, height: h });

  const sample = sampleAlphaStats(mask);
  const useAlpha = hasMeaningfulAlpha(sample);

  const ALPHA_THRESH = 20;
  const LUM_THRESH = 180;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = mask.getPixelColor(x, y);
      const { r, g, b, a } = Jimp.intToRGBA(c);
      const lum = (r + g + b) / 3;

      let outA = 0;

      if (useAlpha) {
        outA = a >= ALPHA_THRESH ? a : 0;
      } else {
        if (lum >= LUM_THRESH) {
          outA = clamp(
            Math.round(((lum - LUM_THRESH) / (255 - LUM_THRESH)) * 255),
            0,
            255
          );
          if (outA < 200) outA = 200;
        }
      }

      const idx = (w * y + x) << 2;
      png.data[idx] = 255;
      png.data[idx + 1] = 255;
      png.data[idx + 2] = 255;
      png.data[idx + 3] = outA;
    }
  }

  const refined = PNG.sync.write(png);
  console.log("[carSeg] Car mask refined, bytes:", refined.length);
  return refined;
}

// Keep name stable for the rest of the codebase
async function refineCarMask(maskBuffer) {
  return refineCarMaskAuto(maskBuffer);
}

