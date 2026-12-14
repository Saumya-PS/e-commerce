// ==========================================
// OTP (one-time code) service
// ==========================================
// Rules: sent ONLY to the email saved on the account, stored as a hash,
// expires in 5 min, max 5 wrong tries, max 3 sends per 15 min,
// single use, and tied to user + action + order.
const crypto = require("crypto");
const Otp = require("../models/Otp");
const User = require("../models/User");
const AppError = require("../errors/AppError");
const settings = require("../config/settings");
const { sendEmail } = require("./notificationService");
const { maskEmail } = require("../utils/validate");
const { audit } = require("./auditService");

const minutes = (n) => {
  return n * 60 * 1000;
};



const hashCode = (code) => {
  return crypto
    .createHmac("sha256", settings.otp.secret)
    .update(String(code))
    .digest("hex");
};



function sameHash(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}



// Send a new code. Old unused codes for the same user/action/order stop working.
async function sendOtp({ userId, action, orderId = null }) {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError("User not found.", 404);
  }

  const recent = await Otp.countDocuments({
    user: userId,
    createdAt: { $gt: new Date(Date.now() - minutes(15)) },
  });
  if (recent >= settings.otp.maxSendsPer15Min) {
    throw new AppError(
      "Too many codes requested. Please wait a few minutes.",
      429
    );
  }

  await Otp.updateMany(
    {
      user: userId,
      action,
      order: orderId,
      usedAt: null,
    },
    { usedAt: new Date() }
  );

  const code = String(crypto.randomInt(100000, 1000000));
  await Otp.create({
    user: userId,
    action,
    order: orderId,
    codeHash: hashCode(code),
    expiresAt: new Date(Date.now() + minutes(settings.otp.expiresMinutes)),
  });

  // The destination comes from the database, never from the request.
  await sendEmail(
    user.email,
    "Your verification code",
    `Your code is ${code}. It expires in ${settings.otp.expiresMinutes} minutes. Never share it with anyone.`
  );
  await audit({
    actor: userId,
    action: "otp_sent",
    targetType: "order",
    targetId: orderId,
    details: { action },
  });
  return maskEmail(user.email);
}



// Check the code the customer typed.
async function verifyOtp({ userId, action, orderId = null, code }) {
  const otp = await Otp.findOne({
    user: userId,
    action,
    order: orderId,
    usedAt: null,
  }).sort({ createdAt: -1 });
  if (!otp) {
    throw new AppError("No active code. Please request a new one.", 400);
  }
  if (otp.verifiedAt) {
    return otp.verifiedAt;
  }
  if (otp.expiresAt < new Date()) {
    throw new AppError("This code has expired. Please request a new one.", 400);
  }

  // Count the attempt first (atomic) so parallel guesses can't bypass the limit.
  const counted = await Otp.findOneAndUpdate(
    {
      _id: otp._id,
      verifiedAt: null,
      usedAt: null,
      attempts: { $lt: settings.otp.maxAttempts },
    },
    { $inc: { attempts: 1 } },
    { new: true }
  );
  if (!counted) {
    throw new AppError(
      "Too many wrong attempts. Please request a new code.",
      429
    );
  }

  if (!sameHash(counted.codeHash, hashCode(String(code || "").trim()))) {
    await audit({
      actor: userId,
      action: "otp_failed",
      targetType: "order",
      targetId: orderId,
      details: { action },
    });
    throw new AppError(
      `Wrong code. ${settings.otp.maxAttempts - counted.attempts} attempt(s) left.`,
      400
    );
  }
  counted.verifiedAt = new Date();
  await counted.save();
  await audit({
    actor: userId,
    action: "otp_verified",
    targetType: "order",
    targetId: orderId,
    details: { action },
  });
  return counted.verifiedAt;
}



// Use up a verified code. Only one request can ever win this.
async function consumeVerifiedOtp({ userId, action, orderId = null }) {
  const otp = await Otp.findOneAndUpdate(
    {
      user: userId,
      action,
      order: orderId,
      usedAt: null,
      verifiedAt: {
        $gt: new Date(Date.now() - minutes(settings.otp.verifiedWindowMinutes)),
      },
    },
    { usedAt: new Date() },
    { new: true }
  );
  if (!otp) {
    throw new AppError("Please verify the code sent to your email first.", 403);
  }
  return otp.verifiedAt;
}



module.exports = {
  sendOtp,
  verifyOtp,
  consumeVerifiedOtp,
  hashCode,
};
