// ==========================================
// Human chat handoff
// ==========================================
// Customer agrees -> waiting chat request (SupportTicket with isChatRequest=true)
// Staff accepts   -> ticket "assigned", conversation "with_agent", customer is told instantly.
// Every message is saved in MongoDB FIRST, then pushed live through Socket.IO (utils/realtime.js).
const SupportTicket = require("../models/SupportTicket");
const Conversation = require("../models/Conversation");
const AppError = require("../errors/AppError");
const { requireId, cleanText } = require("../utils/validate");
const { audit } = require("./auditService");
const { emitTo, rooms } = require("../utils/realtime");

// The shape of a message sent to browsers.
function toWire(message) {
  return {
    id: String(message._id),
    role: message.role,
    senderName: message.senderName || null,
    content: message.content,
    createdAt: message.createdAt,
  };
}



// Tell everybody in a chat that the status changed, and tell staff the queue changed.
function publishStatus(conversationId, status, extra = {}) {
  emitTo(rooms.conversation(conversationId), "conversation:status", {
    conversationId: String(conversationId),
    status,
    ...extra,
  });
  emitTo(rooms.staff, "queue:updated", {
    conversationId: String(conversationId),
    status,
  });
}



// Save a system line (e.g. "Sam joined") in the conversation and push it live.
async function addSystemMessage(conversation, text) {
  conversation.messages.push({
    role: "system",
    content: text,
  });
  await conversation.save();
  emitTo(rooms.conversation(conversation._id), "message:new", {
    conversationId: String(conversation._id),
    message: toWire(conversation.messages[conversation.messages.length - 1]),
  });
}



async function createChatRequest({
  userId,
  conversation,
  reason,
  category = "general",
  priority = "normal",
  subject = "Live chat requested",
}) {
  const existing = await SupportTicket.findOne({
    conversation: conversation._id,
    user: userId,
    status: { $in: ["open", "assigned"] },
  });
  if (existing) {
    return existing;
  }

  const ticket = await SupportTicket.create({
    user: userId,
    conversation: conversation._id,
    category,
    priority,
    subject: String(subject).slice(0, 120),
    description: String(reason).slice(0, 1500),
    handoffReason: String(reason).slice(0, 500),
    isChatRequest: true,
    messages: [
      {
        senderRole: "system",
        message: "Customer agreed to talk to a human agent.",
      },
    ],
  });
  conversation.status = "waiting_for_agent";
  await conversation.save();
  await audit({
    actor: userId,
    action: "handoff_requested",
    targetType: "ticket",
    targetId: ticket._id,
    details: { reason: ticket.handoffReason },
  });

  // The request shows up on every staff dashboard immediately.
  publishStatus(conversation._id, "waiting_for_agent", {
    ticketNumber: ticket.ticketNumber,
  });
  return ticket;
}



async function acceptChat(ticketId, staff) {
  requireId(ticketId, "ticket id");
  // Atomic: only one employee can accept.
  const ticket = await SupportTicket.findOneAndUpdate(
    {
      _id: ticketId,
      status: "open",
    },
    {
      status: "assigned",
      assignedAgent: staff._id,
      acceptedAt: new Date(),
    },
    { new: true }
  );
  if (!ticket) {
    throw new AppError("This request was already accepted or is closed.", 409);
  }

  ticket.messages.push({
    senderRole: "system",
    message: `${staff.name} joined the chat.`,
  });
  await ticket.save();
  if (ticket.conversation) {
    const conversation = await Conversation.findById(ticket.conversation);
    if (conversation) {
      conversation.status = "with_agent";
      await conversation.save();
      await addSystemMessage(
        conversation,
        `${staff.name} (support agent) joined the chat.`
      );
      publishStatus(conversation._id, "with_agent", { agentName: staff.name });
      emitTo(rooms.conversation(conversation._id), "agent:joined", {
        conversationId: String(conversation._id),
        agentName: staff.name,
      });
    }
  }
  await audit({
    actor: staff._id,
    actorType: "staff",
    action: "chat_accepted",
    targetType: "ticket",
    targetId: ticket._id,
  });
  return ticket;
}



// Staff sends a message. Agents can only write in chats assigned to them; admins may step in.
async function agentReply(ticketId, staff, text) {
  requireId(ticketId, "ticket id");
  const message = cleanText(text, 2000, "Reply");
  const ticket = await SupportTicket.findById(ticketId);
  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }
  if (ticket.status === "resolved") {
    throw new AppError("This ticket is resolved.", 409);
  }
  if (
    ticket.assignedAgent &&
    String(ticket.assignedAgent) !== String(staff._id) &&
    !staff.isAdmin
  ) {
    throw new AppError("This chat is assigned to another employee.", 403);
  }
  // An agent must accept a waiting chat first (admins may still answer ticket-only requests).
  if (!ticket.assignedAgent && ticket.isChatRequest && !staff.isAdmin) {
    throw new AppError("Please accept this chat before replying.", 409);
  }

  ticket.messages.push({
    senderRole: "agent",
    senderName: staff.name,
    message,
  });
  if (ticket.status === "open") {
    ticket.status = "assigned";
    ticket.acceptedAt = new Date();
  }
  ticket.assignedAgent = ticket.assignedAgent || staff._id;
  await ticket.save();
  if (ticket.conversation) {
    const conversation = await Conversation.findById(ticket.conversation);
    if (conversation) {
      const wasWaiting = conversation.status === "waiting_for_agent";
      if (wasWaiting) {
        conversation.status = "with_agent";
      }
      conversation.messages.push({
        role: "agent",
        senderName: staff.name,
        content: message,
      });
      await conversation.save();
      emitTo(rooms.conversation(conversation._id), "message:new", {
        conversationId: String(conversation._id),
        message: toWire(
          conversation.messages[conversation.messages.length - 1]
        ),
      });
      if (wasWaiting) {
        publishStatus(conversation._id, "with_agent", {
          agentName: staff.name,
        });
      }
    }
  }
  return ticket;
}



// Customer typed something while a human is (or will be) handling the chat.
async function customerMessage(conversation, userId, text) {
  conversation.messages.push({
    role: "user",
    content: text,
  });
  await conversation.save();
  await SupportTicket.updateOne(
    {
      conversation: conversation._id,
      user: userId,
      status: { $in: ["open", "assigned"] },
    },
    {
      $push: {
        messages: {
          senderRole: "customer",
          message: text,
        },
      },
    }
  );
  const saved = conversation.messages[conversation.messages.length - 1];
  emitTo(rooms.conversation(conversation._id), "message:new", {
    conversationId: String(conversation._id),
    message: toWire(saved),
  });
  emitTo(rooms.staff, "queue:updated", {
    conversationId: String(conversation._id),
    status: conversation.status,
  });
  return toWire(saved);
}



// When staff change a ticket status, keep the conversation in sync (and tell everyone live).
async function syncConversation(ticket) {
  if (!ticket.conversation) {
    return;
  }
  const status =
    ticket.status === "resolved"
      ? "closed"
      : ticket.status === "assigned"
        ? "with_agent"
        : "waiting_for_agent";
  await Conversation.updateOne({ _id: ticket.conversation }, { status });
  const agentName =
    ticket.assignedAgent && ticket.assignedAgent.name
      ? ticket.assignedAgent.name
      : undefined;
  publishStatus(ticket.conversation, status, { agentName });
}



// The ticket behind a conversation (the one still open or assigned), if any.
function findActiveTicket(conversationId) {
  return SupportTicket.findOne({
    conversation: conversationId,
    status: { $in: ["open", "assigned"] },
  }).sort({ createdAt: -1 });
}



// An agent disappeared (lost connection for too long, or lost access): their chats go back
// to the waiting queue so another employee can take over. Messages are kept.
async function releaseAgentChats(
  agentId,
  reason = "The agent was disconnected."
) {
  const tickets = await SupportTicket.find({
    assignedAgent: agentId,
    status: "assigned",
    isChatRequest: true,
  });
  for (const ticket of tickets) {
    const released = await SupportTicket.findOneAndUpdate(
      {
        _id: ticket._id,
        status: "assigned",
        assignedAgent: agentId,
      },
      {
        status: "open",
        assignedAgent: null,
        $push: {
          messages: {
            senderRole: "system",
            message: "Agent disconnected. Chat returned to the queue.",
          },
        },
      },
      { new: true }
    );
    if (!released || !released.conversation) {
      continue;
    }
    const conversation = await Conversation.findById(released.conversation);
    if (!conversation || conversation.status === "closed") {
      continue;
    }
    conversation.status = "waiting_for_agent";
    await conversation.save();
    await addSystemMessage(
      conversation,
      "Your agent was disconnected. You are back in the queue and another employee will join soon."
    );
    publishStatus(conversation._id, "waiting_for_agent", {
      ticketNumber: released.ticketNumber,
    });
    await audit({
      actorType: "system",
      action: "chat_released",
      targetType: "ticket",
      targetId: released._id,
      details: {
        agent: String(agentId),
        reason,
      },
    });
  }
  return tickets.length;
}



module.exports = {
  toWire,
  createChatRequest,
  acceptChat,
  agentReply,
  customerMessage,
  syncConversation,
  findActiveTicket,
  releaseAgentChats,
};
