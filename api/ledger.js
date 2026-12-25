const { isAuthenticated } = require("./_auth");

/**
 * Vercel Serverless Function: GET/POST /api/ledger
 * Requires a valid signed HttpOnly session cookie issued by POST /api/login.
 * Never accepts password hashes from the client.
 */
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  const apiUrl = (process.env.PWA_API_URL || "").trim();
  if (!apiUrl) {
    return res.status(500).json({
      status: "error",
      message: "PWA_API_URL is not configured in Vercel Environment Variables."
    });
  }

  if (!isAuthenticated(req)) {
    return res.status(401).json({
      status: "error",
      message: "Unauthorized. Please unlock with your password first."
    });
  }

  try {
    if (req.method === "GET") {
      const response = await fetch(apiUrl, { method: "GET" });
      const text = await response.text();
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(response.status).send(text);
    }

    if (req.method === "POST") {
      const bodyStr = typeof req.body === "string"
        ? req.body
        : JSON.stringify(req.body || {});

      const response = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: bodyStr
      });
      const text = await response.text();
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(response.status).send(text);
    }

    return res.status(405).json({ status: "error", message: "Method not allowed" });
  } catch (err) {
    console.error("[/api/ledger] Proxy error:", err);
    return res.status(502).json({
      status: "error",
      message: "Failed to reach Google Apps Script backend: " + (err.message || err)
    });
  }
};
