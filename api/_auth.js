const crypto = require("crypto");

const COOKIE_NAME = "ledgerly_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

function getExpectedPasswordHash() {
  let hash = (process.env.APP_PASSWORD_HASH || "").trim().toLowerCase();
  const password = process.env.APP_PASSWORD || "";
  if (!hash && password) {
    hash = crypto.createHash("sha256").update(password, "utf8").digest("hex");
  }
  return hash;
}

// function getSigningSecret() {
//   if (process.env.SESSION_SECRET) {
//     return process.env.SESSION_SECRET;
//   }
//   const base = getExpectedPasswordHash();
//   return crypto.createHash("sha256").update(`ledgerly-session:${base}`, "utf8").digest("hex");
// }

function getSigningSecret() {
  return `${process.env.SESSION_SECRET || ""}:${getExpectedPasswordHash()}`;
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(ttlMs = SESSION_TTL_MS) {
  const payload = {
    iat: Date.now(),
    exp: Date.now() + ttlMs
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payloadB64)
    .digest("base64url");

  if (!timingSafeEqualStr(sigB64, expectedSig)) return false;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    return typeof payload.exp === "number" && payload.exp > Date.now();
  } catch (e) {
    return false;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const cookies = {};
  header.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  });
  return cookies;
}

function isAuthenticated(req) {
  const expectedHash = getExpectedPasswordHash();
  // if (!expectedHash) return true; // Lock disabled if no APP_PASSWORD configured
  if (!expectedHash) return false; // No password configured: refuse access
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

function buildSessionCookie(token, maxAgeSec = Math.floor(SESSION_TTL_MS / 1000)) {
  const isProd = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAgeSec}`
  ];
  if (isProd) attrs.push("Secure");
  return attrs.join("; ");
}

function buildClearCookie() {
  const isProd = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";
  const attrs = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0"
  ];
  if (isProd) attrs.push("Secure");
  return attrs.join("; ");
}

module.exports = {
  getExpectedPasswordHash,
  timingSafeEqualStr,
  signSessionToken,
  verifySessionToken,
  isAuthenticated,
  buildSessionCookie,
  buildClearCookie
};
