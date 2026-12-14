// ==========================================
// Central settings for the AI support features
// ==========================================
// ALL business rules live here (NOT in the AI prompt).
// Change a number here or in .env and the whole app follows.

const num = (value, fallback) => {
  return value !== undefined && value !== "" && !isNaN(Number(value))
    ? Number(value)
    : fallback;
};



module.exports = {
  currency: process.env.CURRENCY || "INR",

  refund: {
    // Refunds up to this amount can be paid automatically (after OTP + all checks).
    // Refunds ABOVE this amount need TWO different admins to approve.
    secondApprovalLimit: num(process.env.REFUND_SECOND_APPROVAL_LIMIT, 10000),
    // Order statuses that can be refunded.
    eligibleStatuses: ["delivered", "cancelled"],
    // Payment states that can be refunded.
    eligiblePaymentStatuses: ["paid"],
    // If a customer already had this many refunds in 30 days -> admin must review.
    maxRefundsPer30DaysBeforeReview: 3,
    // Orders older than this many days are flagged for admin review.
    oldOrderDays: 30,
  },

  order: {
    cancellableStatuses: ["placed"],
    editableStatuses: ["placed"],
    // The ONLY fields the AI may change on an order.
    editableFields: ["shippingAddress", "note"],
    maxFieldLength: 300,
  },

  // Staff invitations (admin creates an invite with an employee ID + 4-digit PIN, staff activates with both).
  staffInvite: {
    pinLength: 4,
    expiresHours: num(process.env.STAFF_PIN_EXPIRES_HOURS, 24),
    maxPinAttempts: 5,
    pinSecret:
      process.env.PIN_SECRET ||
      process.env.OTP_SECRET ||
      "dev-pin-secret-change-me",
  },

  // Login protection: lock an account for a while after repeated wrong passwords.
  login: {
    maxFailures: 5,
    lockMinutes: 15,
  },

  // AI-assisted refund verification (staff dashboard).
  verification: {
    // Refunds at or above this amount need a completed verification before an admin can approve.
    fullCheckThreshold: num(process.env.REFUND_VERIFY_THRESHOLD, 10000),
    // This many cancelled orders in 30 days is treated as a risk indicator.
    cancellationsWarnCount: 3,
  },

  // Live chat: how long a disconnected agent may stay away before the chat returns to the queue.
  socket: {
    agentGraceSeconds: num(process.env.AGENT_RECONNECT_GRACE_SECONDS, 60),
    messagesPer10Seconds: 20,
  },

  otp: {
    secret: process.env.OTP_SECRET || "dev-otp-secret-change-me",
    expiresMinutes: 5,
    maxAttempts: 5,
    maxSendsPer15Min: 3,
    // After the code is verified, the customer has this long to press Confirm.
    verifiedWindowMinutes: 10,
  },

  // Actions that need OTP + customer confirmation.
  sensitiveActions: ["cancel_order", "edit_order", "refund"],

  // A prepared action is forgotten after this many minutes.
  pendingActionMinutes: 15,
};
