// server/previewController.js
// ESM file (import/export)
// Uses createRequire to load our .cjs modules safely.

import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import sharp from "sharp";

import { applyTintOverlay } from "./tintOverlay.js";
import { applyCeramicOverlay } from "./ceramicOverlay.js";
import { generateCarMask } from "./carSegmentation.js";
import { detectCarDirection } from "./directionDetector.js";
import { generateWindowMask } from "./maskUtils.js";

const require = createRequire(import.meta.url);

// CJS modules
const { getWindowMaskFromSegmentation } = require("./segmentationClient.cjs");
const { applyCarMaskToImage } = require("./applyCarMaskToImage.cjs");
const { placeCarOnBackground } = require("./placeCarOnBackground.cjs");

// __dirname for ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---- Backgrounds live here (your real folder) ----
const BG_DIR = path.join(__dirname, "backgrounds");

const BG_MAP = {
  "left-facing": path.join(BG_DIR, "left.png"),
  "right-facing": path.join(BG_DIR, "right.png"),
  front: path.join(BG_DIR, "front.png"),
  rear: path.join(BG_DIR, "rear.png"),
  neutral: path.join(BG_DIR, "neutral.png"),
};

// ---- Input preprocess knobs (for iPhone originals) ----
const INPUT_MAX_EDGE = parseInt(process.env.INPUT_MAX_EDGE || "1600", 10);
const INPUT_JPEG_QUALITY = parseInt(process.env.INPUT_JPEG_QUALITY || "85", 10);

async function preprocessInputImage(buffer) {
  return sharp(buffer)
    .rotate()
    .resize({
      width: INPUT_MAX_EDGE,
      height: INPUT_MAX_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: INPUT_JPEG_QUALITY })
    .toBuffer();
}

// Optional dev override: DEV_BG_KEY=left | right | front | rear | neutral
function resolveBgPath(direction) {
  const devKeyRaw = (process.env.DEV_BG_KEY || "").trim().toLowerCase();
  const devKey =
    devKeyRaw === "left"
      ? "left-facing"
      : devKeyRaw === "right"
      ? "right-facing"
      : devKeyRaw === "front"
      ? "front"
      : devKeyRaw === "rear"
      ? "rear"
      : devKeyRaw === "neutral"
      ? "neutral"
      : "";

  if (devKey) return BG_MAP[devKey] || BG_MAP.front;

  // demo-safe: if direction is "neutral", use front studio instead of neutral
  if (direction === "neutral") return BG_MAP.front;

  return BG_MAP[direction] || BG_MAP.front;
}

export async function handlePreviewRequest(req, res) {
  try {
    // ---- demo-confidence layer: log + normalize incoming payload ----
    const contentType = req.headers["content-type"];
    const bodyKeys = req.body ? Object.keys(req.body) : [];
    console.log("[preview] incoming content-type:", contentType);
    console.log("[preview] incoming body keys:", bodyKeys);

    const rawImageBase64 =
      req.body?.imageBase64 ||
      req.body?.image ||
      req.body?.photoBase64 ||
      req.body?.base64 ||
      null;

    const rawTintConfig = req.body?.tintConfig ?? null;
    const rawTintLevel = req.body?.tintLevel ?? req.body?.tint ?? null;

    const rawCeramic = req.body?.ceramicPackage ?? req.body?.ceramic ?? null;
    const ceramicPackage =
      typeof rawCeramic === "string"
        ? rawCeramic
        : rawCeramic && typeof rawCeramic === "object"
        ? rawCeramic.id ||
          rawCeramic.key ||
          rawCeramic.slug ||
          rawCeramic.package ||
          null
        : null;

    let tintConfig = rawTintConfig;
    if (!tintConfig && rawTintLevel != null) {
      const n =
        typeof rawTintLevel === "string"
          ? parseInt(rawTintLevel, 10)
          : rawTintLevel;
      if (!Number.isNaN(n)) tintConfig = { front: n };
    }

    console.log("[preview] tintConfig:", tintConfig, "type:", typeof tintConfig);
    console.log(
      "[preview] ceramicPackage normalized:",
      ceramicPackage,
      "rawType:",
      typeof rawCeramic
    );
    console.log("[preview] imageBase64 present:", !!rawImageBase64);
    console.log("[preview] imageBase64 length:", rawImageBase64?.length);
    console.log(
      "[preview] imageBase64 prefix sample:",
      (rawImageBase64 || "").slice(0, 30)
    );

    if (!rawImageBase64)
      throw new Error("No image provided (missing base64 field)");

    const originalBuffer = Buffer.from(
      rawImageBase64.replace(/^data:image\/\w+;base64,/, ""),
      "base64"
    );

    // Preprocess ONCE
    let inputBuffer = originalBuffer;
    try {
      inputBuffer = await preprocessInputImage(originalBuffer);
      console.log("[preview] Preprocessed input image ✅", {
        originalBytes: originalBuffer.length,
        processedBytes: inputBuffer.length,
        maxEdge: INPUT_MAX_EDGE,
        jpegQuality: INPUT_JPEG_QUALITY,
      });
    } catch (e) {
      console.warn(
        "[preview] Input preprocess failed; using original buffer.",
        e?.message || e
      );
      inputBuffer = originalBuffer;
    }

    // 1) Window mask
    console.log("[preview] Step 1: window mask...");
    let windowMask = null;
    let maskSource = "none";

    try {
      windowMask = await getWindowMaskFromSegmentation(inputBuffer);
      maskSource = "ai";
      console.log("[preview] AI window mask selected ✅");
    } catch (e) {
      console.warn(
        "[preview] AI window mask failed; falling back to standard mask...",
        e?.message || e
      );
    }

    if (!windowMask) {
      try {
        windowMask = await generateWindowMask(inputBuffer);
        maskSource = "standard";
        console.log("[preview] Standard window mask selected ✅");
      } catch (e) {
        console.warn("[preview] Standard window mask failed:", e?.message || e);
      }
    }

    if (!windowMask) throw new Error("Window mask failed (AI + standard)");

    // 2) Tint
    console.log(`[preview] Step 2: tint overlay... (maskSource=${maskSource})`);
    const tintResult = await applyTintOverlay(
      inputBuffer,
      windowMask,
      tintConfig,
      ceramicPackage
    );
    if (!tintResult?.success)
      throw new Error(tintResult?.error || "Tint overlay failed");
    const tintedBuffer = tintResult.tintedBuffer;

    // 3) Ceramic
    console.log("[preview] Step 3: ceramic overlay...");
    const ceramicResult = await applyCeramicOverlay(
      tintedBuffer,
      ceramicPackage
    );
    if (!ceramicResult?.success)
      throw new Error(ceramicResult?.error || "Ceramic overlay failed");
    const ceramicBuffer = ceramicResult.coatedBuffer;

    // ---- CONFIDENCE KILL-SWITCH ----
    // If DISABLE_BG_COMPOSITE=1, skip car cutout + background placement entirely.
    // This eliminates "floating car", "cut off", and wrong placement surprises.
    const disableBgComposite = String(process.env.DISABLE_BG_COMPOSITE || "0") === "1";
    if (disableBgComposite) {
      console.log("[preview] DISABLE_BG_COMPOSITE=1 → returning ceramicBuffer as-is ✅");

      const finalBase64 = `data:image/png;base64,${ceramicBuffer.toString("base64")}`;
      return res.status(200).json({
        success: true,
        previewImageBase64: finalBase64,
      });
    }

    // 4) Car cutout (optional)
    console.log("[preview] Step 4: car cutout (optional)...");
    let carMaskResult = { success: false, carMaskBuffer: null };
    let direction = "front"; // demo-safe default

    try {
      carMaskResult = await generateCarMask(inputBuffer);
    } catch (err) {
      console.warn("[preview] Car mask error:", err?.message || err);
    }

    let carCutoutBuffer = ceramicBuffer;

    if (carMaskResult.success && carMaskResult.carMaskBuffer) {
      console.log("[preview] Car mask OK ✅ → applying alpha cutout...");
      carCutoutBuffer = await applyCarMaskToImage(
        ceramicBuffer,
        carMaskResult.carMaskBuffer
      );

      direction = await detectCarDirection(carMaskResult.carMaskBuffer);
    } else {
      console.log("[preview] Car mask unavailable → using full image", {
        error: carMaskResult.error,
      });
      direction = "front";
    }

    if (direction === "neutral") direction = "front";

    console.log("[preview] Detected car direction:", direction);

    // 5) Background composite (direction-aware)
    const bgPath = resolveBgPath(direction);

    console.log("[preview] Step 5: background composite...", { bgPath });

    const finalBuffer = await placeCarOnBackground(carCutoutBuffer, bgPath);

    const finalBase64 = `data:image/png;base64,${finalBuffer.toString("base64")}`;

    console.log("[preview] sending response now", { bytes: finalBuffer.length });

    return res.status(200).json({
      success: true,
      previewImageBase64: finalBase64,
    });
  } catch (err) {
    console.error("[previewController] Error:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Unknown error generating preview",
    });
  }
}

