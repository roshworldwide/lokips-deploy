/**
 * Lokips Admin API — bearer token auth.
 *
 * Tokens live in the ADMIN_TOKENS env var as "token:email" pairs, comma separated:
 *   ADMIN_TOKENS=3f9a...e1:bapu@lokips.com,7c2b...90:tanishq@lokips.com
 *
 * Generate a token:   openssl rand -hex 32
 *
 * Every admin request must send:   Authorization: Bearer <token>
 * The matched email is attached to req.admin and written to created_by.
 *
 * Upgrade path: swap this middleware for Google OAuth / Cognito later.
 * Nothing else in server.js needs to change — it only reads req.admin.email.
 */

const crypto = require("crypto");

function loadTokenMap() {
  const map = new Map();
  const raw = process.env.ADMIN_TOKENS || "";
  raw.split(",").map((s) => s.trim()).filter(Boolean).forEach((entry) => {
    const idx = entry.lastIndexOf(":");
    if (idx <= 0) return;
    const token = entry.slice(0, idx).trim();
    const email = entry.slice(idx + 1).trim();
    if (token.length < 32) {
      console.warn(`[auth] ignoring short token for ${email} — use openssl rand -hex 32`);
      return;
    }
    map.set(token, { email });
  });
  if (map.size === 0) {
    console.warn("[auth] ADMIN_TOKENS is empty — all admin requests will be rejected");
  }
  return map;
}

const TOKEN_MAP = loadTokenMap();

// Constant-time comparison so token checks don't leak timing info
function findAdmin(presented) {
  const presentedBuf = Buffer.from(presented);
  for (const [token, admin] of TOKEN_MAP) {
    const tokenBuf = Buffer.from(token);
    if (tokenBuf.length === presentedBuf.length &&
        crypto.timingSafeEqual(tokenBuf, presentedBuf)) {
      return admin;
    }
  }
  return null;
}

function requireAdmin(req, res, next) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return res.status(401).json({ error: "missing_token", message: "Send Authorization: Bearer <token>" });
  }
  const admin = findAdmin(match[1]);
  if (!admin) {
    return res.status(403).json({ error: "invalid_token", message: "Token not recognised" });
  }
  req.admin = admin;
  next();
}

module.exports = { requireAdmin };
