// testMask.cjs
// Quick sanity check for generateWindowMask()
// Now also writes out the normalized image + mask so we can inspect them.

const fs = require("fs");
const path = require("path");
const { generateWindowMask } = require("./maskUtils.cjs");

async function run() {
  try {
    // 1) Load a sample image from assets (adjust path if yours is different)
    const samplePath = path.join(__dirname, "..", "assets", "sample-uploads", "sedan_front.png");

    if (!fs.existsSync(samplePath)) {
      console.error("Sample image not found at:", samplePath);
      process.exit(1);
    }

    const baseImageBuffer = fs.readFileSync(samplePath);

    // 2) Call our mask generator (currently placeholder mask)
    const result = await generateWindowMask(baseImageBuffer);

    console.log("generateWindowMask result:");
    console.log({
      success: result.success,
      error: result.error || null,
      normalizedImageSize: result.normalizedImageBuffer
        ? result.normalizedImageBuffer.length
        : null,
      windowMaskSize: result.windowMaskBuffer ? result.windowMaskBuffer.length : null,
    });

    // 3) Write outputs to disk so we can visually inspect them
    const outputDir = path.join(__dirname, "..", "assets", "test-output");
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    if (result.normalizedImageBuffer) {
      const normalizedPath = path.join(outputDir, "normalized.png");
      fs.writeFileSync(normalizedPath, result.normalizedImageBuffer);
      console.log("Saved normalized image to:", normalizedPath);
    }

    if (result.windowMaskBuffer) {
      const maskPath = path.join(outputDir, "windowMask.png");
      fs.writeFileSync(maskPath, result.windowMaskBuffer);
      console.log("Saved window mask to:", maskPath);
    }

    process.exit(0);
  } catch (err) {
    console.error("testMask.cjs error:", err);
    process.exit(1);
  }
}

run();

