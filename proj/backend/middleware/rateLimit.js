// Simple rate limits so nobody can spam the AI, guess OTP codes, passwords or staff PINs.
const rateLimit = require("express-rate-limit");

const make = (windowMinutes, max, message) => {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message },
  });
};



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
  loginLimiter: make(
    15,
    20,
    "Too many login attempts. Please try again in a few minutes."
  ),
  registerLimiter: make(
    60,
    20,
    "Too many sign-ups from this network. Please try again later."
  ),
  pinLimiter: make(
    15,
    10,
    "Too many activation attempts. Please try again in a few minutes."
  ),
  aiStaffLimiter: make(1, 20, "Too many AI requests. Please wait a minute."),
};
