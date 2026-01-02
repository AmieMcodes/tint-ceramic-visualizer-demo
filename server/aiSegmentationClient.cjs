// server/aiSegmentationClient.cjs
//
// Calls lucataco/segment-anything-2 (SAM2) on Replicate to get an
// automatic segmentation mask for the uploaded car image.
//
// Replicate's JS client returns an array whose first element is a
// ReadableStream of PNG bytes. We read that stream into a Buffer and
// hand it back to the preview pipeline.

const replicate = require("./replicateClient.cjs");

// Full model version ID from Replicate
const MODEL_VERSION =
  "lucataco/segment-anything-2:be7cbde9fdf0eecdc8b20ffec9dd0d1cfeace0832d4d0b58a071d993182e1be0";

/**
 * Convert a Web ReadableStream (from fetch / Replicate) into a Node Buffer.
 * @param {ReadableStream} stream
 * @returns {Promise<Buffer>}
 */
async function readableStreamToBuffer(stream) {
  const reader = stream.getReader();
  const chunks = [];

  // Read until done
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    // value is a Uint8Array
    chunks.push(Buffer.from(value));
  }

  return Buffer.concat(chunks);
}

module.exports = {
  /**
   * Ask Replicate (SAM2) for an automatic segmentation mask.
   *
   * @param {Buffer} imageBuffer - original uploaded image (RGB)
   * @returns {Promise<Buffer|null>} PNG mask buffer, or null on failure
   */
  async getWindowMask(imageBuffer) {
    try {
      console.log("[aiSegmentation] Calling Replicate model (SAM2)…");

      // Replicate expects an image string; data URL works fine.
      const imageBase64 = `data:image/png;base64,${imageBuffer.toString(
        "base64"
      )}`;

      const output = await replicate.run(MODEL_VERSION, {
        input: {
          image: imageBase64,
          mask_limit: 1, // we only need one mask
        },
      });

      console.log("[aiSegmentation] Raw output summary:", {
        type: typeof output,
        isArray: Array.isArray(output),
        length: Array.isArray(output) ? output.length : null,
      });

      if (!Array.isArray(output) || output.length === 0) {
        console.error(
          "[aiSegmentation] Empty or unexpected output from Replicate:",
          output
        );
        return null;
      }

      const first = output[0];

      // Case 1: Replicate returns a ReadableStream of PNG bytes
      if (first && typeof first.getReader === "function") {
        console.log(
          "[aiSegmentation] First output is a ReadableStream; reading to Buffer…"
        );
        const maskBuffer = await readableStreamToBuffer(first);
        console.log(
          "[aiSegmentation] Mask buffer ready from AI model, bytes:",
          maskBuffer.length
        );
        return maskBuffer;
      }

      // Case 2: It returns raw bytes (Uint8Array) directly
      if (first instanceof Uint8Array) {
        console.log(
          "[aiSegmentation] First output is a Uint8Array; converting to Buffer…"
        );
        const maskBuffer = Buffer.from(first);
        console.log(
          "[aiSegmentation] Mask buffer ready from AI model, bytes:",
          maskBuffer.length
        );
        return maskBuffer;
      }

      // Case 3: Fallbacks for URL or base64 string (older models)
      if (typeof first === "string") {
        console.log(
          "[aiSegmentation] First output is a string; length:",
          first.length
        );
        if (first.startsWith("data:image")) {
          const cleaned = first.replace(/^data:image\/png;base64,/, "");
          const maskBuffer = Buffer.from(cleaned, "base64");
          console.log(
            "[aiSegmentation] Decoded base64 mask, bytes:",
            maskBuffer.length
          );
          return maskBuffer;
        }

        // URL case would require fetch, but current SAM2 output seems to use streams.
        console.error(
          "[aiSegmentation] String output not in expected data URL format."
        );
        return null;
      }

      console.error(
        "[aiSegmentation] First output item is of unexpected type:",
        first
      );
      return null;
    } catch (err) {
      console.error("[aiSegmentation] Error while calling Replicate:", err);
      return null;
    }
  },
};

