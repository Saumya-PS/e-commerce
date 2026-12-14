// Permanent record of important events (OTP, edits, refunds, approvals, handoffs).
// Never put OTP codes, passwords or card data in here.
const mongoose = require("mongoose");

const auditSchema = new mongoose.Schema(
  {
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    actorType: {
      type: String,
      enum: ["customer", "staff", "system"],
      default: "customer",
    },
    action: {
      type: String,
      required: true,
      index: true,
    },
    targetType: String, // "order", "refund", "ticket"
    targetId: {
      type: String,
      index: true,
    },
    before: mongoose.Schema.Types.Mixed,
    after: mongoose.Schema.Types.Mixed,
    details: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true }
);

module.exports = mongoose.model("AuditLog", auditSchema);
