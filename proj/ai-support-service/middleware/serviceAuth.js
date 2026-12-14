// ==========================================
// Protects this service's /internal/* API
// ==========================================
// Only the main backend may call it, with the secret key AI_INTERNAL_KEY
// in the "x-service-key" header. Compared in constant time.
const crypto = require("crypto");
const AppError = require("../utils/AppError");

const MIN_KEY_LENGTH = 24;

function sameKey(received, expected) {
  const a = Buffer.from(String(received || ""));
  const b = Buffer.from(String(expected || ""));

  if (a.length !== b.length) {
    return false;
  }

  return crypto.timingSafeEqual(a, b);
}



function serviceAuth(req, res, next) {
  const expected = process.env.AI_INTERNAL_KEY;

  // A missing key keeps the internal API CLOSED.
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
