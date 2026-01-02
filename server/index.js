// server/index.js (ESM)

import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

// Resolve paths relative to THIS file, not the terminal's working directory.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Project root is one level up from /server
const projectRoot = path.resolve(__dirname, "..");

// Load .env.local first, then .env (fallback)
dotenv.config({ path: path.join(projectRoot, ".env.local") });
dotenv.config({ path: path.join(projectRoot, ".env") });

import express from "express";
import cors from "cors";
import bodyParser from "body-parser";

import { handlePreviewRequest } from "./previewController.js";


const app = express();

const allowedOrigins = [
  "http://localhost:5173",
  "https://porterscardetail.netlify.app",
  ...(process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(",").map(s => s.trim())
    : [])
];

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow server-to-server, curl, Render health checks
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      console.error("Blocked by CORS:", origin);
      return callback(new Error("Not allowed by CORS"));
    }
  })
);
app.use(bodyParser.json({ limit: "50mb" }));

app.post("/api/preview", handlePreviewRequest);

app.get("/", (req, res) => {
  res.json({ status: "Car Detail App server running (ESM mode)" });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`🚗 Server running on port ${PORT}`);
});

