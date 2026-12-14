// Simple rate limits so nobody can spam the AI or guess OTP codes.
const rateLimit = require("express-rate-limit");

function make(windowMinutes, max, message) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message },
  });
}



module.exports = {
  chatLimiter: make(
    1,
    30,
    "You are sending messages too fast. Please wait a minute."
  ),
  otpLimiter: make(
    10,
    15,
    "Too many code attempts. Please wait a few minutes."
  ),
  aiStaffLimiter: make(1, 20, "Too many AI requests. Please wait a minute."),
};
