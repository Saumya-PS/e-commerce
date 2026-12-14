// ==========================================
// Refund service - ALL refund rules live here
// ==========================================
// The AI can never choose an amount. The amount is always:
//   order.totalAmount - order.refundedAmount   (from our database)
// THIS APP NEVER PAYS A REFUND. It only verifies the request (GREEN / RED by backend code)
// and puts it in the admin list. An admin approves it, pays the customer OUTSIDE the app,
// then presses "Mark as refunded" so the order balance is updated.
const Order = require("../models/Order");
const RefundRequest = require("../models/RefundRequest");
const AppError = require("../errors/AppError");
const settings = require("../config/settings");
const { round2, requireId, cleanText } = require("../utils/validate");
const { audit } = require("./auditService");
const {
  requiresVerification,
  verifyRefund,
} = require("./refundVerificationService");

const DAY = 24 * 60 * 60 * 1000;

// Every refund is handled by an admin (nothing is paid automatically).
function decideRoute() {
  return "admin";
}



// Pure function: how many admins must approve?
function approvalsNeeded(amount, limit = settings.refund.secondApprovalLimit) {
  return amount > limit ? 2 : 1;
}



// Runs every safety check. Throws AppError if the refund is not allowed.
async function runRefundChecks(userId, orderId) {
  requireId(orderId, "order id");
  const order = await Order.findOne({
    _id: orderId,
    user: userId,
  });
  if (!order) {
    throw new AppError("I could not find that order in your account.", 404);
  }

  const amount = round2(order.totalAmount - (order.refundedAmount || 0));
  const pending = await RefundRequest.findOne({
    order: order._id,
    status: { $in: ["pending_admin", "approved"] },
  });

  const checks = [
    {
      name: "Order belongs to customer",
      passed: true,
      detail: "Ownership confirmed from login token",
    },
    {
      name: "Order status eligible",
      passed: settings.refund.eligibleStatuses.includes(
        String(order.status).toLowerCase()
      ),
      detail: `Status: ${order.status}`,
    },
    {
      name: "Payment state eligible",
      passed: settings.refund.eligiblePaymentStatuses.includes(
        order.paymentStatus
      ),
      detail: `Payment: ${order.paymentStatus}`,
    },
    {
      name: "Refundable balance left",
      passed: amount > 0,
      detail: `Balance: ${amount}`,
    },
    {
      name: "No refund already in progress",
      passed: !pending,
      detail: pending ? `Existing request ${pending._id}` : "None",
    },
  ];
  const failed = checks.filter((c) => {
    return !c.passed;
  });
  if (failed.length) {
    throw new AppError(
      `This order is not eligible for a refund (${failed
        .map((c) => {
          return c.name;
        })
        .join(", ")}).`,
      409
    );
  }

  // Risk flags don't block the refund, they send it to an admin.
  const riskFlags = [];
  const recent = await RefundRequest.countDocuments({
    user: userId,
    status: { $in: ["pending_admin", "approved", "paid"] },
    createdAt: { $gt: new Date(Date.now() - 30 * DAY) },
  });
  if (recent >= settings.refund.maxRefundsPer30DaysBeforeReview) {
    riskFlags.push("many_recent_refunds");
  }
  if (
    Date.now() - new Date(order.createdAt).getTime() >
    settings.refund.oldOrderDays * DAY
  ) {
    riskFlags.push("old_order");
  }

  return {
    order,
    amount,
    checks,
    riskFlags,
    route: decideRoute(amount, riskFlags),
  };
}



// Tell the AI/customer what WOULD happen (used when preparing).
async function previewRefund(userId, orderId) {
  const { amount, route } = await runRefundChecks(userId, orderId);
  return {
    amount,
    route,
  };
}



// Creates the refund request. Call only after OTP is verified + customer confirmed.
async function submitRefund({
  userId,
  orderId,
  reason,
  otpVerifiedAt,
  conversationId,
}) {
  const text = cleanText(reason, 1000, "Refund reason");
  const { order, amount, checks, riskFlags, route } = await runRefundChecks(
    userId,
    orderId
  );

  let refund;
  try {
    refund = await RefundRequest.create({
      user: userId,
      order: order._id,
      conversation: conversationId,
      amount,
      currency: settings.currency,
      reason: text,
      route,
      checks,
      riskFlags,
      otpVerifiedAt,
      priority:
        riskFlags.length || amount > settings.refund.secondApprovalLimit
          ? "high"
          : "normal",
      status: "pending_admin",
      approvalsNeeded: approvalsNeeded(amount),
      // Same order + same balance => same key => duplicates are rejected by MongoDB.
      idempotencyKey: `refund:${order._id}:${Math.round(amount * 100)}`,
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError(
        "A refund for this order is already in progress or was already issued.",
        409
      );
    }
    throw err;
  }
  await audit({
    actor: userId,
    action: "refund_requested",
    targetType: "refund",
    targetId: refund._id,
    after: {
      amount,
      route,
      riskFlags,
      orderId: order._id,
    },
  });

  // Backend code checks credentials + eligibility now, so the admin list shows GREEN or RED at once.
  // If this step fails the request still exists and staff can press "Verify" later.
  try {
    await verifyRefund(refund._id, null);
  } catch (error) {
    console.error("Automatic refund verification failed:", error.message);
  }
  return {
    refund,
    message: `Your refund request for ${settings.currency} ${amount} was checked and sent to our team. Request ID: ${refund._id}. Nothing has been refunded yet. An employee will review it and you can follow it under "My refunds".`,
  };
}



// Admin approves or rejects a pending refund.
async function adminDecision({ refundId, admin, approve, reason }) {
  requireId(refundId, "refund id");
  const text = cleanText(reason, 500, "Reason");
  const refund = await RefundRequest.findById(refundId);
  if (!refund) {
    throw new AppError("Refund request not found.", 404);
  }
  if (refund.status !== "pending_admin") {
    throw new AppError(`This request is already ${refund.status}.`, 409);
  }

  if (!approve) {
    Object.assign(refund, {
      status: "rejected",
      decidedBy: admin._id,
      decisionReason: text,
      decidedAt: new Date(),
    });
    refund.idempotencyKey = `${refund.idempotencyKey}:rejected:${Date.now()}`;
    await refund.save();
    await audit({
      actor: admin._id,
      actorType: "staff",
      action: "refund_rejected",
      targetType: "refund",
      targetId: refund._id,
      details: { reason: text },
    });
    return {
      refund,
      message: "Refund rejected.",
    };
  }

  if (String(refund.user) === String(admin._id)) {
    throw new AppError("You cannot approve your own refund request.", 403);
  }
  // Big refunds must be checked by staff (GREEN/RED report) before an admin can approve them.
  if (requiresVerification(refund)) {
    throw new AppError(
      "This refund must be verified by staff before it can be approved. Ask staff to run the verification.",
      409
    );
  }
  if (
    refund.approvals.some((a) => {
      return String(a.admin) === String(admin._id);
    })
  ) {
    throw new AppError(
      "You have already approved this request. A different admin must give the second approval.",
      409
    );
  }

  refund.approvals.push({
    admin: admin._id,
    reason: text,
    at: new Date(),
  });
  await audit({
    actor: admin._id,
    actorType: "staff",
    action: "refund_approval_given",
    targetType: "refund",
    targetId: refund._id,
    details: {
      reason: text,
      count: refund.approvals.length,
      needed: refund.approvalsNeeded,
    },
  });
  if (refund.approvals.length < refund.approvalsNeeded) {
    await refund.save();
    return {
      refund,
      message: `Approval ${refund.approvals.length} of ${refund.approvalsNeeded} recorded. Another admin must approve too.`,
    };
  }

  // Re-check the order: it may have changed since the customer asked.
  const order = await Order.findById(refund.order);
  const balance = order
    ? round2(order.totalAmount - (order.refundedAmount || 0))
    : 0;
  if (!order || balance !== refund.amount || order.paymentStatus !== "paid") {
    throw new AppError(
      "The order changed since this request was made. Please reject it and ask the customer to try again.",
      409
    );
  }

  // Only one admin request can move the status to "approved".
  const claimed = await RefundRequest.findOneAndUpdate(
    {
      _id: refund._id,
      status: "pending_admin",
    },
    {
      status: "approved",
      decidedBy: admin._id,
      decisionReason: text,
      decidedAt: new Date(),
      approvals: refund.approvals,
    },
    { new: true }
  );
  if (!claimed) {
    throw new AppError("This request was just handled by someone else.", 409);
  }
  await audit({
    actor: admin._id,
    actorType: "staff",
    action: "refund_approved",
    targetType: "refund",
    targetId: refund._id,
    details: { reason: text },
  });
  return {
    refund: claimed,
    message:
      'Refund approved. Pay the customer outside this app, then press "Mark as refunded".',
  };
}



// Admin pressed "Mark as refunded": they paid the customer outside the app.
async function markRefunded({ refundId, admin, note }) {
  requireId(refundId, "refund id");
  const text = cleanText(note, 300, "Payment note (how and when you paid)");
  const refund = await RefundRequest.findOneAndUpdate(
    {
      _id: refundId,
      status: "approved",
    },
    {
      status: "paid",
      paidAt: new Date(),
      payoutNote: text,
      payoutBy: admin._id,
    },
    { new: true }
  );
  if (!refund) {
    throw new AppError(
      "Only an approved refund that is not yet marked refunded can be updated.",
      409
    );
  }
  await Order.updateOne(
    { _id: refund.order },
    {
      $inc: { refundedAmount: refund.amount },
      $set: { paymentStatus: "refunded" },
    }
  );
  await audit({
    actor: admin._id,
    actorType: "staff",
    action: "refund_marked_refunded",
    targetType: "refund",
    targetId: refund._id,
    details: {
      note: text,
      amount: refund.amount,
    },
  });
  return {
    refund,
    message: "Marked as refunded.",
  };
}



module.exports = {
  decideRoute,
  approvalsNeeded,
  runRefundChecks,
  previewRefund,
  submitRefund,
  adminDecision,
  markRefunded,
};
