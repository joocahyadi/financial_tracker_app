const { getExpectedPasswordHash, isAuthenticated } = require("./_auth");

/**
 * Vercel Serverless Function: GET /api/config
 * Returns only non-sensitive status flags. Never exposes APP_PASSWORD, its hash, or PWA_API_URL.
 */
module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method !== "GET") {
    return res.status(405).json({ status: "error", message: "Method not allowed" });
  }

  const authRequired = Boolean(getExpectedPasswordHash());
  const authenticated = isAuthenticated(req);

  return res.status(200).json({
    status: "success",
    authRequired,
    authenticated,
    apiConfigured: Boolean((process.env.PWA_API_URL || "").trim())
  });
};
