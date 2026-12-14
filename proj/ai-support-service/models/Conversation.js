// One chat between a customer, the AI and (maybe) a human agent.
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
  // Sent by the browser. Used to ignore the same message if it arrives twice.
  clientId: String,
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

const conversationSchema = new mongoose.Schema(
  {
    // The customer's id in the main shop database (just an id, no shared collection).
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
    pendingAction: {
      type: { type: String },
      orderId: String,
      description: String,
      amount: Number, // refund amount (calculated by the backend, display only)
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
