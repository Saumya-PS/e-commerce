// One-time code sent to the customer's registered email.
// We store only a HASH of the code, never the code itself.
const mongoose = require("mongoose");

const otpSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
    }, // e.g. "refund"
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    }, // code only works for this order
    codeHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    usedAt: {
      type: Date,
      default: null,
    }, // set when consumed (single use)
  },
  { timestamps: true }
);

module.exports = mongoose.model("Otp", otpSchema);
