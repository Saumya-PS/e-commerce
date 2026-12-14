const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
  role: {
    type: String,
    enum: ["user", "assistant", "agent", "system"],
    required: true,
  },
  senderName: String,
  content: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

const conversationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
    pendingAction: {
      type: { type: String },
      orderId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Order",
      },
      description: String,
      amount: Number, // refund amount (calculated by backend, display only)
      reason: String,
      field: String, // for edit_order
      newValue: String, // for edit_order
      route: String, // "auto" or "admin" (refund)
      otpSentTo: String, // masked email, e.g. a***@gmail.com
      otpVerified: {
        type: Boolean,
        default: false,
      },
      createdAt: Date,
    },
    status: {
      type: String,
      enum: ["active", "waiting_for_agent", "with_agent", "closed"],
      default: "active",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Conversation", conversationSchema);
