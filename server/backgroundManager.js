import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

/**
 * Ensure we resolve the backgrounds folder relative to THIS file (server/backgrounds),
 * not the project root.
 */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// backgrounds folder lives in: server/backgrounds
const backgroundsDir = path.join(__dirname, "backgrounds");

function loadBackground(name) {
  const filePath = path.join(backgroundsDir, name);

  if (!fs.existsSync(filePath)) {
    console.error("[backgroundManager] Missing background:", filePath);
    throw new Error(`Background file not found: ${filePath}`);
  }

  return fs.readFileSync(filePath);
}

// Preload into memory for speed
const BG_LEFT = loadBackground("left.png");
const BG_RIGHT = loadBackground("right.png");
const BG_FRONT = loadBackground("front.png");
const BG_REAR = loadBackground("rear.png");
const BG_NEUTRAL = loadBackground("neutral.png");

/**
 * Get background buffer by car direction
 */
export function getBackgroundForDirection(direction) {
  switch (direction) {
    case "left-facing":
      return BG_LEFT;
    case "right-facing":
      return BG_RIGHT;
    case "front":
      return BG_FRONT;
    case "rear":
      return BG_REAR;
    default:
      return BG_NEUTRAL;
  }
}

