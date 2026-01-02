// server/windowDetectorClient.cjs
//
// Grounding DINO client for finding car + window boxes.
// Returns:
//   { carBoxes: [...], windowBoxes: [...] }
//
// Each box is:
//   { label, score, box: { xMin, yMin, xMax, yMax } }

const REPLICATE_API_TOKEN = process.env.REPLICATE_API_TOKEN;
const GROUNDING_DINO_VERSION =
  process.env.REPLICATE_GROUNDING_DINO_VERSION || "";

// Simple guard so we don’t silently fail if env isn’t set.
if (!REPLICATE_API_TOKEN || !GROUNDING_DINO_VERSION) {
  console.warn(
    "[windowDetector] WARNING: REPLICATE_API_TOKEN or REPLICATE_GROUNDING_DINO_VERSION not set. " +
      "Window detection will skip remote call and return empty boxes."
  );
}

/**
 * Call Replicate Grounding DINO with the given image buffer.
 * We expect an output shape like:
 * {
 *   detections: [
 *     { bbox: [xMin, yMin, xMax, yMax], confidence: number, label: string },
 *     ...
 *   ],
 *   result_image: {...}
 * }
 */
async function callGroundingDino(imageBuffer) {
  if (!REPLICATE_API_TOKEN || !GROUNDING_DINO_VERSION) {
    return null;
  }

  const imageBase64 = imageBuffer.toString("base64");

  const input = {
    // Model-specific prompt
    query:
      "car, vehicle, automobile, windshield, front windshield, rear windshield, car window, front window, rear window, side window, left window, right window",
    box_threshold: 0.35,
    text_threshold: 0.25,
    // Many Grounding DINO variants accept 'image' as base64 data URL
    image: `data:image/png;base64,${imageBase64}`,
  };

  console.log("[windowDetector] Calling Grounding DINO with input:", {
    query: input.query,
    box_threshold: input.box_threshold,
    text_threshold: input.text_threshold,
  });

  const res = await fetch("https://api.replicate.com/v1/predictions", {
    method: "POST",
    headers: {
      Authorization: `Token ${REPLICATE_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      version: GROUNDING_DINO_VERSION,
      input,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      `[windowDetector] Replicate Grounding DINO HTTP ${res.status}: ${text}`
    );
  }

  const prediction = await res.json();

  // Replicate sometimes returns output as an array; sometimes as an object.
  let output = prediction.output;
  if (Array.isArray(output) && output.length > 0) {
    output = output[0];
  }

  console.log(
    "[windowDetector] Raw Grounding DINO prediction:",
    JSON.stringify(output, null, 2)
  );

  return output || null;
}

/**
 * Normalize detections into our internal box format.
 */
function normalizeDetections(rawOutput) {
  const detections = (rawOutput && rawOutput.detections) || [];

  const normalized = detections
    .filter(
      (d) =>
        d &&
        Array.isArray(d.bbox) &&
        d.bbox.length === 4 &&
        typeof d.label === "string"
    )
    .map((d) => ({
      label: d.label,
      score:
        typeof d.confidence === "number"
          ? d.confidence
          : typeof d.score === "number"
          ? d.score
          : 0,
      box: {
        xMin: d.bbox[0],
        yMin: d.bbox[1],
        xMax: d.bbox[2],
        yMax: d.bbox[3],
      },
    }));

  console.log("[windowDetector] Normalized detections:", normalized);

  const carLabels = ["car", "vehicle", "automobile"];
  const windowLabels = ["windshield", "front windshield", "rear windshield"];

  const carBoxes = normalized.filter((d) => carLabels.includes(d.label));
  const windowBoxes = normalized.filter((d) => windowLabels.includes(d.label));

  console.log("[windowDetector] carBoxes:", carBoxes);
  console.log("[windowDetector] windowBoxes:", windowBoxes);

  return { carBoxes, windowBoxes };
}

/**
 * Public API used by previewController.
 *
 * @param {Buffer} imageBuffer - normalized image buffer
 * @param {boolean} debugLog  - extra logging (currently unused but kept for API stability)
 */
async function detectWindowsForImage({ imageBuffer, debugLog = false }) {
  try {
    if (!imageBuffer || !Buffer.isBuffer(imageBuffer)) {
      throw new Error("imageBuffer must be a Buffer");
    }

    const rawOutput = await callGroundingDino(imageBuffer);
    if (!rawOutput) {
      return { carBoxes: [], windowBoxes: [] };
    }

    const { carBoxes, windowBoxes } = normalizeDetections(rawOutput);
    return { carBoxes, windowBoxes };
  } catch (err) {
    console.error("[windowDetector] Error in detectWindowsForImage:", err);
    // On any failure, we return empty arrays so the rest of the pipeline
    // can fall back to local masks without crashing.
    return { carBoxes: [], windowBoxes: [] };
  }
}

module.exports = {
  detectWindowsForImage,
};

