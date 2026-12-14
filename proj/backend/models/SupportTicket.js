const mongoose = require("mongoose");

const supportTicketSchema = new mongoose.Schema(
  {
    ticketNumber: {
      type: String,
      unique: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
    },
    category: {
      type: String,
      enum: [
        "general",
        "return",
        "payment",
        "delivery",
        "damaged_product",
        "other",
      ],
      default: "general",
    },
    subject: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ["open", "assigned", "resolved"],
      default: "open",
    },
    priority: {
      type: String,
      enum: ["low", "normal", "high"],
      default: "normal",
    },
    assignedAgent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    // true = customer asked for a live chat with a person (shows in "Waiting chats")
    isChatRequest: {
      type: Boolean,
      default: false,
      index: true,
    },
    handoffReason: {
      type: String,
      default: "",
    },
    acceptedAt: Date,
    messages: [
      {
        senderRole: {
          type: String,
          enum: ["customer", "agent", "system"],
          required: true,
        },
        senderName: String,
        message: {
          type: String,
          required: true,
        },
        createdAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
  },
  { timestamps: true }
);

supportTicketSchema.pre("validate", function (next) {
  if (!this.ticketNumber) {
    this.ticketNumber = `SUP-${Date.now().toString().slice(-8)}-${Math.floor(100 + Math.random() * 900)}`;
  }
  next();
});

module.exports = mongoose.model("SupportTicket", supportTicketSchema);
