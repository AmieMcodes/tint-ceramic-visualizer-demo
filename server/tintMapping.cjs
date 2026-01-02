// tintMapping.cjs
//
// Simple mapping from UI tint percentage to an internal strength (0–1),
// where 1 = very dark and 0 = no tint.
//
// NOTE: In automotive tint language, "5% tint" means only 5% of light
// passes through (i.e., *very* dark, limo tint). So we invert the meaning:
//   5  -> strength 0.90 (strongest)
//   20 -> strength 0.70
//   35 -> strength 0.55
//   50 -> strength 0.40 (lightest)

const TINT_CONFIGS = {
  5:  { label: "5%",  strength: 0.9 },
  20: { label: "20%", strength: 0.7 },
  35: { label: "35%", strength: 0.55 },
  50: { label: "50%", strength: 0.4 },
};

/**
 * Get tint configuration for a given percentage.
 *
 * @param {number} tintPercentage - One of 5, 20, 35, 50.
 * @returns {{ label: string, strength: number }}
 */
function getTintConfig(tintPercentage) {
  const rounded = Math.round(Number(tintPercentage) || 0);

  if (TINT_CONFIGS[rounded]) {
    return TINT_CONFIGS[rounded];
  }

  // Fallback: treat anything else as 35% medium tint
  return TINT_CONFIGS[35];
}

module.exports = {
  getTintConfig,
};

