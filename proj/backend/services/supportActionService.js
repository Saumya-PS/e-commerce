// ==========================================
// Support actions (stateless version)
// ==========================================
// Cancel order, edit order and refund all follow the same 3 steps:
//   1. prepare()    -> check the rules, email an OTP code to the customer
//   2. verifyOtp()  -> the customer types the code
//   3. execute()    -> the customer pressed Confirm: re-check and do it
//
// This file keeps NO chat state. The caller (old actionService.js or the
// ai-support-service through /internal/actions/*) remembers what is pending.
// ALL business rules are still checked here, in the backend.
const AppError = require("../errors/AppError");
const settings = require("../config/settings");
const orderService = require("./orderService");
const refundService = require("./refundService");
const otpService = require("./otpService");
const { cleanText } = require("../utils/validate");
const { shortRef } = require("../utils/orderSummary");

const TYPES = ["cancel_order", "edit_order", "refund"];

function requireType(type) {
  if (!TYPES.includes(type)) {
    throw new AppError("Unknown action.", 400);
  }
}



// Step 1: check the rules and send the OTP. Returns what the chat must remember.
async function prepare({ userId, type, orderId, field, newValue, reason }) {
  requireType(type);

  if (type === "cancel_order") {
    const order = await orderService.checkCancel(userId, orderId);
    const otpSentTo = await otpService.sendOtp({
      userId,
      action: type,
      orderId: order._id,
    });

    return {
      type,
      orderId: String(order._id),
      description: `Cancel order ${shortRef(order._id)}`,
      otpSentTo,
    };
  }

  if (type === "edit_order") {
    const check = await orderService.checkEdit(
      userId,
      orderId,
      field,
      newValue
    );
    const otpSentTo = await otpService.sendOtp({
      userId,
      action: type,
      orderId: check.order._id,
    });

    return {
      type,
      orderId: String(check.order._id),
      field,
      newValue: check.value,
      description: `Change ${field} of order ${shortRef(check.order._id)} to: ${check.value}`,
      otpSentTo,
    };
  }

  // type === "refund": the amount ALWAYS comes from the database, never from the AI.
  const text = cleanText(reason, 1000, "Refund reason");
  const preview = await refundService.previewRefund(userId, orderId);
  const otpSentTo = await otpService.sendOtp({
    userId,
    action: type,
    orderId,
  });
  const adminNote = preview.route === "admin" ? " (needs admin approval)" : "";

  return {
    type,
    orderId: String(orderId),
    amount: preview.amount,
    currency: settings.currency,
    route: preview.route,
    reason: text,
    description: `Refund ${settings.currency} ${preview.amount} for order ${shortRef(orderId)}${adminNote}`,
    otpSentTo,
  };
}



// Step 2: check the code the customer typed.
async function verifyOtp({ userId, type, orderId, code }) {
  requireType(type);
  await otpService.verifyOtp({
    userId,
    action: type,
    orderId,
    code,
  });
}



// Send the code again. Returns the masked email.
async function resendOtp({ userId, type, orderId }) {
  requireType(type);
  return otpService.sendOtp({
    userId,
    action: type,
    orderId,
  });
}



// Step 3: the customer pressed Confirm. Returns a message for the customer.
async function execute({
  userId,
  type,
  orderId,
  field,
  newValue,
  reason,
  conversationId,
}) {
  requireType(type);

  // Uses up the verified code. Only one request can ever win this.
  const otpVerifiedAt = await otpService.consumeVerifiedOtp({
    userId,
    action: type,
    orderId,
  });

  if (type === "cancel_order") {
    const order = await orderService.cancelOrder(userId, orderId);
    return `Your order ${shortRef(order._id)} has been cancelled.`;
  }

  if (type === "edit_order") {
    const order = await orderService.editOrder(
      userId,
      orderId,
      field,
      newValue
    );
    return `Done. ${field} of order ${shortRef(order._id)} was updated.`;
  }

  const result = await refundService.submitRefund({
    userId,
    orderId,
    reason,
    otpVerifiedAt,
    conversationId,
  });

  return result.message;
}



module.exports = {
  TYPES,
  prepare,
  verifyOtp,
  resendOtp,
  execute,
};
