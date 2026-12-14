// A record of every tool the AI used (for staff to review).
const mongoose = require("mongoose");

const supportActionLogSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
    },
    action: {
      type: String,
      required: true,
    },
    success: {
      type: Boolean,
      default: false,
    },
    summary: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("SupportActionLog", supportActionLogSchema);
