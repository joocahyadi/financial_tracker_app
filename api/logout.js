const { buildClearCookie } = require("./_auth");

/**
 * Vercel Serverless Function: POST /api/logout
 * Clears the signed HttpOnly session cookie.
 */
module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method !== "POST") {
    return res.status(405).json({ status: "error", message: "Method not allowed" });
  }

  res.setHeader("Set-Cookie", buildClearCookie());
  return res.status(200).json({ status: "success" });
};
