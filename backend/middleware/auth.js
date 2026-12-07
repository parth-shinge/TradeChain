const jwt = require("jsonwebtoken");
const { query } = require("../services/db");

/**
 * Authentication middleware.
 * Extracts Bearer JWT from Authorization header, verifies it with JWT_SECRET,
 * reloads the user from PostgreSQL by id, and attaches user to req.user.
 * Returns 401 if token is missing/invalid/expired, user not found, or user not approved.
 */
async function auth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Missing or invalid Authorization header" });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ error: "Missing authentication token" });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }

    if (!decoded || decoded.sub == null) {
      return res.status(401).json({ error: "Invalid token payload" });
    }

    const result = await query(
      "SELECT * FROM users WHERE id = $1",
      [decoded.sub]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: "User not found" });
    }

    const user = result.rows[0];

    if (!user.approved) {
      return res.status(401).json({ error: "Account pending admin approval" });
    }

    req.user = user;
    next();
  } catch (err) {
    console.error("Auth middleware error:", err.message);
    return res.status(500).json({ error: "Authentication failed" });
  }
}

module.exports = auth;
