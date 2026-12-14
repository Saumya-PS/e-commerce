// Customer-facing support endpoints (chat, OTP, confirm, handoff).
// Controllers only read the request and call services. Rules live in services/ and in the backend.
const Conversation = require("../models/Conversation");
const SupportTicket = require("../models/SupportTicket");
const AppError = require("../utils/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { requireId, cleanText, cleanClientId } = require("../utils/validate");
const { ticketView } = require("../utils/ticketView");
const { getAIReply } = require("../services/aiSupportService");
const actionService = require("../services/actionService");
const handoffService = require("../services/handoffService");
const backendClient = require("../clients/backendClient");
const { toWire, appendMessage } = require("../services/messageService");

// The customer ID ALWAYS comes from the verified login token.
function me(req) {
  return req.currentUser._id;
}



// What the frontend is allowed to see about a pending action.
function pendingView(conversation) {
  const pending = conversation.pendingAction;

  if (!pending || !pending.type) {
    return null;
  }

  return {
    type: pending.type,
    description: pending.description,
    orderId: pending.orderId,
    amount: pending.amount,
    route: pending.route,
    otpSentTo: pending.otpSentTo,
    otpVerified: Boolean(pending.otpVerified),
  };
}



async function findConversation(req, { createIfMissing = false } = {}) {
  const id = req.body.conversationId || req.params.id;
  let conversation = null;

  if (id) {
    requireId(id, "conversation id");
    // Must belong to this user: other people's chats are never found.
    conversation = await Conversation.findOne({
      _id: id,
      user: me(req),
    });
  }

  // A closed chat is never reused: a new one starts.
  if (conversation && conversation.status === "closed") {
    conversation = null;
  }

  if (!conversation && createIfMissing) {
    conversation = await Conversation.create({ user: me(req) });
  }

  if (!conversation) {
    throw new AppError("Conversation not found.", 404);
  }

  return conversation;
}



const chat = asyncHandler(async (req, res) => {
  const message = cleanText(req.body.message, 2000, "Message");
  const clientId = cleanClientId(req.body.clientId);
  const conversation = await findConversation(req, { createIfMissing: true });

  // A human is involved: pass the message to them, the AI stays quiet.
  if (["waiting_for_agent", "with_agent"].includes(conversation.status)) {
    const saved = await handoffService.customerMessage(
      conversation,
      me(req),
      message,
      clientId
    );

    return res.json({
      conversationId: conversation._id,
      reply: null,
      duplicate: !saved.added,
      status: conversation.status,
      pendingAction: null,
    });
  }

  const saved = await appendMessage(conversation._id, {
    role: "user",
    content: message,
    clientId,
  });

  // The same message arrived twice: do NOT ask the AI again.
  if (!saved.added) {
    return res.json({
      conversationId: conversation._id,
      reply: null,
      duplicate: true,
      status: conversation.status,
      pendingAction: pendingView(conversation),
    });
  }

  // Reload so the AI sees the history including the new message.
  const loaded = await Conversation.findById(conversation._id);

  const result = await getAIReply({
    message,
    conversation: loaded,
    user: req.currentUser,
    token: req.token,
  });

  await appendMessage(conversation._id, {
    role: "assistant",
    content: result.reply,
  });

  // Tools may have changed the conversation (pendingAction / status), so reload it.
  const fresh = await Conversation.findById(conversation._id);

  const handedOff = (result.toolResults || []).find((item) => {
    return item.result && item.result.handedOff;
  });

  res.json({
    conversationId: fresh._id,
    reply: result.reply,
    fallback: Boolean(result.fallback),
    pendingAction: pendingView(fresh),
    ticketNumber: handedOff ? handedOff.result.ticketNumber : null,
    status: fresh.status,
  });
});

// Loads the chat history (after a page refresh and after a reconnect).
const getConversation = asyncHandler(async (req, res) => {
  const conversation = await findConversation(req);

  const ticket = await SupportTicket.findOne({
    conversation: conversation._id,
    status: { $in: ["open", "assigned"] },
  });

  res.json({
    conversationId: conversation._id,
    status: conversation.status,
    pendingAction: pendingView(conversation),
    ticketNumber: ticket ? ticket.ticketNumber : null,
    agentName:
      ticket && ticket.assignedAgentName ? ticket.assignedAgentName : null,
    messages: conversation.messages.slice(-100).map(toWire),
  });
});

const handoff = asyncHandler(async (req, res) => {
  const conversation = await findConversation(req, { createIfMissing: true });

  const lastUserMessage = [...conversation.messages].reverse().find((item) => {
    return item.role === "user";
  });

  const ticket = await handoffService.createChatRequest({
    customer: req.currentUser,
    conversation,
    reason: lastUserMessage
      ? lastUserMessage.content
      : "Customer asked for a human agent.",
  });

  res.status(201).json({
    conversationId: conversation._id,
    ticketNumber: ticket.ticketNumber,
    message: `Your request is in the queue (ticket ${ticket.ticketNumber}). An employee will join this chat soon.`,
  });
});

const verifyOtp = asyncHandler(async (req, res) => {
  const conversation = await findConversation(req);

  await actionService.verifyPendingOtp(conversation, req.token, req.body.code);

  res.json({
    message: "Code verified. Please press Confirm to continue.",
    pendingAction: pendingView(conversation),
  });
});

const resendOtp = asyncHandler(async (req, res) => {
  const conversation = await findConversation(req);
  const sentTo = await actionService.resendPendingOtp(conversation, req.token);

  res.json({
    message: `A new code was sent to ${sentTo}.`,
    pendingAction: pendingView(conversation),
  });
});

const confirm = asyncHandler(async (req, res) => {
  const conversation = await findConversation(req);

  if (req.body.confirm !== true) {
    await actionService.cancelPending(conversation);
    return res.json({ message: "Okay, nothing was changed." });
  }

  const message = await actionService.confirmPending(conversation, req.token);

  await appendMessage(conversation._id, {
    role: "assistant",
    content: message,
  });

  res.json({ message });
});

const myTickets = asyncHandler(async (req, res) => {
  const tickets = await SupportTicket.find({ user: me(req) })
    .sort({ createdAt: -1 })
    .limit(30)
    .select(
      "ticketNumber category subject status priority createdAt updatedAt"
    );

  res.json(tickets);
});

// Refund list comes from the backend (refunds are not stored here).
const myRefunds = asyncHandler(async (req, res) => {
  const refunds = await backendClient.getMyRefunds(req.token);

  res.json(
    refunds.map((refund, index) => {
      return {
        _id: `${refund.orderRef}-${index}`,
        order: refund.orderRef,
        amount: refund.amount,
        currency: "INR",
        status: refund.status,
        decisionReason: refund.decisionReason,
      };
    })
  );
});

const getTicket = asyncHandler(async (req, res) => {
  requireId(req.params.id, "ticket id");

  const user = req.currentUser;
  const isStaff = user.isAdmin || user.isAgent;
  const filter = isStaff
    ? { _id: req.params.id }
    : {
        _id: req.params.id,
        user: me(req),
      };

  const ticket = await SupportTicket.findOne(filter);

  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }

  res.json(ticketView(ticket));
});

module.exports = {
  chat,
  getConversation,
  handoff,
  verifyOtp,
  resendOtp,
  confirm,
  myTickets,
  myRefunds,
  getTicket,
};
