/**
 * Lokips — Search page API, standalone server.
 *
 * Run:
 *   cp .env.example .env     # fill in values
 *   npm install
 *   npm start
 *
 * If Lokips already has an Express backend, skip this file and mount
 * router.js inside the existing app instead (see router.js header).
 */

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const buildRouter = require("./router");

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === "disable" ? false : { rejectUnauthorized: false },
  max: 5,
});

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

// CORS — only the origins you list may call the admin routes from a browser.
// Example: ADMIN_ALLOWED_ORIGINS=https://admin.lokips.com,http://localhost:5173
const allowed = (process.env.ADMIN_ALLOWED_ORIGINS || "")
  .split(",").map((s) => s.trim()).filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      // Server-to-server / curl / the Lokips mobile app send no Origin header
      if (!origin) return cb(null, true);
      if (allowed.includes(origin)) return cb(null, true);
      return cb(new Error(`Origin ${origin} not allowed`));
    },
    methods: ["GET", "POST", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  })
);

app.get("/healthz", (req, res) => res.json({ ok: true }));
app.use(buildRouter(pool));

// CORS / unknown errors
app.use((err, req, res, next) => {
  if (err && /not allowed/.test(err.message)) {
    return res.status(403).json({ error: "cors_blocked", message: err.message });
  }
  console.error(err);
  res.status(500).json({ error: "server_error" });
});

const PORT = parseInt(process.env.PORT || "3001", 10);
app.listen(PORT, () => console.log(`[lokips-search-api] listening on :${PORT}`));
