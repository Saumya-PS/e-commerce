// ==========================================
// Sensitive actions: cancel order, edit order, refund  (LEGACY chat version)
// ==========================================
// This file only remembers the "pendingAction" inside a Conversation.
// ALL rules (eligibility, OTP, refund amount) live in supportActionService.js,
// which the ai-support-service also uses through /internal/actions/*.
//
// Same 3 steps for all of them:
//   1. prepare...()       -> check rules, save "pendingAction", email an OTP
//   2. verifyPendingOtp() -> customer types the code
//   3. confirmPending()   -> customer presses Confirm; we re-check and do it
const AppError = require("../errors/AppError");
const settings = require("../config/settings");
const supportActions = require("./supportActionService");

const minutesAgo = (date) => {
  return (Date.now() - new Date(date).getTime()) / 60000;
};



// Saves what the customer must confirm. `prepared` comes from supportActions.prepare().
async function savePending(conversation, prepared) {
  conversation.pendingAction = {
    type: prepared.type,
    orderId: prepared.orderId,
    field: prepared.field,
    newValue: prepared.newValue,
    amount: prepared.amount,
    reason: prepared.reason,
    route: prepared.route,
    description: prepared.description,
    otpSentTo: prepared.otpSentTo,
    otpVerified: false,
    createdAt: new Date(),
  };
  await conversation.save();
}



async function prepareCancel({ conversation, userId, orderId }) {
  const prepared = await supportActions.prepare({
    userId,
    type: "cancel_order",
    orderId,
  });
  await savePending(conversation, prepared);

  return {
    awaitingCustomer: true,
    otpSentTo: prepared.otpSentTo,
    message:
      "Eligible. A code was emailed to the customer. Ask them to enter it and press Confirm.",
  };
}



async function prepareEdit({ conversation, userId, orderId, field, newValue }) {
  const prepared = await supportActions.prepare({
    userId,
    type: "edit_order",
    orderId,
    field,
    newValue,
  });
  await savePending(conversation, prepared);

  return {
    awaitingCustomer: true,
    otpSentTo: prepared.otpSentTo,
    message:
      "Allowed. A code was emailed to the customer. Ask them to enter it and press Confirm.",
  };
}



async function prepareRefund({ conversation, userId, orderId, reason }) {
  const prepared = await supportActions.prepare({
    userId,
    type: "refund",
    orderId,
    reason,
  });
  await savePending(conversation, prepared);

  return {
    awaitingCustomer: true,
    amount: prepared.amount,
    currency: settings.currency,
    needsAdminApproval: prepared.route === "admin",
    otpSentTo: prepared.otpSentTo,
    message:
      "Eligible. A code was emailed to the customer. Ask them to enter it and press Confirm. The system will then verify the request and send it to an employee. It is not paid by the system, so never promise the money or a date.",
  };
}



function getPending(conversation) {
  const pending = conversation.pendingAction;

  if (!pending || !pending.type) {
    throw new AppError("There is nothing waiting for your confirmation.", 400);
  }

  if (minutesAgo(pending.createdAt) > settings.pendingActionMinutes) {
    conversation.pendingAction = undefined;
    throw new AppError("That request expired. Please start again.", 410);
  }

  return pending;
}



async function verifyPendingOtp(conversation, userId, code) {
  const pending = getPending(conversation);

  await supportActions.verifyOtp({
    userId,
    type: pending.type,
    orderId: pending.orderId,
    code,
  });

  conversation.pendingAction.otpVerified = true;
  await conversation.save();
}



async function resendPendingOtp(conversation, userId) {
  const pending = getPending(conversation);
  const otpSentTo = await supportActions.resendOtp({
    userId,
    type: pending.type,
    orderId: pending.orderId,
  });

  conversation.pendingAction.otpSentTo = otpSentTo;
  conversation.pendingAction.otpVerified = false;
  await conversation.save();

  return otpSentTo;
}



async function cancelPending(conversation) {
  conversation.pendingAction = undefined;
  await conversation.save();
}



// Returns a message to show the customer.
async function confirmPending(conversation, userId) {
  const pending = getPending(conversation);

  if (!pending.otpVerified) {
    throw new AppError("Please enter the code sent to your email first.", 403);
  }

  // Copy the fields we need (pending is a Mongoose object, so we copy explicitly).
  const copy = {
    type: pending.type,
    orderId: String(pending.orderId),
    field: pending.field,
    newValue: pending.newValue,
    reason: pending.reason,
  };

  // Clear first so it can never run twice.
  conversation.pendingAction = undefined;
  await conversation.save();

  return supportActions.execute({
    userId,
    ...copy,
    conversationId: conversation._id,
  });
}



module.exports = {
  prepareCancel,
  prepareEdit,
  prepareRefund,
  verifyPendingOtp,
  resendPendingOtp,
  cancelPending,
  confirmPending,
};
