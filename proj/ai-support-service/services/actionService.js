// ==========================================
// Sensitive actions: cancel order, edit order, refund
// ==========================================
// This file only remembers the "pendingAction" inside the Conversation.
// EVERY rule (eligibility, OTP, refund amount, audit) runs in the BACKEND
// through backendClient. The customer's own token is forwarded each time.
//
// Same 3 steps for all of them:
//   1. prepare...()       -> backend checks rules + emails an OTP; we save "pendingAction"
//   2. verifyPendingOtp() -> customer types the code (backend verifies it)
//   3. confirmPending()   -> customer presses Confirm; backend re-checks and does it
const AppError = require("../utils/AppError");
const settings = require("../config/settings");
const backendClient = require("../clients/backendClient");

function minutesAgo(date) {
  return (Date.now() - new Date(date).getTime()) / 60000;
}



// Saves what the customer must confirm. `prepared` is the backend's answer.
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



// type: "cancel_order" | "edit_order" | "refund". `orderRef` may be a short reference.
async function prepare({
  conversation,
  token,
  type,
  orderRef,
  field,
  newValue,
  reason,
}) {
  const prepared = await backendClient.prepareAction(token, {
    type,
    orderRef,
    field,
    newValue,
    reason,
  });

  await savePending(conversation, prepared);

  return prepared;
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



async function verifyPendingOtp(conversation, token, code) {
  const pending = getPending(conversation);

  await backendClient.verifyActionOtp(token, {
    type: pending.type,
    orderId: pending.orderId,
    code,
  });

  conversation.pendingAction.otpVerified = true;
  await conversation.save();
}



async function resendPendingOtp(conversation, token) {
  const pending = getPending(conversation);

  const result = await backendClient.resendActionOtp(token, {
    type: pending.type,
    orderId: pending.orderId,
  });

  conversation.pendingAction.otpSentTo = result.otpSentTo;
  conversation.pendingAction.otpVerified = false;
  await conversation.save();

  return result.otpSentTo;
}



async function cancelPending(conversation) {
  conversation.pendingAction = undefined;
  await conversation.save();
}



// Returns a message to show the customer.
async function confirmPending(conversation, token) {
  const pending = getPending(conversation);

  if (!pending.otpVerified) {
    throw new AppError("Please enter the code sent to your email first.", 403);
  }

  // Copy the fields we need (pending is a Mongoose object, so we copy explicitly).
  const body = {
    type: pending.type,
    orderId: pending.orderId,
    field: pending.field,
    newValue: pending.newValue,
    reason: pending.reason,
    conversationId: String(conversation._id),
  };

  // Clear first so it can never run twice.
  conversation.pendingAction = undefined;
  await conversation.save();

  const result = await backendClient.executeAction(token, body);

  return result.message;
}



module.exports = {
  prepare,
  verifyPendingOtp,
  resendPendingOtp,
  cancelPending,
  confirmPending,
};
