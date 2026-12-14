// A refund REQUEST. The app verifies it (GREEN/RED) and an admin handles the payout outside the app.
const mongoose = require("mongoose");

const refundSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      index: true,
    },
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
    },
    amount: {
      type: Number,
      required: true,
    }, // calculated by the BACKEND only
    currency: {
      type: String,
      default: "INR",
    },
    reason: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      // pending_admin -> approved -> paid (paid = admin marked it refunded). "processing" / "failed" only exist in old data.
      enum: [
        "pending_admin",
        "approved",
        "processing",
        "paid",
        "rejected",
        "failed",
      ],
      default: "pending_admin",
      index: true,
    },
    route: {
      type: String,
      enum: ["auto", "admin"],
      default: "admin",
    },
    priority: {
      type: String,
      enum: ["normal", "high"],
      default: "normal",
    },
    otpVerifiedAt: { type: Date }, // shown on the admin dashboard
    checks: [
      {
        name: String,
        passed: Boolean,
        detail: String,
      },
    ],
    riskFlags: [String],
    // Unique key stops the same refund being created twice.
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
    },
    approvals: [
      {
        admin: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
        },
        reason: String,
        at: Date,
      },
    ],
    approvalsNeeded: {
      type: Number,
      default: 1,
    },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    decisionReason: String,
    decidedAt: Date,
    // Result of the automatic check (and of staff "Verify"). The CHECKS are done by backend code;
    // the AI only writes the plain-language explanation.
    verification: {
      result: {
        type: String,
        enum: ["GREEN", "RED"],
      },
      checks: [
        {
          key: String,
          name: String,
          passed: Boolean,
          detail: String,
        },
      ],
      reasons: [String],
      amountChecked: Number,
      fullCheck: Boolean, // true when amount >= threshold
      explanation: String,
      explanationSource: {
        type: String,
        enum: ["ai", "basic"],
      },
      verifiedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
      verifiedAt: Date,
    },
    paidAt: Date, // when an admin marked it refunded
    payoutNote: String, // admin's note: how / when the customer was paid
    payoutBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("RefundRequest", refundSchema);
