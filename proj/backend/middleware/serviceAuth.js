// ==========================================
// Service-to-service authentication
// ==========================================
// Only the ai-support-service may call /internal/*.
// It must send the secret key in the "x-service-key" header.
// The key lives ONLY in environment variables (BACKEND_INTERNAL_KEY).
//
// For user actions the AI service ALSO forwards the customer's own JWT in the
// normal "Authorization: Bearer ..." header. The routes then run the existing
// verifyToken middleware, so the AI service can only act as a user whose valid
// token it was given.
const crypto = require("crypto");
const AppError = require("../errors/AppError");

const MIN_KEY_LENGTH = 24;

// Compares two strings in constant time (so the key cannot be guessed by timing).
function sameKey(received, expected) {
  const a = Buffer.from(String(received || ""));
  const b = Buffer.from(String(expected || ""));

  if (a.length !== b.length) {
    return false;
  }

  return crypto.timingSafeEqual(a, b);
}



function serviceAuth(req, res, next) {
  const expected = process.env.BACKEND_INTERNAL_KEY;

  // If the key is missing, the internal API stays CLOSED (never open by mistake).
  if (!expected || expected.length < MIN_KEY_LENGTH) {
    return next(new AppError("Internal API is not configured.", 503));
  }

  if (!sameKey(req.headers["x-service-key"], expected)) {
    return next(new AppError("Invalid service key.", 401));
  }

  next();
}



module.exports = {
  serviceAuth,
  sameKey,
};
