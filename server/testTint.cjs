// server/testTint.cjs
//
// Simple CLI harness to test the window mask + tint overlay
// against a single local image.
//
// - Reads an input image from ../assets/
// - Runs generateWindowMask (maskUtils.cjs)
// - Saves a DEBUG_mask.png so we can see the mask alone
// - Runs applyTintOverlay (tintOverlay.cjs)
// - Saves tinted.png to ../assets/test-output/

const fs = require("fs");
const path = require("path");

const { generateWindowMask } = require("./maskUtils.cjs");
const { applyTintOverlay } = require("./tintOverlay.cjs");

async function run() {
  try {
    // 🔹 1) Load the test image
    // If your file has a different name, update this line ONLY.
const inputPath = path.join(
  __dirname,
  "..",
  "assets",
  "sample-uploads",
  "sedan_front.png"
);
    const outputDir = path.join(__dirname, "..", "assets", "test-output");

    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const imageBuffer = fs.readFileSync(inputPath);

    // 🔹 2) Run mask generation
    console.log("[maskUtils] generateWindowMask start");
    const maskResult = await generateWindowMask(imageBuffer);

    const maskSummary = {
      success: maskResult.success,
      error: maskResult.error || null,
      normalizedImageSize: maskResult.normalizedImageBuffer
        ? maskResult.normalizedImageBuffer.length
        : null,
      windowMaskSize: maskResult.windowMaskBuffer
        ? maskResult.windowMaskBuffer.length
        : null,
    };

    console.log("generateWindowMask (from testTint) result:");
    console.log(maskSummary);

    // 🔹 2b) DEBUG: save the raw mask PNG so we can inspect it
    if (maskResult.windowMaskBuffer) {
      const debugMaskPath = path.join(outputDir, "DEBUG_mask.png");
      fs.writeFileSync(debugMaskPath, maskResult.windowMaskBuffer);
      console.log("Saved DEBUG mask to:", debugMaskPath);
    } else {
      console.log(
        "No windowMaskBuffer present on maskResult; skipping DEBUG mask save."
      );
    }

    // 🔹 3) Bail out if masking failed
    if (
      !maskResult.success ||
      !maskResult.normalizedImageBuffer ||
      !maskResult.windowMaskBuffer
    ) {
      console.log(
        "Masking step failed or incomplete, cannot apply tint."
      );
      return;
    }

    // 🔹 4) Apply tint overlay
    const tintPercentage = 35; // higher so effect is obvious
    const tintResult = await applyTintOverlay({
      normalizedBuffer: maskResult.normalizedImageBuffer,
      maskBuffer: maskResult.windowMaskBuffer,
      tintPercentage,
    });

    console.log("applyTintOverlay result:");
    console.log({
      success: tintResult.success,
      error: tintResult.error || null,
      tintedImageSize: tintResult.tintedBuffer
        ? tintResult.tintedBuffer.length
        : null,
    });

    if (!tintResult.success || !tintResult.tintedBuffer) {
      console.log("No tintedBuffer returned, aborting.");
      return;
    }

    // 🔹 5) Save tinted image
    const tintedPath = path.join(outputDir, "tinted.png");
    fs.writeFileSync(tintedPath, tintResult.tintedBuffer);
    console.log("Saved tinted image to:", tintedPath);
  } catch (err) {
    console.error("Fatal error in testTint.cjs:", err);
  }
}

run();

