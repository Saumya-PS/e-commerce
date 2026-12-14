// An invitation for a new staff member. The admin sees the PIN ONCE when creating it.
// Only a hash of the PIN is stored.
const mongoose = require("mongoose");

const inviteSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    employeeId: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    }, // roll number given by the admin
    pinHash: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "used", "revoked", "expired", "locked"],
      default: "pending",
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    usedAt: Date,
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    }, // the account created by this invite
  },
  { timestamps: true }
);

module.exports = mongoose.model("StaffInvite", inviteSchema);
