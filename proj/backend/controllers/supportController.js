// Customer-facing support endpoints (chat, OTP, confirm, handoff).
// Controllers only read the request and call services. Rules live in services/.
const Conversation = require("../models/Conversation");
const SupportTicket = require("../models/SupportTicket");
const RefundRequest = require("../models/RefundRequest");
const User = require("../models/User");
const AppError = require("../errors/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { requireId, cleanText } = require("../utils/validate");
const { getAIReply } = require("../services/aiSupportService");
const actionService = require("../services/actionService");
const handoffService = require("../services/handoffService");

// The customer ID ALWAYS comes from the login token.
const me = (req) => {
  return req.user.userId;
};



// What the frontend is allowed to see about a pending action.
function pendingView(conversation) {
  const p = conversation.pendingAction;
  if (!p || !p.type) {
    return null;
  }
  return {
    type: p.type,
    description: p.description,
    orderId: p.orderId,
    amount: p.amount,
    route: p.route,
    otpSentTo: p.otpSentTo,
    otpVerified: Boolean(p.otpVerified),
  };
}



async function findConversation(req, { createIfMissing = false } = {}) {
  const id = req.body.conversationId || req.params.id;
  let conversation = null;
  if (id) {
    requireId(id, "conversation id");
    conversation = await Conversation.findOne({
      _id: id,
      user: me(req),
    }); // must belong to this user
  }
  if (conversation && conversation.status === "closed") {
    conversation = null;
  } // start a fresh chat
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
  const conversation = await findConversation(req, { createIfMissing: true });

  // A human is involved: pass the message to them, the AI stays quiet.
  if (["waiting_for_agent", "with_agent"].includes(conversation.status)) {
    await handoffService.customerMessage(conversation, me(req), message);
    return res.json({
      conversationId: conversation._id,
      reply: null,
      status: conversation.status,
      pendingAction: null,
    });
  }

  conversation.messages.push({
    role: "user",
    content: message,
  });
  await conversation.save();
  const result = await getAIReply({
    message,
    conversation,
    userId: me(req),
  });

  // Tools may have changed the conversation (pendingAction / status), so reload it.
  const fresh = await Conversation.findById(conversation._id);
  fresh.messages.push({
    role: "assistant",
    content: result.reply,
  });
  await fresh.save();

  const handoff = (result.toolResults || []).find((x) => {
    return x.result && x.result.handedOff;
  });
  res.json({
    conversationId: fresh._id,
    reply: result.reply,
    fallback: Boolean(result.fallback),
    pendingAction: pendingView(fresh),
    ticketNumber: handoff?.result.ticketNumber || null,
    status: fresh.status,
  });
});

// Loads the chat history (used when the widget opens, after a page refresh, and after a reconnect).
const getConversation = asyncHandler(async (req, res) => {
  const conversation = await findConversation(req);
  const ticket = await SupportTicket.findOne({
    conversation: conversation._id,
    status: { $in: ["open", "assigned"] },
  }).populate("assignedAgent", "name");
  res.json({
    conversationId: conversation._id,
    status: conversation.status,
    pendingAction: pendingView(conversation),
    ticketNumber: ticket?.ticketNumber || null,
    agentName: ticket?.assignedAgent?.name || null,
    messages: conversation.messages.slice(-100).map(handoffService.toWire),
  });
});

const handoff = asyncHandler(async (req, res) => {
  const conversation = await findConversation(req, { createIfMissing: true });
  const lastUserMessage =
    [...conversation.messages].reverse().find((m) => {
      return m.role === "user";
    })?.content || "Customer asked for a human agent.";
  const ticket = await handoffService.createChatRequest({
    userId: me(req),
    conversation,
    reason: lastUserMessage,
  });
  res.status(201).json({
    conversationId: conversation._id,
    ticketNumber: ticket.ticketNumber,
    message: `Your request is in the queue (ticket ${ticket.ticketNumber}). An employee will join this chat soon.`,
  });
});

const verifyOtp = asyncHandler(async (req, res) => {
  const conversation = await findConversation(req);
  await actionService.verifyPendingOtp(conversation, me(req), req.body.code);
  res.json({
    message: "Code verified. Please press Confirm to continue.",
    pendingAction: pendingView(conversation),
  });
});

const resendOtp = asyncHandler(async (req, res) => {
  const conversation = await findConversation(req);
  const sentTo = await actionService.resendPendingOtp(conversation, me(req));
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
  const message = await actionService.confirmPending(conversation, me(req));
  const fresh = await Conversation.findById(conversation._id);
  fresh.messages.push({
    role: "assistant",
    content: message,
  });
  await fresh.save();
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

const myRefunds = asyncHandler(async (req, res) => {
  const refunds = await RefundRequest.find({ user: me(req) })
    .sort({ createdAt: -1 })
    .limit(30)
    .select("order amount currency status reason decisionReason createdAt");
  res.json(refunds);
});

const getTicket = asyncHandler(async (req, res) => {
  requireId(req.params.id, "ticket id");
  const user = await User.findById(me(req));
  const isStaff = user && (user.isAdmin || user.isAgent);
  const filter = isStaff
    ? { _id: req.params.id }
    : {
        _id: req.params.id,
        user: me(req),
      };
  const ticket = await SupportTicket.findOne(filter)
    .populate("user", "name email")
    .populate("assignedAgent", "name email");
  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }
  res.json(ticket);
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
