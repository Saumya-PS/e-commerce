// A support ticket (return request or live-chat request).
// This service cannot read the shop's users, so the customer's and agent's names
// are saved on the ticket when it is created ("snapshot" fields).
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
      required: true,
      index: true,
    },
    customerName: {
      type: String,
      default: "Customer",
    },
    customerEmail: {
      type: String,
      default: "",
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
      default: null,
    },
    assignedAgentName: {
      type: String,
      default: "",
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
    const time = Date.now().toString().slice(-8);
    const random = Math.floor(100 + Math.random() * 900);
    this.ticketNumber = `SUP-${time}-${random}`;
  }

  next();
});

module.exports = mongoose.model("SupportTicket", supportTicketSchema);
