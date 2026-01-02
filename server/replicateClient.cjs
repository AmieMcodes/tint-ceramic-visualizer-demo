const Replicate = require("replicate");

// Read the token from environment
const token = process.env.REPLICATE_API_TOKEN;

// Helpful debug logging so we can see what's happening
if (!token) {
  console.error("[replicateClient] MISSING REPLICATE_API_TOKEN in process.env");
} else {
  console.log(
    "[replicateClient] Loaded REPLICATE_API_TOKEN, length:",
    token.length,
    "starts with:",
    token.slice(0, 5)
  );
}

// Create the Replicate client using the token
const replicate = new Replicate({
  auth: token,
});

module.exports = replicate;

