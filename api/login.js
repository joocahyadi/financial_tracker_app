const crypto = require("crypto");
const {
  getExpectedPasswordHash,
  timingSafeEqualStr,
  signSessionToken,
  buildSessionCookie
} = require("./_auth");

/**
 * Vercel Serverless Function: POST /api/login
 * Verifies the password server-side and sets a signed HttpOnly session cookie.
 */
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method !== "POST") {
    return res.status(405).json({ status: "error", message: "Method not allowed" });
  }

  const expectedHash = getExpectedPasswordHash();
  if (!expectedHash) {
    return res.status(200).json({ status: "success", authenticated: true });
  }

  let body = {};
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  } catch (e) {
    return res.status(400).json({ status: "error", message: "Invalid request body" });
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (!password) {
    return res.status(400).json({ status: "error", message: "Password is required." });
  }

  const providedHash = crypto.createHash("sha256").update(password, "utf8").digest("hex");
  if (!timingSafeEqualStr(providedHash, expectedHash)) {
    return res.status(401).json({ status: "error", message: "Incorrect password. Try again." });
  }

  const token = signSessionToken();
  res.setHeader("Set-Cookie", buildSessionCookie(token));
  return res.status(200).json({ status: "success", authenticated: true });
};
